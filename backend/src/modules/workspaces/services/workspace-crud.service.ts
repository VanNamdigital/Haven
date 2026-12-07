import { isSolutionProfileKey } from '@common/contracts/capability';
import { WorkspaceRole } from '@common/guards/workspace-role.enum';
import { FileEntity } from '@entities/file.entity';
import { FolderEntity } from '@entities/folder.entity';
import { AuditLogEntity } from '@entities/index';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import {
DEFAULT_WORKSPACE_RETENTION_POLICY,
DEFAULT_WORKSPACE_SHARING_POLICY,
WorkspaceEntity
} from '@entities/workspace.entity';
import { BadRequestException,ConflictException,Inject,Injectable } from '@nestjs/common';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import { InjectRepository } from '@nestjs/typeorm';
import { AUDIT_SINK, AuditSink } from '@platform/ports';
import { DataSource, Repository } from 'typeorm';
import { CreateWorkspaceDto } from '../dto-create-workspace';
import { UpdateWorkspaceSettingsDto } from '../dto-update-workspace-settings';
import { WorkspacePolicyService } from './workspace-policy.service';
import { WorkspaceQueryService } from './workspace-query.service';
@Injectable()
export class WorkspaceCrudService {

constructor(@InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
@InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepository: Repository<WorkspaceMemberEntity>,
@InjectRepository(FolderEntity)
    private readonly folderRepository: Repository<FolderEntity>,
@InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(AuditLogEntity)
    private readonly auditRepository: Repository<AuditLogEntity>,
@Inject(AUDIT_SINK) private readonly auditService: AuditSink,
private readonly storagePoolsService: StoragePoolsService,
private readonly policyService: WorkspacePolicyService,
private readonly queryService: WorkspaceQueryService,
private readonly dataSource: DataSource) {}
async create(
    actor: { id: string; roles: string[] },
    body: CreateWorkspaceDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceEntity> {
    const duplicate = await this.workspaceRepository.findOne({ where: { name: body.name } });
    if (duplicate) {
      throw new ConflictException({
        message: 'Workspace name already exists.',
        errorCode: 'WORKSPACE_NAME_CONFLICT',
        suggestedAction: 'Use a unique workspace name and retry.',
      });
    }

    const pool = await this.storagePoolsService.getOrCreatePersonalPool(actor.id);
    const ownedWorkspaces = await this.workspaceRepository.find({ where: { createdBy: actor.id } });
    const currentAllocated = ownedWorkspaces.reduce(
      (sum, workspace) => sum + Number(workspace.quotaLimitBytes ?? 0),
      0,
    );
    const remainingBytes = Math.max(0, Number(pool.quotaBytes) - currentAllocated);
    const requestedQuotaBytes = body.quotaLimitBytes == null
      ? Math.min(5 * 1024 * 1024 * 1024, remainingBytes)
      : body.quotaLimitBytes;
    if (requestedQuotaBytes <= 0 || requestedQuotaBytes > remainingBytes) {
      throw new BadRequestException({
        message: 'Không đủ dung lượng tài khoản để cấp cho Workspace này.',
        errorCode: 'INSUFFICIENT_ACCOUNT_QUOTA',
        details: {
          requestedQuotaBytes: String(requestedQuotaBytes),
          remainingQuotaBytes: String(remainingBytes),
          totalAccountQuotaBytes: pool.quotaBytes,
          allocatedWorkspacesBytes: String(currentAllocated),
        },
        suggestedAction: `Vui lòng đặt Quota tối đa là ${Math.floor(remainingBytes / (1024 * 1024 * 1024))} GB hoặc liên hệ Quản trị viên.`,
      });
    }

    const workspace = this.workspaceRepository.create({
      name: body.name,
      type: body.type,
      solutionProfileKey:
        body.solutionProfile && isSolutionProfileKey(body.solutionProfile)
          ? body.solutionProfile
          : 'simple_drive',
      description: body.description ?? '',
      storageQuotaBytes: '0',
      storageUsedBytes: '0',
      quotaLimitBytes: String(requestedQuotaBytes),
      avatarUrl: body.avatarUrl ?? null,
      color: body.color ?? '#0f6cbd',
      workspaceTags: this.policyService.normalizeTags(body.tags),
      allowMemberInvite: body.allowMemberInvite ?? false,
      allowPublicShareLink: body.allowPublicShareLink ?? true,
      lastActivityAt: new Date(),
      createdBy: actor.id,
      defaultPermissions: {},
      sharingPolicy: DEFAULT_WORKSPACE_SHARING_POLICY,
      retentionPolicy: DEFAULT_WORKSPACE_RETENTION_POLICY,
      allowedExtensions: [],
      deniedExtensions: [],
      allowedMimeTypes: [],
      deniedMimeTypes: [],
    });

    const savedWorkspace = await this.workspaceRepository.save(workspace);

    const adminMembership = this.memberRepository.create({
      workspaceId: savedWorkspace.id,
      userId: actor.id,
      role: WorkspaceRole.OWNER,
    });

    await this.memberRepository.save(adminMembership);

    const rootFolder = this.folderRepository.create({
      workspaceId: savedWorkspace.id,
      parentId: null,
      name: 'root',
      path: '/root',
      createdBy: actor.id,
      updatedBy: actor.id,
    });

    await this.folderRepository.save(rootFolder);

    await this.auditService.log({
      workspaceId: savedWorkspace.id,
      userId: actor.id,
      action: 'workspace.create',
      resourceType: 'workspace',
      resourceId: savedWorkspace.id,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        name: savedWorkspace.name,
        type: savedWorkspace.type,
        solutionProfile: savedWorkspace.solutionProfileKey,
        quotaLimitBytes: savedWorkspace.quotaLimitBytes,
      },
    });

    return savedWorkspace;
  }

async auditLog(workspaceId: string): Promise<AuditLogEntity[]> {
    await this.queryService.getById(workspaceId);
    return this.auditRepository.find({
      where: { workspaceId },
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

async updateSettings(
    actor: { id: string },
    workspaceId: string,
    body: UpdateWorkspaceSettingsDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceEntity> {
    const workspace = await this.queryService.getById(workspaceId);

    if (body.name && body.name !== workspace.name) {
      const duplicate = await this.workspaceRepository.findOne({ where: { name: body.name } });
      if (duplicate) {
        throw new ConflictException({
          message: 'Workspace name already exists.',
          errorCode: 'WORKSPACE_NAME_CONFLICT',
          suggestedAction: 'Use a different workspace name and retry.',
        });
      }
      workspace.name = body.name;
    }

    if (body.versionRetentionMode === 'keep_all' && body.versionRetentionValue && body.versionRetentionValue > 0) {
      throw new BadRequestException({
        message: 'versionRetentionValue must be 0 when retention mode is keep_all.',
        errorCode: 'RETENTION_CONFIGURATION_INVALID',
        suggestedAction: 'Set retention value to 0 for keep_all mode.',
      });
    }

    Object.assign(workspace, {
      description: body.description ?? workspace.description,
      avatarUrl: body.avatarUrl !== undefined ? body.avatarUrl : workspace.avatarUrl,
      color: body.color ?? workspace.color,
      workspaceTags: body.tags !== undefined ? this.policyService.normalizeTags(body.tags) : workspace.workspaceTags,
      visibility: body.visibility ?? workspace.visibility,
      defaultMemberRole: body.defaultMemberRole ?? workspace.defaultMemberRole,
      allowMemberInvite: body.allowMemberInvite ?? workspace.allowMemberInvite,
      allowPublicShareLink: body.allowPublicShareLink ?? workspace.allowPublicShareLink,
      allowedExtensions: body.allowedExtensions ?? workspace.allowedExtensions,
      deniedExtensions: body.deniedExtensions ?? workspace.deniedExtensions,
      allowedMimeTypes: body.allowedMimeTypes ?? workspace.allowedMimeTypes,
      deniedMimeTypes: body.deniedMimeTypes ?? workspace.deniedMimeTypes,
      versionRetentionMode: body.versionRetentionMode ?? workspace.versionRetentionMode,
      versionRetentionValue: body.versionRetentionValue ?? workspace.versionRetentionValue,
      sharingPolicy: body.sharingPolicy
        ? this.policyService.normalizeSharingPolicy({
            ...this.policyService.getSharingPolicy(workspace),
            ...body.sharingPolicy,
          })
        : workspace.sharingPolicy,
      retentionPolicy: body.retentionPolicy
        ? this.policyService.normalizeRetentionPolicy({
            ...this.policyService.getRetentionPolicy(workspace),
            ...body.retentionPolicy,
          })
        : workspace.retentionPolicy,
      lastActivityAt: new Date(),
    });

    const saved = await this.workspaceRepository.save(workspace);

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.settings.update',
      resourceType: 'workspace',
      resourceId: workspaceId,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: body as unknown as Record<string, unknown>,
    });

    return saved;
  }

async archive(
    actor: { id: string },
    workspaceId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<Record<string, unknown>> {
    const workspace = await this.queryService.getById(workspaceId);
    workspace.isArchived = true;
    workspace.archivedAt = new Date();
    workspace.lastActivityAt = new Date();
    const saved = await this.workspaceRepository.save(workspace);
    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.archive',
      resourceType: 'workspace',
      resourceId: workspaceId,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
    });
    return this.queryService.serializeWorkspaceForUser(actor.id, saved);
  }

async deleteWorkspace(
    actor: { id: string },
    workspaceId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    const workspace = await this.queryService.getById(workspaceId);
    const fileCount = await this.fileRepository.count({ where: { workspaceId } });
    if (fileCount > 0) {
      throw new BadRequestException({
        message: 'Workspace still contains files and cannot be deleted safely.',
        errorCode: 'WORKSPACE_NOT_EMPTY',
        suggestedAction: 'Archive the workspace, or permanently delete all files and versions first.',
      });
    }
    await this.dataSource.transaction(async (manager) => {
      await this.auditService.log({
        workspaceId,
        userId: actor.id,
        action: 'workspace.delete',
        resourceType: 'workspace',
        resourceId: workspaceId,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: { workspaceId, workspaceName: workspace.name },
      }, manager);
      await manager.getRepository(WorkspaceEntity).delete({ id: workspace.id });
    });
  }
}
