import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FileAclEntity } from '@entities/file-acl.entity';
import { FolderEntity } from '@entities/folder.entity';
import { FileEntity } from '@entities/file.entity';
import { FileAclPrincipalType, FileAclType, SharePermission, ShareResourceType } from '@entities/enums';
import { Permission } from '@common/decorators/permissions.decorator';
import { AUDIT_SINK, type AuditSink } from '@platform/ports';

const ACL_PERMISSION_GRANTS: Record<SharePermission, Permission[]> = {
  [SharePermission.VIEW]: [Permission.VIEW],
  [SharePermission.COMMENT]: [Permission.VIEW, Permission.COMMENT],
  [SharePermission.DOWNLOAD]: [Permission.VIEW, Permission.DOWNLOAD],
  [SharePermission.EDIT]: [Permission.VIEW, Permission.DOWNLOAD, Permission.UPLOAD, Permission.EDIT],
};

export interface AddAclParams {
  workspaceId: string;
  resourceType: ShareResourceType;
  resourceId: string;
  principalType: FileAclPrincipalType;
  principalId: string;
  permission: SharePermission;
  type: FileAclType;
  inheritedFrom?: string | null;
  expiresAt?: Date | null;
  userId: string;
}

@Injectable()
export class FileAclService {
  constructor(
    @InjectRepository(FileAclEntity)
    private readonly aclRepository: Repository<FileAclEntity>,
    @InjectRepository(FolderEntity)
    private readonly folderRepository: Repository<FolderEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
  ) {}

  async getAcls(
    resourceType: ShareResourceType,
    resourceId: string,
    workspaceId: string,
  ): Promise<FileAclEntity[]> {
    return this.aclRepository.find({
      where: {
        workspaceId,
        resourceType,
        resourceId,
      },
      order: { createdAt: 'DESC' },
    });
  }

  async addAcl(params: AddAclParams): Promise<FileAclEntity> {
    const entry = this.aclRepository.create({
      workspaceId: params.workspaceId,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      principalType: params.principalType,
      principalId: params.principalId,
      permission: params.permission,
      type: params.type ?? FileAclType.ALLOW,
      inheritedFrom: params.inheritedFrom ?? null,
      expiresAt: params.expiresAt ?? null,
      createdBy: params.userId,
    });

    const saved = await this.aclRepository.save(entry);

    await this.auditService.log({
      workspaceId: params.workspaceId,
      userId: params.userId,
      action: 'file_acl.create',
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      details: {
        aclId: saved.id,
        principalType: params.principalType,
        principalId: params.principalId,
        permission: params.permission,
        type: params.type,
        inheritedFrom: params.inheritedFrom ?? null,
      },
    });

    return saved;
  }

  async updateAcl(
    id: string,
    params: { permission?: SharePermission; type?: FileAclType; expiresAt?: Date | null },
    userId: string,
  ): Promise<FileAclEntity> {
    const entry = await this.aclRepository.findOne({ where: { id } });
    if (!entry) {
      throw new Error('ACL entry not found.');
    }
    if (params.permission !== undefined) entry.permission = params.permission;
    if (params.type !== undefined) entry.type = params.type;
    if (params.expiresAt !== undefined) entry.expiresAt = params.expiresAt;
    const saved = await this.aclRepository.save(entry);
    await this.auditService.log({
      workspaceId: entry.workspaceId,
      userId,
      action: 'file_acl.update',
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      details: {
        aclId: saved.id,
        principalType: entry.principalType,
        principalId: entry.principalId,
        permission: saved.permission,
        type: saved.type,
      },
    });
    return saved;
  }

  async removeAcl(id: string, userId: string): Promise<void> {
    const entry = await this.aclRepository.findOne({ where: { id } });
    if (!entry) {
      return;
    }

    await this.aclRepository.remove(entry);

    await this.auditService.log({
      workspaceId: entry.workspaceId,
      userId,
      action: 'file_acl.delete',
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      details: {
        aclId: entry.id,
        principalType: entry.principalType,
        principalId: entry.principalId,
        permission: entry.permission,
        type: entry.type,
      },
    });
  }

  async resolveEffectiveAcl(
    workspaceId: string,
    resourceType: ShareResourceType,
    resourceId: string,
    userId: string,
  ): Promise<FileAclEntity[]> {
    const now = new Date();
    const allAcls = await this.aclRepository
      .createQueryBuilder('acl')
      .where('acl.workspace_id = :workspaceId', { workspaceId })
      .andWhere('(acl.expires_at IS NULL OR acl.expires_at > :now)', { now: now.toISOString() })
      .andWhere(
        `(
          (acl.principal_type = :userType AND acl.principal_id = :userId)
        )`,
        {
          userType: FileAclPrincipalType.USER,
          userId,
        },
      )
      .getMany();

    const explicit = allAcls.filter(
      (acl) => acl.resourceType === resourceType && acl.resourceId === resourceId,
    );

    if (resourceType === ShareResourceType.FILE) {
      const file = await this.fileRepository.findOne({
        where: { id: resourceId, workspaceId, isDeleted: false },
        select: { id: true, folderId: true },
      });

      if (file) {
        const inherited = await this.resolveFolderInheritedAcls(
          allAcls,
          workspaceId,
          file.folderId,
        );
        return [...explicit, ...inherited];
      }
    }

    if (resourceType === ShareResourceType.FOLDER) {
      const folder = await this.folderRepository.findOne({
        where: { id: resourceId, workspaceId, isDeleted: false },
        select: { id: true, parentId: true, path: true },
      });

      if (folder && folder.parentId) {
        const inherited = await this.resolveFolderInheritedAcls(
          allAcls,
          workspaceId,
          folder.parentId,
        );
        return [...explicit, ...inherited];
      }
    }

    return explicit;
  }

  async hasAccess(
    workspaceId: string,
    resourceType: ShareResourceType,
    resourceId: string,
    userId: string,
    requiredPermission: Permission,
  ): Promise<boolean> {
    const acls = await this.resolveEffectiveAcl(workspaceId, resourceType, resourceId, userId);

    if (acls.length === 0) {
      return false;
    }

    for (const acl of acls) {
      if (acl.type === FileAclType.DENY && acl.resourceType === resourceType && acl.resourceId === resourceId && acl.inheritedFrom === null) {
        const granted = ACL_PERMISSION_GRANTS[acl.permission] ?? [];
        if (granted.includes(requiredPermission)) {
          return false;
        }
      }
    }

    for (const acl of acls) {
      if (acl.type === FileAclType.ALLOW) {
        const granted = ACL_PERMISSION_GRANTS[acl.permission] ?? [];
        if (granted.includes(requiredPermission)) {
          return true;
        }
      }
    }

    return false;
  }

  private async resolveFolderInheritedAcls(
    allAcls: FileAclEntity[],
    workspaceId: string,
    startFolderId: string,
  ): Promise<FileAclEntity[]> {
    const inherited: FileAclEntity[] = [];
    const visited = new Set<string>();

    let currentFolderId: string | null = startFolderId;
    while (currentFolderId && !visited.has(currentFolderId)) {
      visited.add(currentFolderId);

      const folderAcls = allAcls.filter(
        (acl) =>
          acl.resourceType === ShareResourceType.FOLDER &&
          acl.resourceId === currentFolderId,
      );
      inherited.push(...folderAcls);

      const folder = await this.folderRepository.findOne({
        where: { id: currentFolderId, workspaceId, isDeleted: false },
        select: { id: true, parentId: true },
      });

      currentFolderId = folder?.parentId ?? null;
    }

    return inherited;
  }
}
