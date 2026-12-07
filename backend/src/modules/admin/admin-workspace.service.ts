import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { WorkspaceEntity } from '@entities/workspace.entity'
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity'
import { UserEntity } from '@entities/user.entity'
import { FileEntity } from '@entities/file.entity'
import { PaginatedResult, resolvePagination } from '@common/dto/pagination-query.dto'
import { WorkspaceRole } from '@common/guards/workspace-role.enum'
import { AuditService } from '@modules/audit/audit.service'
import {
  AdminWorkspaceListDto,
  AdminTransferWorkspaceOwnerDto,
} from './dto-admin'

@Injectable()
export class AdminWorkspaceService {
  constructor(
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepository: Repository<WorkspaceMemberEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    private readonly auditService: AuditService,
  ) {}

  async listWorkspaces(
    actor: { id: string; roles?: string[] },
    query: AdminWorkspaceListDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    const { page, limit, skip } = resolvePagination(query)
    const qb = this.workspaceRepository.createQueryBuilder('workspace')
      .leftJoin('users', 'owner', 'owner.id = workspace.created_by')

    if (query.search) {
      const searchLike = `%${query.search.trim()}%`
      qb.andWhere('(workspace.name ILIKE :search OR workspace.description ILIKE :search OR owner.name ILIKE :search)', {
        search: searchLike,
      })
    }

    if (query.type) {
      qb.andWhere('workspace.type = :type', { type: query.type })
    }

    if (query.status === 'archived') {
      qb.andWhere('workspace.is_archived = true')
    } else if (query.status === 'active') {
      qb.andWhere('workspace.is_archived = false')
    }

    qb.orderBy('workspace.createdAt', 'DESC')
      .skip(skip)
      .take(limit)

    const [workspaces, total] = await qb.getManyAndCount()

    const items = await Promise.all(workspaces.map(async (workspace) => {
      const [memberCount, fileCount, owner] = await Promise.all([
        this.memberRepository.count({ where: { workspaceId: workspace.id } }),
        this.fileRepository.count({ where: { workspaceId: workspace.id } }),
        this.userRepository.findOne({ where: { id: workspace.createdBy } }),
      ])

      return {
        id: workspace.id,
        name: workspace.name,
        type: workspace.type,
        description: workspace.description,
        isArchived: workspace.isArchived,
        archivedAt: workspace.archivedAt,
        storageQuotaBytes: workspace.storageQuotaBytes,
        storageUsedBytes: workspace.storageUsedBytes,
        quotaLimitBytes: workspace.quotaLimitBytes,
        createdBy: workspace.createdBy,
        owner: owner ? { id: owner.id, name: owner.name, email: owner.email } : null,
        memberCount,
        fileCount,
        lastActivityAt: workspace.lastActivityAt,
        createdAt: workspace.createdAt,
        updatedAt: workspace.updatedAt,
      }
    }))

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.workspaces.list',
      resourceType: 'workspace',
      resourceId: 'list',
      details: { filters: { search: query.search, type: query.type, status: query.status, page, limit } },
    })

    return { items, total, page, limit }
  }

  async getWorkspaceDetail(workspaceId: string): Promise<Record<string, unknown>> {
    const workspace = await this.findWorkspaceOrThrow(workspaceId)
    const [members, owner, files] = await Promise.all([
      this.memberRepository.find({
        where: { workspaceId },
        relations: ['user'],
        order: { createdAt: 'ASC' },
      }),
      this.userRepository.findOne({ where: { id: workspace.createdBy } }),
      this.fileRepository.count({ where: { workspaceId } }),
    ])

    return {
      id: workspace.id,
      name: workspace.name,
      type: workspace.type,
      description: workspace.description,
      storageQuotaBytes: workspace.storageQuotaBytes,
      storageUsedBytes: workspace.storageUsedBytes,
      quotaLimitBytes: workspace.quotaLimitBytes,
      color: workspace.color,
      visibility: workspace.visibility,
      defaultMemberRole: workspace.defaultMemberRole,
      allowMemberInvite: workspace.allowMemberInvite,
      allowPublicShareLink: workspace.allowPublicShareLink,
      isArchived: workspace.isArchived,
      archivedAt: workspace.archivedAt,
      lastActivityAt: workspace.lastActivityAt,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
      createdBy: workspace.createdBy,
      owner: owner ? { id: owner.id, name: owner.name, email: owner.email } : null,
      sharingPolicy: workspace.sharingPolicy,
      retentionPolicy: workspace.retentionPolicy,
      members: members.map((member) => ({
        id: member.id,
        workspaceId: member.workspaceId,
        userId: member.userId,
        user: member.user
          ? { id: member.user.id, name: member.user.name, email: member.user.email }
          : null,
        email: member.user?.email ?? null,
        name: member.user?.name ?? null,
        role: member.role,
        customRoleId: member.customRoleId,
        createdAt: member.createdAt,
      })),
      fileCount: files,
    }
  }

  async archiveWorkspace(
    actor: { id: string; roles?: string[] },
    workspaceId: string,
  ): Promise<WorkspaceEntity> {
    const workspace = await this.findWorkspaceOrThrow(workspaceId)
    workspace.isArchived = true
    workspace.archivedAt = new Date()
    const saved = await this.workspaceRepository.save(workspace)

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'admin.workspace.archive',
      resourceType: 'workspace',
      resourceId: workspaceId,
      details: { workspaceName: workspace.name },
    })

    return saved
  }

  async restoreWorkspace(
    actor: { id: string; roles?: string[] },
    workspaceId: string,
  ): Promise<WorkspaceEntity> {
    const workspace = await this.findWorkspaceOrThrow(workspaceId)
    workspace.isArchived = false
    workspace.archivedAt = null
    const saved = await this.workspaceRepository.save(workspace)

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'admin.workspace.restore',
      resourceType: 'workspace',
      resourceId: workspaceId,
      details: { workspaceName: workspace.name },
    })

    return saved
  }

  async transferWorkspaceOwner(
    actor: { id: string; roles?: string[] },
    workspaceId: string,
    body: AdminTransferWorkspaceOwnerDto,
  ): Promise<Record<string, unknown>> {
    const workspace = await this.findWorkspaceOrThrow(workspaceId)
    const newOwner = await this.userRepository.findOne({ where: { id: body.newOwnerId } })
    if (!newOwner) {
      throw new NotFoundException({
        message: 'Target user not found.',
        errorCode: 'USER_NOT_FOUND',
      })
    }

    workspace.createdBy = body.newOwnerId
    await this.workspaceRepository.save(workspace)

    let targetMembership = await this.memberRepository.findOne({
      where: { workspaceId, userId: body.newOwnerId },
    })
    if (!targetMembership) {
      targetMembership = this.memberRepository.create({
        workspaceId,
        userId: body.newOwnerId,
        role: WorkspaceRole.OWNER,
      })
    }
    targetMembership.role = WorkspaceRole.OWNER
    await this.memberRepository.save(targetMembership)

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'admin.workspace.transfer_owner',
      resourceType: 'workspace',
      resourceId: workspaceId,
      details: {
        workspaceName: workspace.name,
        previousOwnerId: workspace.createdBy,
        newOwnerId: body.newOwnerId,
        newOwnerEmail: newOwner.email,
      },
    })

    return {
      workspaceId,
      newOwnerId: body.newOwnerId,
      workspaceName: workspace.name,
    }
  }

  async deleteWorkspace(
    actor: { id: string; roles?: string[] },
    workspaceId: string,
  ): Promise<void> {
    const workspace = await this.findWorkspaceOrThrow(workspaceId)
    const fileCount = await this.fileRepository.count({ where: { workspaceId } })
    if (fileCount > 0) {
      throw new BadRequestException({
        message: 'Workspace still contains files and cannot be deleted.',
        errorCode: 'WORKSPACE_NOT_EMPTY',
        suggestedAction: 'Archive the workspace or delete all files first.',
      })
    }

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'admin.workspace.delete',
      resourceType: 'workspace',
      resourceId: workspaceId,
      details: { workspaceName: workspace.name },
    })

    await this.workspaceRepository.delete({ id: workspaceId })
  }

  private async findWorkspaceOrThrow(workspaceId: string): Promise<WorkspaceEntity> {
    const workspace = await this.workspaceRepository.findOne({ where: { id: workspaceId } })
    if (!workspace) {
      throw new NotFoundException({
        message: 'Workspace not found.',
        errorCode: 'WORKSPACE_NOT_FOUND',
      })
    }
    return workspace
  }
}
