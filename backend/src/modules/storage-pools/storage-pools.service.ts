import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  StoragePoolEntity,
  StoragePoolType,
  StorageReservationEntity,
  StorageReservationStatus,
  UserEntity,
  WorkspaceEntity,
} from '@entities/index';

@Injectable()
export class StoragePoolsService {
  constructor(
    @InjectRepository(StoragePoolEntity)
    private readonly poolRepository: Repository<StoragePoolEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(StorageReservationEntity)
    private readonly reservationRepository: Repository<StorageReservationEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
  ) {}

  private activeReservationStatuses(): StorageReservationStatus[] {
    return [StorageReservationStatus.RESERVED, StorageReservationStatus.PENDING_SCAN];
  }

  private repositories(manager?: EntityManager): {
    pools: Repository<StoragePoolEntity>;
    users: Repository<UserEntity>;
    reservations: Repository<StorageReservationEntity>;
  } {
    return {
      pools: manager?.getRepository(StoragePoolEntity) ?? this.poolRepository,
      users: manager?.getRepository(UserEntity) ?? this.userRepository,
      reservations: manager?.getRepository(StorageReservationEntity) ?? this.reservationRepository,
    };
  }

  async getPersonalQuotaOverview(userId: string): Promise<Record<string, string>> {
    const pool = await this.getOrCreatePersonalPool(userId);
    const ownedWorkspaces = await this.workspaceRepository.find({ where: { createdBy: userId } });
    const allocatedWorkspaceQuotaBytes = ownedWorkspaces.reduce(
      (sum, workspace) => sum + Number(workspace.quotaLimitBytes ?? 0),
      0,
    );
    const accountQuotaBytes = Number(pool.quotaBytes);
    const remainingWorkspaceQuotaBytes = Math.max(0, accountQuotaBytes - allocatedWorkspaceQuotaBytes);
    return {
      usedBytes: pool.usedBytes,
      quotaBytes: pool.quotaBytes,
      allocatedWorkspaceQuotaBytes: String(allocatedWorkspaceQuotaBytes),
      remainingWorkspaceQuotaBytes: String(remainingWorkspaceQuotaBytes),
    };
  }

  async getOrCreatePersonalPool(userId: string, manager?: EntityManager): Promise<StoragePoolEntity> {
    const { pools, users } = this.repositories(manager);
    const existing = await pools.findOne({
      where: {
        ownerUserId: userId,
        poolType: StoragePoolType.PERSONAL,
      },
    });
    if (existing) {
      return existing;
    }

    const user = await users.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException({
        message: 'User not found for personal storage pool.',
        errorCode: 'USER_NOT_FOUND',
        suggestedAction: 'Re-authenticate and retry.',
      });
    }

    await pools
      .createQueryBuilder()
      .insert()
      .into(StoragePoolEntity)
      .values({
        ownerUserId: user.id,
        poolType: StoragePoolType.PERSONAL,
        quotaBytes: user.storageQuotaBytes,
        usedBytes: user.storageUsedBytes,
      })
      .orIgnore()
      .execute();

    const createdOrExisting = await pools.findOne({
      where: {
        ownerUserId: user.id,
        poolType: StoragePoolType.PERSONAL,
      },
    });

    if (!createdOrExisting) {
      throw new NotFoundException({
        message: 'Personal storage pool could not be created.',
        errorCode: 'STORAGE_POOL_NOT_FOUND',
        suggestedAction: 'Retry the request or contact support if it persists.',
      });
    }

    return createdOrExisting;
  }

  async getActiveReservedBytes(userId: string, manager?: EntityManager): Promise<number> {
    const { reservations } = this.repositories(manager);
    const raw = await reservations
      .createQueryBuilder('reservation')
      .select('COALESCE(SUM(reservation.size_bytes), 0)', 'reserved')
      .where('(reservation.pool_owner_user_id = :userId OR (reservation.pool_owner_user_id IS NULL AND reservation.user_id = :userId))', { userId })
      .andWhere('reservation.status IN (:...statuses)', { statuses: this.activeReservationStatuses() })
      .andWhere('(reservation.status = :pendingScan OR reservation.expires_at > now())', {
        pendingScan: StorageReservationStatus.PENDING_SCAN,
      })
      .getRawOne<{ reserved: string }>();
    return Number(raw?.reserved ?? 0);
  }

  async enforcePersonalPoolQuota(userId: string, incomingBytes: number): Promise<StoragePoolEntity> {
    const pool = await this.getOrCreatePersonalPool(userId);
    const reserved = await this.getActiveReservedBytes(userId);
    if (Number(pool.usedBytes) + reserved + incomingBytes > Number(pool.quotaBytes)) {
      throw new BadRequestException({
        message: 'Personal storage pool quota exceeded.',
        errorCode: 'STORAGE_POOL_QUOTA_EXCEEDED',
        suggestedAction: 'Delete files, empty trash, delete old versions, or request more account storage.',
      });
    }
    return pool;
  }

  async increasePersonalUsage(userId: string, bytes: number | bigint, manager?: EntityManager): Promise<void> {
    if (bytes <= 0) {
      return;
    }
    const { pools } = this.repositories(manager);
    await this.getOrCreatePersonalPool(userId, manager);
    await pools.query(`WITH changed AS (UPDATE storage_pools SET used_bytes = used_bytes + $1 WHERE owner_user_id = $2 AND pool_type = $3 RETURNING used_bytes, quota_bytes)
      UPDATE users SET storage_used_bytes = changed.used_bytes, storage_quota_bytes = changed.quota_bytes FROM changed WHERE users.id = $2`, [BigInt(bytes).toString(), userId, StoragePoolType.PERSONAL]);
  }

  async decreasePersonalUsage(userId: string, bytes: number | bigint, manager?: EntityManager): Promise<void> {
    if (bytes <= 0) return;
    if (!manager) return this.poolRepository.manager.transaction(transaction => this.decreasePersonalUsage(userId, bytes, transaction));
    const { pools, users } = this.repositories(manager);
    await this.getOrCreatePersonalPool(userId, manager);
    const updatedRows = await pools.query(
      `WITH changed AS (UPDATE storage_pools
       SET used_bytes = GREATEST(0, used_bytes - $1)
       WHERE owner_user_id = $2 AND pool_type = $3
       RETURNING used_bytes, quota_bytes)
       SELECT used_bytes, quota_bytes FROM changed`,
      [typeof bytes === 'bigint' ? bytes.toString() : bytes, userId, StoragePoolType.PERSONAL],
    ) as Array<{ used_bytes: string; quota_bytes: string }>;
    const updated = updatedRows[0];
    if (!updated) return;
    await users.query(
      'UPDATE users SET storage_used_bytes = $1, storage_quota_bytes = $2 WHERE id = $3',
      [updated.used_bytes, updated.quota_bytes, userId],
    );
  }

  async setPersonalQuota(userId: string, quotaBytes: number, manager?: EntityManager): Promise<StoragePoolEntity> {
    const { pools, users } = this.repositories(manager);
    const pool = await this.getOrCreatePersonalPool(userId, manager);
    const workspaceRepository = manager?.getRepository(WorkspaceEntity) ?? this.workspaceRepository;
    const ownedWorkspaces = await workspaceRepository.find({ where: { createdBy: userId } });
    const allocatedWorkspaceQuotaBytes = ownedWorkspaces.reduce(
      (sum, workspace) => sum + Number(workspace.quotaLimitBytes ?? 0),
      0,
    );
    if (quotaBytes < allocatedWorkspaceQuotaBytes) {
      throw new BadRequestException({
        message: 'Account quota cannot be lower than the total quota assigned to owned workspaces.',
        errorCode: 'ACCOUNT_QUOTA_BELOW_WORKSPACE_ALLOCATION',
        details: { allocatedWorkspaceQuotaBytes: String(allocatedWorkspaceQuotaBytes) },
      });
    }
    pool.quotaBytes = String(quotaBytes);
    const saved = await pools.save(pool);

    const user = await users.findOne({ where: { id: userId } });
    if (user) {
      user.storageQuotaBytes = saved.quotaBytes;
      user.storageUsedBytes = saved.usedBytes;
      await users.save(user);
    }
    return saved;
  }

  async list(userId: string, poolType?: string, roles: string[] = []): Promise<StoragePoolEntity[]> {
    const where: Record<string, unknown> = {};
    if (!roles.some((role) => ['super_admin', 'admin'].includes(role))) {
      where.ownerUserId = userId;
    }
    if (poolType) {
      where.poolType = poolType;
    }
    return this.poolRepository.find({ where, order: { createdAt: 'DESC' } });
  }

  async findById(id: string, userId: string, roles: string[] = []): Promise<StoragePoolEntity> {
    const where: Record<string, unknown> = { id };
    if (!roles.some((role) => ['super_admin', 'admin'].includes(role))) {
      where.ownerUserId = userId;
    }
    const pool = await this.poolRepository.findOne({ where });
    if (!pool) {
      throw new NotFoundException({
        message: 'Storage pool not found.',
        errorCode: 'STORAGE_POOL_NOT_FOUND',
      });
    }
    return pool;
  }

  async createPool(
    _actorId: string,
    ownerUserId: string,
    quotaBytes?: number,
  ): Promise<StoragePoolEntity> {
    const user = await this.userRepository.findOne({ where: { id: ownerUserId } });
    if (!user) {
      throw new NotFoundException({
        message: 'User not found.',
        errorCode: 'USER_NOT_FOUND',
      });
    }

    const existing = await this.poolRepository.findOne({
      where: { ownerUserId, poolType: StoragePoolType.PERSONAL },
    });
    if (existing) {
      throw new BadRequestException({
        message: 'User already has a personal storage pool.',
        errorCode: 'STORAGE_POOL_EXISTS',
      });
    }

    const pool = this.poolRepository.create({
      ownerUserId,
      poolType: StoragePoolType.PERSONAL,
      quotaBytes: String(quotaBytes ?? user.storageQuotaBytes),
      usedBytes: '0',
    });

    return this.poolRepository.save(pool);
  }
}
