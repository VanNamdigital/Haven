import { describe, expect, it } from '@jest/globals';
import type { Repository } from 'typeorm';
import { StoragePoolEntity } from '@entities/storage-pool.entity';
import { WorkspaceEntity } from '@entities/workspace.entity';
import { StorageReservationEntity } from '@entities/storage-reservation.entity';
import { UserEntity } from '@entities/user.entity';
import { StoragePoolsService } from './storage-pools.service';

class PoolRepository {
  findCalls: Array<Record<string, unknown>> = [];
  findOneCalls: Array<Record<string, unknown>> = [];
  pool: StoragePoolEntity | null = null;

  async find(options: Record<string, unknown>): Promise<StoragePoolEntity[]> {
    this.findCalls.push(options);
    return [];
  }

  async findOne(options: Record<string, unknown>): Promise<StoragePoolEntity | null> {
    this.findOneCalls.push(options);
    return this.pool;
  }

  async save(pool: StoragePoolEntity): Promise<StoragePoolEntity> {
    this.pool = pool;
    return pool;
  }
}

function createService(): { service: StoragePoolsService; pools: PoolRepository } {
  const pools = new PoolRepository();
  return {
    service: new StoragePoolsService(
      pools as unknown as Repository<StoragePoolEntity>,
      {} as Repository<UserEntity>,
      {} as Repository<StorageReservationEntity>,
      { find: async () => [] } as unknown as Repository<WorkspaceEntity>,
    ),
    pools,
  };
}

describe('StoragePoolsService access scope', () => {
  it('limits regular users to their own pools', async () => {
    const { service, pools } = createService();

    await service.list('user-1', 'personal', ['user']);

    expect(pools.findCalls[0]).toMatchObject({ where: { ownerUserId: 'user-1', poolType: 'personal' } });
  });

  it.each(['super_admin', 'admin'])('allows %s to list all owners', async (role) => {
    const { service, pools } = createService();

    await service.list('admin-1', undefined, [role]);

    expect(pools.findCalls[0]).toMatchObject({ where: {} });
  });

  it('scopes detail lookup by owner for regular users', async () => {
    const { service, pools } = createService();

    await expect(service.findById('pool-1', 'user-1', ['user'])).rejects.toMatchObject({
      response: { errorCode: 'STORAGE_POOL_NOT_FOUND' },
    });
    expect(pools.findOneCalls[0]).toMatchObject({ where: { id: 'pool-1', ownerUserId: 'user-1' } });
  });

  it('does not lower the personal account quota below owned workspace allocations', async () => {
    const pools = new PoolRepository();
    pools.pool = { id: 'pool-1', ownerUserId: 'user-1', poolType: 'personal', quotaBytes: '1000', usedBytes: '100' } as StoragePoolEntity;
    const service = new StoragePoolsService(
      pools as unknown as Repository<StoragePoolEntity>,
      {} as Repository<UserEntity>,
      {} as Repository<StorageReservationEntity>,
      { find: async () => [{ createdBy: 'user-1', quotaLimitBytes: '800' }] } as unknown as Repository<WorkspaceEntity>,
    );

    await expect(service.setPersonalQuota('user-1', 799)).rejects.toMatchObject({
      response: { errorCode: 'ACCOUNT_QUOTA_BELOW_WORKSPACE_ALLOCATION' },
    });
  });
});
