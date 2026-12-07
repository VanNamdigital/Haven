import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { IsNull, Repository } from 'typeorm'
import { UserEntity } from '@entities/user.entity'
import { UserSessionEntity } from '@entities/user-session.entity'
import { WorkspaceEntity } from '@entities/workspace.entity'
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity'
import { AuditLogEntity } from '@entities/audit-log.entity'
import { UserAccountStatus, WorkspaceType } from '@entities/enums'
import { WorkspaceRole } from '@common/guards/workspace-role.enum'
import { PaginatedResult, resolvePagination } from '@common/dto/pagination-query.dto'
import { AuditService } from '@modules/audit/audit.service'
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service'
import { SessionsService } from '@modules/users/sessions.service'
import {
  AdminUserListDto,
  AdminSetUserQuotaDto,
  AdminTransferUserDataDto,
} from './dto-admin'

@Injectable()
export class AdminUserService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(UserSessionEntity)
    private readonly sessionRepository: Repository<UserSessionEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepository: Repository<WorkspaceMemberEntity>,
    @InjectRepository(AuditLogEntity)
    private readonly auditRepository: Repository<AuditLogEntity>,
    private readonly auditService: AuditService,
    private readonly storagePoolsService: StoragePoolsService,
    private readonly sessionsService: SessionsService,
  ) {}

  async listUsers(
    actor: { id: string; roles?: string[] },
    query: AdminUserListDto,
  ): Promise<PaginatedResult<UserEntity>> {
    const { page, limit, skip } = resolvePagination(query)
    const qb = this.userRepository.createQueryBuilder('user')

    if (query.search) {
      const searchLike = `%${query.search.trim()}%`
      qb.andWhere('(user.name ILIKE :search OR user.email ILIKE :search)', { search: searchLike })
    }

    if (query.status) {
      qb.andWhere('user.status = :status', { status: query.status })
    }

    qb.orderBy('user.created_at', 'DESC')
      .skip(skip)
      .take(limit)

    const [items, total] = await qb.getManyAndCount()

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.users.list',
      resourceType: 'user',
      resourceId: 'list',
      details: { filters: { search: query.search, status: query.status, page, limit } },
    })

    return { items, total, page, limit }
  }

  async getUserDetail(userId: string): Promise<Record<string, unknown>> {
    const user = await this.userRepository.findOne({ where: { id: userId } })
    if (!user) {
      throw new NotFoundException({
        message: 'User not found.',
        errorCode: 'USER_NOT_FOUND',
      })
    }

    const [activeSessions, workspaceCount, recentActivity] = await Promise.all([
      this.sessionRepository.count({
        where: { userId, revokedAt: IsNull() },
      }),
      this.memberRepository.count({ where: { userId } }),
      this.auditRepository.find({
        where: { userId },
        order: { createdAt: 'DESC' },
        take: 20,
      }),
    ])

    return {
      id: user.id,
      keycloakId: user.keycloakId,
      email: user.email,
      name: user.name,
      status: user.status,
      storageQuotaBytes: user.storageQuotaBytes,
      storageUsedBytes: user.storageUsedBytes,
      teamId: user.teamId,
      teamQuotaBytes: user.teamQuotaBytes,
      lockedAt: user.lockedAt,
      deactivatedAt: user.deactivatedAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      preferences: user.preferences,
      stats: {
        activeSessions,
        workspaceCount,
        recentActivityCount: recentActivity.length,
      },
      recentActivity: recentActivity.slice(0, 10).map((entry) => ({
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        workspaceId: entry.workspaceId,
        createdAt: entry.createdAt,
      })),
    }
  }

  async updateUserStatus(
    actor: { id: string; roles?: string[] },
    userId: string,
    status: UserAccountStatus,
  ): Promise<UserEntity & { workspacesRequiringTransfer?: Array<{ workspaceId: string; workspaceName: string }> }> {
    const user = await this.findUserOrThrow(userId)
    user.status = status
    user.lockedAt = status === UserAccountStatus.LOCKED ? new Date() : null
    user.deactivatedAt = status === UserAccountStatus.DEACTIVATED ? new Date() : null
    const saved = await this.userRepository.save(user)

    const workspacesRequiringTransfer: Array<{ workspaceId: string; workspaceName: string }> = []

    if (status === UserAccountStatus.DEACTIVATED || status === UserAccountStatus.LOCKED) {
      const revoked = await this.sessionsService.revokeAllUserSessionsForAdmin(userId)

      await this.auditService.log({
        workspaceId: null,
        userId: actor.id,
        action: 'admin.user.sessions.revoke_all',
        resourceType: 'user',
        resourceId: userId,
        details: { email: user.email, revoked: revoked.revoked, reason: `user_${status}` },
      })
    }

    if (status === UserAccountStatus.DEACTIVATED) {
      const ownerMemberships = await this.memberRepository.find({
        where: { userId, role: WorkspaceRole.OWNER },
      })

      for (const membership of ownerMemberships) {
        const ownerCount = await this.memberRepository.count({
          where: { workspaceId: membership.workspaceId, role: WorkspaceRole.OWNER },
        })

        if (ownerCount <= 1) {
          const workspace = await this.workspaceRepository.findOne({ where: { id: membership.workspaceId } })
          workspacesRequiringTransfer.push({
            workspaceId: membership.workspaceId,
            workspaceName: workspace?.name ?? membership.workspaceId,
          })
        }
      }
    }

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: `admin.user.${status}`,
      resourceType: 'user',
      resourceId: userId,
      details: { email: user.email, status },
    })

    const result = saved as UserEntity & { workspacesRequiringTransfer?: Array<{ workspaceId: string; workspaceName: string }> }
    if (workspacesRequiringTransfer.length > 0) {
      result.workspacesRequiringTransfer = workspacesRequiringTransfer
    }

    return result
  }

  async setUserQuota(
    actor: { id: string; roles?: string[] },
    userId: string,
    body: AdminSetUserQuotaDto,
  ): Promise<UserEntity> {
    if (!actor.roles?.includes('super_admin')) {
      throw new ForbiddenException({
        message: 'Only a Super Admin can change a user account quota.',
        errorCode: 'ACCOUNT_QUOTA_FORBIDDEN',
      })
    }
    const user = await this.findUserOrThrow(userId)
    const pool = await this.storagePoolsService.setPersonalQuota(userId, body.storageQuotaBytes)
    user.storageQuotaBytes = pool.quotaBytes
    user.storageUsedBytes = pool.usedBytes
    const saved = await this.userRepository.save(user)

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.user.quota.update',
      resourceType: 'user',
      resourceId: userId,
      details: { storageQuotaBytes: user.storageQuotaBytes },
    })

    return saved
  }

  async getUserSessions(userId: string): Promise<UserSessionEntity[]> {
    await this.findUserOrThrow(userId)
    return this.sessionsService.getActiveSessionsForAdmin(userId)
  }

  async revokeUserSessions(
    actor: { id: string; roles?: string[] },
    userId: string,
  ): Promise<{ revoked: number }> {
    const user = await this.findUserOrThrow(userId)
    const result = await this.sessionsService.revokeAllUserSessionsForAdmin(userId)

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.user.sessions.revoke_all',
      resourceType: 'user',
      resourceId: userId,
      details: { email: user.email, revoked: result.revoked },
    })

    return { revoked: result.revoked }
  }

  async transferUserData(
    actor: { id: string; roles?: string[] },
    fromUserId: string,
    body: AdminTransferUserDataDto,
  ): Promise<{ transferredWorkspaces: number }> {
    const fromUser = await this.findUserOrThrow(fromUserId)
    const toUser = await this.findUserOrThrow(body.targetUserId)

    const personalWorkspaces = await this.workspaceRepository.find({
      where: { createdBy: fromUserId, type: WorkspaceType.PERSONAL },
    })

    let transferredWorkspaces = 0
    for (const workspace of personalWorkspaces) {
      workspace.createdBy = body.targetUserId
      await this.workspaceRepository.save(workspace)

      let targetMembership = await this.memberRepository.findOne({
        where: { workspaceId: workspace.id, userId: body.targetUserId },
      })
      if (!targetMembership) {
        targetMembership = this.memberRepository.create({
          workspaceId: workspace.id,
          userId: body.targetUserId,
          role: 'owner' as any,
        })
      }
      targetMembership.role = 'owner' as any
      await this.memberRepository.save(targetMembership)

      transferredWorkspaces += 1
    }

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.user.transfer_data',
      resourceType: 'user',
      resourceId: fromUserId,
      details: {
        fromUserEmail: fromUser.email,
        toUserEmail: toUser.email,
        targetUserId: body.targetUserId,
        transferredWorkspaces,
      },
    })

    return { transferredWorkspaces }
  }

  private async findUserOrThrow(userId: string): Promise<UserEntity> {
    const user = await this.userRepository.findOne({ where: { id: userId } })
    if (!user) {
      throw new NotFoundException({
        message: 'User not found.',
        errorCode: 'USER_NOT_FOUND',
      })
    }
    return user
  }
}
