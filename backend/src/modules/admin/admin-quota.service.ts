import { Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { UserEntity } from '@entities/user.entity'
import { WorkspaceEntity } from '@entities/workspace.entity'
import { StoragePoolEntity } from '@entities/storage-pool.entity'
import { StoragePoolType } from '@entities/enums'
import { AuditService } from '@modules/audit/audit.service'
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service'

export type QuotaDefaults = {
  defaultUserQuotaBytes: number
  defaultWorkspaceQuotaBytes: number
}

const DEFAULT_QUOTA_DEFAULTS: QuotaDefaults = {
  defaultUserQuotaBytes: 5368709120,
  defaultWorkspaceQuotaBytes: 10737418240,
}

@Injectable()
export class AdminQuotaService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    @InjectRepository(StoragePoolEntity)
    private readonly poolRepository: Repository<StoragePoolEntity>,
    private readonly auditService: AuditService,
    private readonly storagePoolsService: StoragePoolsService,
  ) {}

  async getSystemStats(): Promise<Record<string, unknown>> {
    const [userCount, workspaceCount] = await Promise.all([
      this.userRepository.count(),
      this.workspaceRepository.count(),
    ])

    const poolResult = await this.poolRepository
      .createQueryBuilder('pool')
      .select('COALESCE(SUM(pool.quota_bytes::bigint), 0)', 'totalQuota')
      .addSelect('COALESCE(SUM(pool.used_bytes::bigint), 0)', 'totalUsed')
      .getRawOne<{ totalQuota: string; totalUsed: string }>()

    const workspaceResult = await this.workspaceRepository
      .createQueryBuilder('workspace')
      .select('COALESCE(SUM(workspace.storage_quota_bytes::bigint), 0)', 'totalQuota')
      .addSelect('COALESCE(SUM(workspace.storage_used_bytes::bigint), 0)', 'totalUsed')
      .getRawOne<{ totalQuota: string; totalUsed: string }>()

    return {
      totalUsers: userCount,
      totalWorkspaces: workspaceCount,
      storage: {
        totalQuotaBytes: String(Number(poolResult?.totalQuota ?? 0) + Number(workspaceResult?.totalQuota ?? 0)),
        totalUsedBytes: String(Number(poolResult?.totalUsed ?? 0) + Number(workspaceResult?.totalUsed ?? 0)),
        poolTotalQuotaBytes: poolResult?.totalQuota ?? '0',
        poolTotalUsedBytes: poolResult?.totalUsed ?? '0',
        workspaceTotalQuotaBytes: workspaceResult?.totalQuota ?? '0',
        workspaceTotalUsedBytes: workspaceResult?.totalUsed ?? '0',
      },
    }
  }

  getQuotaDefaults(): QuotaDefaults {
    return { ...DEFAULT_QUOTA_DEFAULTS }
  }

  async setQuotaDefaults(
    actor: { id: string; roles?: string[] },
    settings: Partial<QuotaDefaults>,
  ): Promise<QuotaDefaults> {
    if (settings.defaultUserQuotaBytes !== undefined) {
      DEFAULT_QUOTA_DEFAULTS.defaultUserQuotaBytes = settings.defaultUserQuotaBytes
    }
    if (settings.defaultWorkspaceQuotaBytes !== undefined) {
      DEFAULT_QUOTA_DEFAULTS.defaultWorkspaceQuotaBytes = settings.defaultWorkspaceQuotaBytes
    }

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.quota.defaults.update',
      resourceType: 'system_settings',
      resourceId: 'quota_defaults',
      details: settings as unknown as Record<string, unknown>,
    })

    return { ...DEFAULT_QUOTA_DEFAULTS }
  }

  async getUserQuotaUsage(userId: string): Promise<Record<string, unknown>> {
    const user = await this.userRepository.findOne({ where: { id: userId } })
    if (!user) {
      throw new NotFoundException({
        message: 'User not found.',
        errorCode: 'USER_NOT_FOUND',
      })
    }

    const pool = await this.storagePoolsService.getOrCreatePersonalPool(userId)
    const ownedWorkspaces = await this.workspaceRepository.find({
      where: { createdBy: userId },
    })

    const workspaceQuotaDetails = await Promise.all(ownedWorkspaces.map(async (workspace) => ({
      id: workspace.id,
      name: workspace.name,
      storageUsedBytes: workspace.storageUsedBytes,
      quotaLimitBytes: workspace.quotaLimitBytes,
    })))

    const totalWorkspaceUsed = ownedWorkspaces.reduce(
      (sum, w) => sum + Number(w.storageUsedBytes),
      0,
    )

    return {
      userId,
      email: user.email,
      name: user.name,
      storageQuotaBytes: pool.quotaBytes,
      storageUsedBytes: pool.usedBytes,
      remainingBytes: String(Math.max(0, Number(pool.quotaBytes) - Number(pool.usedBytes))),
      usagePercent: Number(pool.quotaBytes) > 0
        ? Math.round((Number(pool.usedBytes) / Number(pool.quotaBytes)) * 10000) / 100
        : 0,
      poolType: StoragePoolType.PERSONAL,
      ownedWorkspaces: workspaceQuotaDetails,
      totalWorkspaceUsedBytes: String(totalWorkspaceUsed),
    }
  }

  async getWorkspaceQuotaUsage(workspaceId: string): Promise<Record<string, unknown>> {
    const workspace = await this.workspaceRepository.findOne({ where: { id: workspaceId } })
    if (!workspace) {
      throw new NotFoundException({
        message: 'Workspace not found.',
        errorCode: 'WORKSPACE_NOT_FOUND',
      })
    }

    const ownerPool = await this.storagePoolsService.getOrCreatePersonalPool(workspace.createdBy)
    const effectiveQuota = workspace.quotaLimitBytes
      ? Number(workspace.quotaLimitBytes)
      : Number(ownerPool.quotaBytes)

    return {
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      workspaceType: workspace.type,
      storageUsedBytes: workspace.storageUsedBytes,
      workspaceQuotaLimitBytes: workspace.quotaLimitBytes,
      accountQuotaBytes: ownerPool.quotaBytes,
      accountUsedBytes: ownerPool.usedBytes,
      effectiveQuotaBytes: String(effectiveQuota),
      usagePercent: effectiveQuota > 0
        ? Math.round((Number(workspace.storageUsedBytes) / effectiveQuota) * 10000) / 100
        : 0,
      ownerId: workspace.createdBy,
      poolType: StoragePoolType.PERSONAL,
    }
  }
}
