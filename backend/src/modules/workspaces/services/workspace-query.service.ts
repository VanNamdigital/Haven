import { Permission } from '@common/decorators/permissions.decorator';
import { ROLE_PERMISSIONS } from '@common/guards/role-permissions.map';
import { WorkspaceRole } from '@common/guards/workspace-role.enum';
import { StoragePoolType,WorkspaceType } from '@entities/enums';
import { FileEntity } from '@entities/file.entity';
import { UserEntity } from '@entities/user.entity';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import {
WorkspaceEntity
} from '@entities/workspace.entity';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import { WorkspacePresetBindingEntity } from '@entities/index';
import { Injectable,NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { WorkspaceAccessService } from '../workspace-access.service';
import { WorkspaceListQuery,WorkspaceQuotaStatus } from './workspace-service.types';

@Injectable()
export class WorkspaceQueryService {

constructor(@InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
@InjectRepository(WorkspacePresetBindingEntity)
    private readonly presetBindingRepository: Repository<WorkspacePresetBindingEntity>,
@InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepository: Repository<WorkspaceMemberEntity>,
@InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
@InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
private readonly workspaceAccessService: WorkspaceAccessService,
private readonly storagePoolsService: StoragePoolsService) {}
async getById(workspaceId: string): Promise<WorkspaceEntity> {
    const workspace = await this.workspaceRepository.findOne({ where: { id: workspaceId } });
    if (!workspace) {
      throw new NotFoundException({
        message: 'Workspace not found.',
        errorCode: 'WORKSPACE_NOT_FOUND',
        suggestedAction: 'Verify workspace ID and retry.',
      });
    }
    return workspace;
  }

async listForUser(userId: string, query: WorkspaceListQuery = {}): Promise<Array<Record<string, unknown>>> {
    const search = query.search?.trim();
    const builder = this.workspaceRepository
      .createQueryBuilder('workspace')
      .innerJoin('workspace_members', 'wm', 'wm.workspace_id = workspace.id AND wm.user_id = :userId', { userId })
      .leftJoin('users', 'owner', 'owner.id = workspace.created_by');

    if (search) {
      builder.andWhere(
        `(
          workspace.name ILIKE :search
          OR workspace.description ILIKE :search
          OR owner.name ILIKE :search
          OR owner.email ILIKE :search
          OR EXISTS (
            SELECT 1
            FROM workspace_members wm_search
            INNER JOIN users member_user ON member_user.id = wm_search.user_id
            WHERE wm_search.workspace_id = workspace.id
              AND (member_user.name ILIKE :search OR member_user.email ILIKE :search)
          )
          OR EXISTS (
            SELECT 1 FROM unnest(workspace.tags) tag WHERE tag ILIKE :search
          )
        )`,
        { search: `%${search}%` },
      );
    }

    if (query.owner) {
      builder.andWhere('(owner.id::text = :owner OR owner.email ILIKE :ownerText OR owner.name ILIKE :ownerText)', {
        owner: query.owner,
        ownerText: `%${query.owner}%`,
      });
    }

    const typeFilter = query.type;
    const includeArchived = typeFilter === 'archived' || query.status === 'archived';
    if (typeFilter === 'owned') {
      builder.andWhere('workspace.created_by = :userId', { userId });
    } else if (typeFilter === 'shared') {
      builder.andWhere('workspace.created_by <> :userId', { userId });
    } else if (typeFilter === 'organization') {
      builder.andWhere('workspace.type IN (:...organizationTypes)', {
        organizationTypes: [WorkspaceType.ORGANIZATION, WorkspaceType.DEPARTMENT, WorkspaceType.TEAM],
      });
    } else if (typeFilter === 'archived') {
      builder.andWhere('workspace.is_archived = true');
    } else if (typeFilter === 'inactive') {
      builder.andWhere("COALESCE(workspace.last_activity_at, workspace.updated_at, workspace.created_at) < now() - interval '90 days'");
    }

    if (query.status === 'archived') {
      builder.andWhere('workspace.is_archived = true');
    } else if (query.status === 'active') {
      builder.andWhere('workspace.is_archived = false');
    } else if (!includeArchived) {
      builder.andWhere('workspace.is_archived = false');
    }

    const limit = Math.min(200, Math.max(1, Number(query.limit ?? 50)));
    const page = Math.max(1, Number(query.page ?? 1));
    const skip = (page - 1) * limit;

    builder.skip(skip);
    builder.take(limit);

    const workspaces = await builder.getMany();
     let items = await Promise.all(workspaces.map((workspace) => this.serializeWorkspaceForUser(userId, workspace)));
     if (workspaces.length > 0) {
       const bindings = await this.presetBindingRepository.find({
         where: { workspaceId: In(workspaces.map((workspace) => workspace.id)), isActive: true },
         relations: ['preset'],
       });
        const presetSummaries = new Map(bindings.map((binding) => {
         const snapshotModules = Array.isArray(binding.schemaSnapshot?.uiModules) ? binding.schemaSnapshot.uiModules : [];
         const overrideModules = Array.isArray(binding.overrides?.uiModules) ? binding.overrides.uiModules as typeof snapshotModules : null;
         const uiModules = (overrideModules ?? snapshotModules).filter((module) => module.enabled).map((module) => ({ key: module.key, label: module.label }));
         return [binding.workspaceId, {
           key: binding.preset?.key ?? null,
           name: binding.preset?.name ?? binding.preset?.key ?? null,
           uiModules,
         }];
       }));
       items = items.map((item) => ({ ...item, preset: presetSummaries.get(String(item.id)) ?? null }));
     }

    if (typeFilter === 'near_quota' || query.quota_status) {
      const accepted = new Set(
        query.quota_status
          ? query.quota_status.split(',').map((value) => value.trim())
          : ['warning', 'danger', 'exceeded'],
      );
      items = items.filter((item) => accepted.has(String(item.quota_status)));
    }

    if (typeFilter === 'largest') {
      items.sort((left, right) => Number(right.storage_used_bytes) - Number(left.storage_used_bytes));
    } else {
      this.sortWorkspaceItems(items, query.sort);
    }

    return items;
  }

async getDetailsForUser(userId: string, workspaceId: string): Promise<Record<string, unknown>> {
    return this.serializeWorkspaceForUser(userId, await this.getById(workspaceId));
  }

async permissionsForUser(userId: string, workspaceId: string): Promise<Record<string, unknown>> {
    const workspace = await this.getById(workspaceId);
    const item = await this.serializeWorkspaceForUser(userId, workspace);
    const roles = [
      WorkspaceRole.OWNER,
      WorkspaceRole.MANAGER,
      WorkspaceRole.EDITOR,
      WorkspaceRole.CONTRIBUTOR,
      WorkspaceRole.VIEWER,
      WorkspaceRole.GUEST,
    ];
    return {
      workspace_id: workspaceId,
      current_user_role: item.current_user_role,
      permissions: item.permissions,
      available_actions: item.available_actions,
      matrix: roles.map((role) => {
        const rolePermissions = ROLE_PERMISSIONS[role] ?? [];
        return {
          role,
          can_view: rolePermissions.includes(Permission.VIEW),
          can_download_file: rolePermissions.includes(Permission.DOWNLOAD),
          can_upload: rolePermissions.includes(Permission.UPLOAD),
          can_edit_file: rolePermissions.includes(Permission.EDIT),
          can_create_folder: rolePermissions.includes(Permission.UPLOAD),
      can_share_file: rolePermissions.includes(Permission.SHARE),
      can_delete_file: rolePermissions.includes(Permission.DELETE),
      can_comment: rolePermissions.includes(Permission.COMMENT),
      can_create_issue: rolePermissions.includes(Permission.ISSUE_MANAGE),
      can_manage_tasks: rolePermissions.includes(Permission.TASK_MANAGE),
      can_manage_workflows: rolePermissions.includes(Permission.WORKFLOW_MANAGE),
      can_permanent_delete: rolePermissions.includes(Permission.WORKSPACE_ADMIN),
      can_manage_members: rolePermissions.includes(Permission.WORKSPACE_ADMIN),
      can_edit_workspace_quota: rolePermissions.includes(Permission.WORKSPACE_ADMIN),
          can_view_audit_log: rolePermissions.includes(Permission.AUDIT_LOG),
        };
      }),
    };
  }

async serializeWorkspaceForUser(
    userId: string,
    workspace: WorkspaceEntity,
  ): Promise<Record<string, unknown>> {
    const [owner, membership, memberCount, fileCount, ownerPool] = await Promise.all([
      this.userRepository.findOne({ where: { id: workspace.createdBy } }),
      this.memberRepository.findOne({ where: { workspaceId: workspace.id, userId } }),
      this.memberRepository.count({ where: { workspaceId: workspace.id } }),
      this.fileRepository.count({ where: { workspaceId: workspace.id } }),
      this.storagePoolsService.getOrCreatePersonalPool(workspace.createdBy),
    ]);
    const permissions = {
      can_view: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.VIEW]),
      can_download_file: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.DOWNLOAD]),
      can_upload: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.UPLOAD]),
      can_edit_file: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.EDIT]),
      can_create_folder: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.UPLOAD]),
      can_share_file: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.SHARE]),
      can_delete_file: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.DELETE]),
      can_comment: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.COMMENT]),
      can_create_issue: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.ISSUE_MANAGE]),
      can_manage_tasks: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.TASK_MANAGE]),
      can_manage_workflows: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.WORKFLOW_MANAGE]),
      can_permanent_delete: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.WORKSPACE_ADMIN]),
      can_manage_members: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.WORKSPACE_ADMIN]),
      can_edit_workspace_quota: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.WORKSPACE_ADMIN]),
      can_view_audit_log: await this.workspaceAccessService.hasEffectivePermissions(userId, workspace.id, [Permission.AUDIT_LOG]),
    };
    const availableActions = ['open'];
    if (permissions.can_manage_members) {
      availableActions.push('rename', 'manage_members', 'workspace_settings', 'set_quota', 'archive');
    }
    if (permissions.can_view_audit_log) {
      availableActions.push('view_audit_log');
    }
    if (permissions.can_comment) {
      availableActions.push('comment');
    }
    if (permissions.can_create_issue) {
      availableActions.push('create_issue');
    }
    if (permissions.can_manage_tasks) {
      availableActions.push('manage_tasks');
    }
    if (workspace.createdBy !== userId) {
      availableActions.push('leave');
    }
    if (permissions.can_manage_members) {
      availableActions.push('delete');
    }
    const effectiveQuota = workspace.quotaLimitBytes ? Number(workspace.quotaLimitBytes) : Number(ownerPool.quotaBytes);
    const status = workspace.quotaLimitBytes
      ? this.quotaStatus(Number(workspace.storageUsedBytes), effectiveQuota)
      : this.quotaStatus(Number(ownerPool.usedBytes), effectiveQuota);

    return {
      id: workspace.id,
      name: workspace.name,
      description: workspace.description,
      avatar_url: workspace.avatarUrl,
      avatarUrl: workspace.avatarUrl,
      color: workspace.color,
      tags: workspace.workspaceTags ?? [],
      type: this.relationshipType(userId, workspace),
      workspace_type: workspace.type,
      workspaceType: workspace.type,
      solution_profile: workspace.solutionProfileKey ?? 'simple_drive',
      solutionProfile: workspace.solutionProfileKey ?? 'simple_drive',
      solutionProfileKey: workspace.solutionProfileKey ?? 'simple_drive',
      owner: owner
        ? {
            id: owner.id,
            name: owner.name,
            email: owner.email,
          }
        : null,
      current_user_role: membership?.role ?? null,
      currentUserRole: membership?.role ?? null,
      member_count: memberCount,
      memberCount,
      file_count: fileCount,
      fileCount,
      storage_used_bytes: workspace.storageUsedBytes,
      storageUsedBytes: workspace.storageUsedBytes,
      quota_limit_bytes: workspace.quotaLimitBytes,
      quotaLimitBytes: workspace.quotaLimitBytes,
      createdBy: workspace.createdBy,
      storageQuotaBytes: ownerPool.quotaBytes,
      storage_pool_type: StoragePoolType.PERSONAL,
      storage_pool_owner_id: workspace.createdBy,
      account_storage_used_bytes: ownerPool.usedBytes,
      accountStorageUsedBytes: ownerPool.usedBytes,
      account_storage_quota_bytes: ownerPool.quotaBytes,
      accountStorageQuotaBytes: ownerPool.quotaBytes,
      quota_status: status,
      quotaStatus: status,
      is_archived: workspace.isArchived,
      isArchived: workspace.isArchived,
      archived_at: workspace.archivedAt,
      last_activity_at: workspace.lastActivityAt ?? workspace.updatedAt,
      lastActivityAt: workspace.lastActivityAt ?? workspace.updatedAt,
      created_at: workspace.createdAt,
      createdAt: workspace.createdAt,
      updated_at: workspace.updatedAt,
      updatedAt: workspace.updatedAt,
      permissions,
      available_actions: Array.from(new Set(availableActions)),
      availableActions: Array.from(new Set(availableActions)),
      sharingPolicy: workspace.sharingPolicy,
      retentionPolicy: workspace.retentionPolicy,
      quota_note: workspace.quotaLimitBytes ? 'Workspace has an optional internal quota limit.' : 'Shared account storage',
    };
  }

sortWorkspaceItems(items: Array<Record<string, unknown>>, sort?: string): void {
    const value = sort ?? 'updated_desc';
    const byName = (left: Record<string, unknown>, right: Record<string, unknown>) =>
      String(left.name).localeCompare(String(right.name));
    const byDateDesc = (field: string) => (left: Record<string, unknown>, right: Record<string, unknown>) =>
      new Date(String(right[field] ?? 0)).getTime() - new Date(String(left[field] ?? 0)).getTime();
    const byNumberDesc = (field: string) => (left: Record<string, unknown>, right: Record<string, unknown>) =>
      Number(right[field] ?? 0) - Number(left[field] ?? 0);
    if (value === 'name_az') items.sort(byName);
    else if (value === 'name_za') items.sort((left, right) => byName(right, left));
    else if (value === 'storage_desc') items.sort(byNumberDesc('storage_used_bytes'));
    else if (value === 'members_desc') items.sort(byNumberDesc('member_count'));
    else if (value === 'files_desc') items.sort(byNumberDesc('file_count'));
    else if (value === 'created_newest') items.sort(byDateDesc('created_at'));
    else if (value === 'created_oldest') items.sort((left, right) => byDateDesc('created_at')(right, left));
    else if (value === 'quota_near') {
      items.sort((left, right) => {
        const leftQuota = Number(left.quota_limit_bytes ?? left.account_storage_quota_bytes ?? 0);
        const rightQuota = Number(right.quota_limit_bytes ?? right.account_storage_quota_bytes ?? 0);
        const leftUsed = Number(left.quota_limit_bytes ? left.storage_used_bytes : left.account_storage_used_bytes);
        const rightUsed = Number(right.quota_limit_bytes ? right.storage_used_bytes : right.account_storage_used_bytes);
        return (rightQuota ? rightUsed / rightQuota : 0) - (leftQuota ? leftUsed / leftQuota : 0);
      });
    } else {
      items.sort(byDateDesc('last_activity_at'));
    }
  }

quotaStatus(usedBytes: number, quotaBytes: number): WorkspaceQuotaStatus {
    if (!quotaBytes || quotaBytes <= 0) {
      return 'normal';
    }
    const ratio = usedBytes / quotaBytes;
    if (ratio >= 1) {
      return 'exceeded';
    }
    if (ratio >= 0.95) {
      return 'danger';
    }
    if (ratio >= 0.8) {
      return 'warning';
    }
    return 'normal';
  }

relationshipType(userId: string, workspace: WorkspaceEntity): string {
    if ([WorkspaceType.ORGANIZATION, WorkspaceType.DEPARTMENT, WorkspaceType.TEAM].includes(workspace.type)) {
      return workspace.createdBy === userId ? 'owned' : 'organization';
    }
    return workspace.createdBy === userId ? 'owned' : 'shared';
  }
}
