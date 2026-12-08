import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Permission } from '@common/decorators/permissions.decorator';
import { FileAclEntity } from '@entities/file-acl.entity';
import { FileEntity } from '@entities/file.entity';
import { FolderEntity } from '@entities/folder.entity';
import { PublicLinkEntity } from '@entities/public-link.entity';
import { ShareEntity } from '@entities/share.entity';
import { FileAclPrincipalType, FileAclType, SharePermission, ShareResourceType } from '@entities/enums';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import { ROLE_PERMISSIONS } from '@common/guards/role-permissions.map';
import { WorkspaceRole } from '@common/guards/workspace-role.enum';
import { WorkspaceCustomRoleEntity } from '@entities/workspace-custom-role.entity';
import { WorkspaceEntity } from '@entities/workspace.entity';
import { SpecialAccessStatus, SpecialAccessTargetType, WorkspaceType } from '@entities/enums';
import { SpecialAccessRequestEntity } from '@entities/special-access-request.entity';
import { AUDIT_SINK, AuditSink } from '@platform/ports';
import { CapabilityResourceWorkspaceRegistry } from '@common/resource-workspace/resource-workspace.registry';
import { FILE_POLICY_PORT, type FilePolicyPort } from '@platform/ports';

export type EffectivePermissionTarget = {
  type: ShareResourceType;
  id: string;
};

const SHARE_PERMISSION_GRANTS: Record<SharePermission, Permission[]> = {
  [SharePermission.VIEW]: [Permission.VIEW],
  [SharePermission.COMMENT]: [Permission.VIEW, Permission.COMMENT],
  [SharePermission.DOWNLOAD]: [Permission.VIEW, Permission.DOWNLOAD],
  [SharePermission.EDIT]: [Permission.VIEW, Permission.DOWNLOAD, Permission.UPLOAD, Permission.EDIT],
};

const ACL_PERMISSION_GRANTS = SHARE_PERMISSION_GRANTS;

const PERSONAL_WORKSPACE_OWNER_ONLY_PERMISSIONS = [
  Permission.UPLOAD,
  Permission.COMMENT,
  Permission.EDIT,
  Permission.DELETE,
  Permission.SHARE,
  Permission.APPROVE,
  Permission.VERSION_MANAGEMENT,
  Permission.WORKFLOW_MANAGE,
  Permission.TASK_MANAGE,
  Permission.ISSUE_MANAGE,
  Permission.ADMIN_MANAGE,
  Permission.WORKSPACE_ADMIN,
];

@Injectable()
export class WorkspaceAccessService {
  private static readonly CACHE_MAX_SIZE = 10_000;
  private readonly cache = new Map<string, { role: WorkspaceRole; expiresAt: number }>();
  private readonly permissionCache = new Map<string, { permissions: Permission[]; expiresAt: number }>();

  constructor(
    @InjectRepository(WorkspaceMemberEntity)
    private readonly membershipRepository: Repository<WorkspaceMemberEntity>,
    @InjectRepository(ShareEntity)
    private readonly shareRepository: Repository<ShareEntity>,
    @InjectRepository(FileAclEntity)
    private readonly aclRepository: Repository<FileAclEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FolderEntity)
    private readonly folderRepository: Repository<FolderEntity>,
    @InjectRepository(PublicLinkEntity)
    private readonly publicLinkRepository: Repository<PublicLinkEntity>,
    @InjectRepository(WorkspaceCustomRoleEntity)
    private readonly customRoleRepository: Repository<WorkspaceCustomRoleEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    @InjectRepository(SpecialAccessRequestEntity)
    private readonly specialAccessRepository: Repository<SpecialAccessRequestEntity>,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    private readonly resourceWorkspaces: CapabilityResourceWorkspaceRegistry,
    @Optional() @Inject(FILE_POLICY_PORT) private readonly filePolicy?: FilePolicyPort,
  ) {}

  private cacheKey(userId: string, workspaceId: string): string {
    return `${userId}:${workspaceId}`;
  }

  async getRole(userId: string, workspaceId: string): Promise<WorkspaceRole | null> {
    const key = this.cacheKey(userId, workspaceId);
    const now = Date.now();
    const cached = this.cache.get(key);

    if (cached && cached.expiresAt > now) {
      return cached.role;
    }

    const membership = await this.membershipRepository.findOne({
      where: {
        userId,
        workspaceId,
      },
    });

    if (!membership) {
      this.cache.delete(key);
      return null;
    }

    if (this.cache.size >= WorkspaceAccessService.CACHE_MAX_SIZE) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, {
      role: membership.role,
      expiresAt: now + 10_000,
    });

    return membership.role;
  }

  async hasPermissions(userId: string, workspaceId: string, permissions: Permission[]): Promise<boolean> {
    if (await this.isBlockedPersonalWorkspaceAdminAccess(userId, workspaceId, permissions)) {
      return false;
    }

    const allowed = await this.getPermissions(userId, workspaceId);
    if (!allowed) {
      return false;
    }

    return permissions.every((requiredPermission) => allowed.includes(requiredPermission));
  }

  async getPermissions(userId: string, workspaceId: string): Promise<Permission[] | null> {
    const key = this.cacheKey(userId, workspaceId);
    const now = Date.now();
    const cached = this.permissionCache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.permissions;
    }

    const membership = await this.membershipRepository.findOne({
      where: {
        userId,
        workspaceId,
      },
    });

    if (!membership) {
      this.permissionCache.delete(key);
      return null;
    }

    if (membership.role === WorkspaceRole.CUSTOM && membership.customRoleId) {
      const customRole = await this.customRoleRepository.findOne({
        where: {
          id: membership.customRoleId,
          workspaceId,
        },
      });
      const permissions = customRole?.permissions ?? [];
      if (this.permissionCache.size >= WorkspaceAccessService.CACHE_MAX_SIZE) {
        const oldest = this.permissionCache.keys().next().value;
        if (oldest !== undefined) this.permissionCache.delete(oldest);
      }
      this.permissionCache.set(key, { permissions, expiresAt: now + 10_000 });
      return permissions;
    }

    const permissions = ROLE_PERMISSIONS[membership.role] ?? [];
    if (this.permissionCache.size >= WorkspaceAccessService.CACHE_MAX_SIZE) {
      const oldest = this.permissionCache.keys().next().value;
      if (oldest !== undefined) this.permissionCache.delete(oldest);
    }
    this.permissionCache.set(key, { permissions, expiresAt: now + 10_000 });
    return permissions;
  }

  async hasEffectivePermissions(
    userId: string,
    workspaceId: string,
    permissions: Permission[],
    target?: EffectivePermissionTarget,
  ): Promise<boolean> {
    if (target?.type === ShareResourceType.FILE && this.filePolicy?.canAccess && !await this.filePolicy.canAccess(target.id, workspaceId, userId)) return false;
    if (await this.isBlockedPersonalWorkspaceAdminAccess(userId, workspaceId, permissions)) {
      return false;
    }

    if (await this.hasPermissions(userId, workspaceId, permissions)) {
      return true;
    }

    if (!target) {
      return false;
    }

    if (await this.hasSharePermissions(userId, workspaceId, permissions, target)) {
      return true;
    }

    return this.hasAclPermissions(userId, workspaceId, permissions, target);
  }

  async getWorkspaceIdForShare(shareId: string): Promise<string | null> {
    const share = await this.shareRepository.findOne({ where: { id: shareId } });
    return share?.workspaceId ?? null;
  }

  async getWorkspaceIdForPublicLink(linkId: string): Promise<string | null> {
    const link = await this.publicLinkRepository.findOne({ where: { id: linkId } });
    return link?.workspaceId ?? null;
  }

  async getWorkspaceIdForTask(taskId: string): Promise<string | null> { return this.resourceWorkspaces.resolve('task', taskId); }

  async getWorkspaceIdForWorkflowInstance(instanceId: string): Promise<string | null> { return this.resourceWorkspaces.resolve('workflow-instance', instanceId); }
  async getWorkspaceIdForApprovalInstance(instanceId: string): Promise<string | null> { return this.resourceWorkspaces.resolve('approval-instance', instanceId); }

  async getWorkspaceIdForWorkflowTemplate(templateId: string): Promise<string | null> { return this.resourceWorkspaces.resolve('workflow-template', templateId); }

  async getWorkspaceIdForTaskBoard(boardId: string): Promise<string | null> { return this.resourceWorkspaces.resolve('task-board', boardId); }

  async getWorkspaceIdForFile(fileId: string): Promise<string | null> {
    const file = await this.fileRepository.findOne({ where: { id: fileId }, select: { id: true, workspaceId: true } });
    return file?.workspaceId ?? null;
  }

  async getWorkspaceIdForTransmittal(transmittalId: string): Promise<string | null> { return this.resourceWorkspaces.resolve('transmittal', transmittalId); }

  async getWorkspaceIdForReview(reviewId: string): Promise<string | null> { return this.resourceWorkspaces.resolve('review', reviewId); }

  async getWorkspaceIdForComment(commentId: string): Promise<string | null> { return this.resourceWorkspaces.resolve('comment', commentId); }

  private shareGrantsPermissions(share: ShareEntity, permissions: Permission[]): boolean {
    const granted = SHARE_PERMISSION_GRANTS[share.permission] ?? [];
    return permissions.every((permission) => granted.includes(permission));
  }

  private async isBlockedPersonalWorkspaceAdminAccess(
    userId: string,
    workspaceId: string,
    permissions: Permission[],
  ): Promise<boolean> {
    const includesOwnerOnlyPermission = permissions.some((permission) =>
      PERSONAL_WORKSPACE_OWNER_ONLY_PERMISSIONS.includes(permission),
    );
    if (!includesOwnerOnlyPermission) {
      return false;
    }

    const workspace = await this.workspaceRepository.findOne({
      where: {
        id: workspaceId,
      },
      select: {
        id: true,
        type: true,
        createdBy: true,
      },
    });

    if (workspace?.type !== WorkspaceType.PERSONAL || workspace.createdBy === userId) {
      return false;
    }

    const specialAccess = await this.findActiveSpecialAccess(userId, workspace, permissions);
    if (!specialAccess) {
      return true;
    }

    specialAccess.lastUsedAt = new Date();
    await this.specialAccessRepository.save(specialAccess);
    await this.auditService.log({
      workspaceId,
      userId,
      action: 'admin.special_access.use',
      resourceType: 'special_access_request',
      resourceId: specialAccess.id,
      details: {
        targetUserId: workspace.createdBy,
        targetWorkspaceId: workspace.id,
        permissions,
      },
    });

    return false;
  }

  private async findActiveSpecialAccess(
    userId: string,
    workspace: Pick<WorkspaceEntity, 'id' | 'createdBy'>,
    permissions: Permission[],
  ): Promise<SpecialAccessRequestEntity | null> {
    const now = new Date();
    const candidates = await this.specialAccessRepository
      .createQueryBuilder('access')
      .where('access.status = :status', { status: SpecialAccessStatus.APPROVED })
      .andWhere('access.requester_id = :userId', { userId })
      .andWhere('access.expires_at > :now', { now: now.toISOString() })
      .andWhere(
        `(
          (access.target_type = :targetUserType AND access.target_user_id = :targetUserId)
          OR
          (access.target_type = :targetWorkspaceType AND access.target_workspace_id = :targetWorkspaceId)
        )`,
        {
          targetUserType: SpecialAccessTargetType.USER,
          targetUserId: workspace.createdBy,
          targetWorkspaceType: SpecialAccessTargetType.WORKSPACE,
          targetWorkspaceId: workspace.id,
        },
      )
      .orderBy('access.expires_at', 'ASC')
      .getMany();

    return candidates.find((candidate) =>
      permissions.every((permission) => candidate.permissions.includes(permission)),
    ) ?? null;
  }

  private async hasSharePermissions(
    userId: string,
    workspaceId: string,
    permissions: Permission[],
    target: EffectivePermissionTarget,
  ): Promise<boolean> {
    const activeShares = await this.shareRepository
      .createQueryBuilder('share')
      .where('share.workspace_id = :workspaceId', { workspaceId })
      .andWhere('share.granted_to = :userId', { userId })
      .andWhere('(share.expires_at IS NULL OR share.expires_at > :now)', { now: new Date().toISOString() })
      .getMany();

    const permissionShares = activeShares.filter((share) => this.shareGrantsPermissions(share, permissions));
    if (permissionShares.length === 0) {
      return false;
    }

    if (target.type === ShareResourceType.FILE) {
      return this.hasFileSharePermission(workspaceId, target.id, permissionShares);
    }

    return this.hasFolderSharePermission(workspaceId, target.id, permissionShares);
  }

  private async hasFileSharePermission(
    workspaceId: string,
    fileId: string,
    shares: ShareEntity[],
  ): Promise<boolean> {
    if (
      shares.some(
        (share) => share.resourceType === ShareResourceType.FILE && share.resourceId === fileId,
      )
    ) {
      return true;
    }

    const file = await this.fileRepository.findOne({
      where: {
        id: fileId,
        workspaceId,
        isDeleted: false,
      },
    });
    if (!file) {
      return false;
    }

    return this.hasFolderSharePermission(workspaceId, file.folderId, shares);
  }

  private async hasFolderSharePermission(
    workspaceId: string,
    folderId: string,
    shares: ShareEntity[],
  ): Promise<boolean> {
    const folder = await this.folderRepository.findOne({
      where: {
        id: folderId,
        workspaceId,
        isDeleted: false,
      },
    });
    if (!folder) {
      return false;
    }

    const folderShareIds = shares
      .filter((share) => share.resourceType === ShareResourceType.FOLDER)
      .map((share) => share.resourceId);
    if (folderShareIds.length === 0) {
      return false;
    }

    const sharedFolders = await this.folderRepository.find({
      where: folderShareIds.map((id) => ({
        id,
        workspaceId,
        isDeleted: false,
      })),
    });

    return sharedFolders.some(
      (sharedFolder) =>
        folder.id === sharedFolder.id || folder.path.startsWith(`${sharedFolder.path}/`),
    );
  }

  private async hasAclPermissions(
    userId: string,
    workspaceId: string,
    permissions: Permission[],
    target: EffectivePermissionTarget,
  ): Promise<boolean> {
    const now = new Date();
    const userAcls = await this.aclRepository
      .createQueryBuilder('acl')
      .where('acl.workspace_id = :workspaceId', { workspaceId })
      .andWhere('(acl.expires_at IS NULL OR acl.expires_at > :now)', { now: now.toISOString() })
      .andWhere(
        `(acl.principal_type = :userType AND acl.principal_id = :userId)`,
        { userType: FileAclPrincipalType.USER, userId },
      )
      .getMany();

    if (userAcls.length === 0) {
      return false;
    }

    const directAcls = userAcls.filter(
      (acl) => acl.resourceType === target.type && acl.resourceId === target.id,
    );

    if (this.hasExplicitAclDeny(directAcls, permissions)) {
      return false;
    }

    if (this.aclGrantsPermissions(directAcls, permissions)) {
      return true;
    }

    if (target.type === ShareResourceType.FILE) {
      const file = await this.fileRepository.findOne({
        where: { id: target.id, workspaceId, isDeleted: false },
        select: { id: true, folderId: true },
      });

      if (file) {
        return this.hasInheritedAclPermissions(userAcls, workspaceId, file.folderId, permissions);
      }
    }

    if (target.type === ShareResourceType.FOLDER) {
      const folder = await this.folderRepository.findOne({
        where: { id: target.id, workspaceId, isDeleted: false },
        select: { id: true, parentId: true },
      });

      if (folder?.parentId) {
        return this.hasInheritedAclPermissions(userAcls, workspaceId, folder.parentId, permissions);
      }
    }

    return false;
  }

  private hasExplicitAclDeny(acls: FileAclEntity[], permissions: Permission[]): boolean {
    for (const acl of acls) {
      if (acl.type === FileAclType.DENY && acl.inheritedFrom === null) {
        const granted = ACL_PERMISSION_GRANTS[acl.permission] ?? [];
        if (permissions.some((perm) => granted.includes(perm))) {
          return true;
        }
      }
    }
    return false;
  }

  private aclGrantsPermissions(acls: FileAclEntity[], permissions: Permission[]): boolean {
    return permissions.every((requiredPermission) =>
      acls.some((acl) => {
        if (acl.type !== FileAclType.ALLOW) {
          return false;
        }
        const granted = ACL_PERMISSION_GRANTS[acl.permission] ?? [];
        return granted.includes(requiredPermission);
      }),
    );
  }

  private async hasInheritedAclPermissions(
    allAcls: FileAclEntity[],
    workspaceId: string,
    startFolderId: string,
    permissions: Permission[],
  ): Promise<boolean> {
    const visited = new Set<string>();
    let currentFolderId: string | null = startFolderId;

    while (currentFolderId && !visited.has(currentFolderId)) {
      visited.add(currentFolderId);

      const folderAcls = allAcls.filter(
        (acl) =>
          acl.resourceType === ShareResourceType.FOLDER &&
          acl.resourceId === currentFolderId,
      );

      if (this.hasExplicitAclDeny(folderAcls, permissions)) {
        return false;
      }

      if (this.aclGrantsPermissions(folderAcls, permissions)) {
        return true;
      }

      const folder = await this.folderRepository.findOne({
        where: { id: currentFolderId, workspaceId, isDeleted: false },
        select: { id: true, parentId: true },
      });

      currentFolderId = folder?.parentId ?? null;
    }

    return false;
  }

  invalidate(userId: string, workspaceId: string): void {
    this.cache.delete(this.cacheKey(userId, workspaceId));
    this.permissionCache.delete(this.cacheKey(userId, workspaceId));
  }
}
