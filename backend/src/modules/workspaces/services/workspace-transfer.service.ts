import { WorkspaceRole } from '@common/guards/workspace-role.enum';
import { WorkspaceType } from '@entities/enums';
import { FileEntity } from '@entities/file.entity';
import { FolderEntity } from '@entities/folder.entity';
import { WorkspaceCustomRoleEntity } from '@entities/workspace-custom-role.entity';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import {
DEFAULT_WORKSPACE_RETENTION_POLICY,
DEFAULT_WORKSPACE_SHARING_POLICY,
WorkspaceEntity
} from '@entities/workspace.entity';
import { ConflictException,ForbiddenException,Inject,Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AUDIT_SINK, AuditSink } from '@platform/ports';
import { Repository } from 'typeorm';
import { WorkspacePolicyService } from './workspace-policy.service';
import { WorkspaceQueryService } from './workspace-query.service';
@Injectable()
export class WorkspaceTransferService {

constructor(@InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
@InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepository: Repository<WorkspaceMemberEntity>,
@InjectRepository(WorkspaceCustomRoleEntity)
    private readonly customRoleRepository: Repository<WorkspaceCustomRoleEntity>,
@InjectRepository(FolderEntity)
    private readonly folderRepository: Repository<FolderEntity>,
@InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
@Inject(AUDIT_SINK) private readonly auditService: AuditSink,
private readonly queryService: WorkspaceQueryService,
private readonly policyService: WorkspacePolicyService) {}
async exportWorkspace(
    actor: { id: string },
    workspaceId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<Record<string, unknown>> {
    const workspace = await this.queryService.getById(workspaceId);
    const [members, customRoles, folders, files] = await Promise.all([
      this.memberRepository.find({ where: { workspaceId }, relations: ['user', 'customRole'] }),
      this.customRoleRepository.find({ where: { workspaceId } }),
      this.folderRepository.find({ where: { workspaceId }, order: { path: 'ASC' } }),
      this.fileRepository.find({ where: { workspaceId }, order: { name: 'ASC' } }),
    ]);

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.export',
      resourceType: 'workspace',
      resourceId: workspaceId,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        folders: folders.length,
        files: files.length,
        members: members.length,
      },
    });

    return {
      exportedAt: new Date().toISOString(),
      format: 'dms-workspace-manifest-v1',
      workspace,
      members: members.map((member) => ({
        userEmail: member.user?.email,
        role: member.role,
        customRoleName: member.customRole?.name ?? null,
      })),
      customRoles,
      folders,
      files: files.map((file) => ({
        id: file.id,
        folderId: file.folderId,
        name: file.name,
        extension: file.extension,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        currentVersionId: file.currentVersionId,
        antivirusScanStatus: file.antivirusScanStatus,
        legalHoldUntil: file.legalHoldUntil,
        legalHoldReason: file.legalHoldReason,
        isDeleted: file.isDeleted,
      })),
      binaryIncluded: false,
      recoveryNote: 'This export is a governance manifest. Pair it with database PITR and MinIO replication/snapshots for full binary recovery.',
    };
  }

async restoreWorkspaceManifest(
    actor: { id: string; roles?: string[] },
    body: {
      name?: string;
      manifest?: {
        workspace?: Partial<WorkspaceEntity>;
        folders?: Array<Partial<FolderEntity>>;
        customRoles?: Array<Partial<WorkspaceCustomRoleEntity>>;
      };
    },
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceEntity> {
    if (!actor.roles?.includes('super_admin')) {
      throw new ForbiddenException({
        message: 'Only super admins can restore workspace manifests.',
        errorCode: 'SUPER_ADMIN_REQUIRED',
        suggestedAction: 'Use a super admin account to restore workspace metadata.',
      });
    }

    const source = body.manifest?.workspace;
    const name = body.name ?? (source?.name ? `Restored - ${source.name}` : `Restored workspace ${new Date().toISOString()}`);
    const duplicate = await this.workspaceRepository.findOne({ where: { name: name.slice(0, 160) } });
    if (duplicate) {
      throw new ConflictException({
        message: 'Workspace name already exists.',
        errorCode: 'WORKSPACE_NAME_CONFLICT',
        suggestedAction: 'Choose a different restored workspace name.',
      });
    }

    const workspace = await this.workspaceRepository.save(this.workspaceRepository.create({
      name: name.slice(0, 160),
      type: source?.type ?? WorkspaceType.PROJECT,
      description: source?.description ?? 'Restored from workspace manifest',
      storageQuotaBytes: '0',
      storageUsedBytes: '0',
      quotaLimitBytes: source?.quotaLimitBytes ?? null,
      avatarUrl: source?.avatarUrl ?? null,
      color: source?.color ?? '#0f6cbd',
      workspaceTags: this.policyService.normalizeTags(source?.workspaceTags),
      visibility: source?.visibility ?? 'private',
      defaultMemberRole: source?.defaultMemberRole ?? 'viewer',
      allowMemberInvite: source?.allowMemberInvite ?? false,
      allowPublicShareLink: source?.allowPublicShareLink ?? true,
      lastActivityAt: new Date(),
      createdBy: actor.id,
      defaultPermissions: source?.defaultPermissions ?? {},
      sharingPolicy: source?.sharingPolicy ?? DEFAULT_WORKSPACE_SHARING_POLICY,
      retentionPolicy: source?.retentionPolicy ?? DEFAULT_WORKSPACE_RETENTION_POLICY,
      allowedExtensions: source?.allowedExtensions ?? [],
      deniedExtensions: source?.deniedExtensions ?? [],
      allowedMimeTypes: source?.allowedMimeTypes ?? [],
      deniedMimeTypes: source?.deniedMimeTypes ?? [],
    }));

    await this.memberRepository.save(this.memberRepository.create({
      workspaceId: workspace.id,
      userId: actor.id,
      role: WorkspaceRole.OWNER,
    }));

    const rootFolder = await this.folderRepository.save(this.folderRepository.create({
      workspaceId: workspace.id,
      parentId: null,
      name: 'root',
      path: '/root',
      createdBy: actor.id,
      updatedBy: actor.id,
    }));

    const folderIdBySourceId = new Map<string, string>();
    const folderIdByPath = new Map<string, string>([['/root', rootFolder.id]]);
    const sourceFolders = (body.manifest?.folders ?? [])
      .filter((folder) => folder.path && folder.path !== '/root')
      .sort((left, right) => String(left.path).localeCompare(String(right.path)));

    for (const sourceFolder of sourceFolders) {
      const parentId =
        (sourceFolder.parentId ? folderIdBySourceId.get(sourceFolder.parentId) : undefined) ??
        folderIdByPath.get(this.parentPath(String(sourceFolder.path))) ??
        rootFolder.id;
      const restored = await this.folderRepository.save(this.folderRepository.create({
        workspaceId: workspace.id,
        parentId,
        name: String(sourceFolder.name ?? this.folderNameFromPath(String(sourceFolder.path))),
        path: String(sourceFolder.path),
        isDeleted: Boolean(sourceFolder.isDeleted),
        deletedAt: sourceFolder.deletedAt ? new Date(sourceFolder.deletedAt) : null,
        createdBy: actor.id,
        updatedBy: actor.id,
      }));
      if (sourceFolder.id) {
        folderIdBySourceId.set(sourceFolder.id, restored.id);
      }
      folderIdByPath.set(restored.path, restored.id);
    }

    const restoredRoles = [];
    for (const sourceRole of body.manifest?.customRoles ?? []) {
      if (!sourceRole.name || !Array.isArray(sourceRole.permissions)) {
        continue;
      }
      restoredRoles.push(await this.customRoleRepository.save(this.customRoleRepository.create({
        workspaceId: workspace.id,
        name: String(sourceRole.name).slice(0, 80),
        description: String(sourceRole.description ?? '').slice(0, 512),
        permissions: sourceRole.permissions,
        createdBy: actor.id,
      })));
    }

    await this.auditService.log({
      workspaceId: workspace.id,
      userId: actor.id,
      action: 'workspace.restore_manifest',
      resourceType: 'workspace',
      resourceId: workspace.id,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        sourceWorkspaceName: source?.name,
        restoredFolders: sourceFolders.length + 1,
        restoredCustomRoles: restoredRoles.length,
      },
    });

    return workspace;
  }

parentPath(pathValue: string): string {
    const normalized = pathValue.replace(/\/+$/, '');
    const separator = normalized.lastIndexOf('/');
    return separator <= 0 ? '/root' : normalized.slice(0, separator);
  }

folderNameFromPath(pathValue: string): string {
    return pathValue.split('/').filter(Boolean).at(-1) ?? 'folder';
  }
}
