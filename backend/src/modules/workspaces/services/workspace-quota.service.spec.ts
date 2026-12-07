import { describe, expect, it } from '@jest/globals';
import type { Repository } from 'typeorm';
import { FileEntity, FileVersionEntity, WorkspaceEntity } from '@entities/index';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import type { WorkspaceQueryService } from './workspace-query.service';
import { WorkspaceQuotaService } from './workspace-quota.service';

function createService(options: {
  workspace: Partial<WorkspaceEntity>;
  poolQuota?: string;
  ownedWorkspaces?: Array<Partial<WorkspaceEntity>>;
}) {
  const workspace = { id: 'ws-1', createdBy: 'owner-1', storageUsedBytes: '100', quotaLimitBytes: '500', ...options.workspace } as WorkspaceEntity;
  const workspaces = options.ownedWorkspaces ?? [workspace];
  const workspaceRepository = {
    find: async () => workspaces,
    save: async (value: WorkspaceEntity) => value,
  };
  const queryService = { getById: async () => workspace, serializeWorkspaceForUser: async (_id: string, value: WorkspaceEntity) => value };
  const pools = { getOrCreatePersonalPool: async () => ({ quotaBytes: options.poolQuota ?? '1000' }) };
  const service = new WorkspaceQuotaService(
    workspaceRepository as unknown as Repository<WorkspaceEntity>,
    {} as Repository<FileEntity>,
    {} as Repository<FileVersionEntity>,
    { log: async () => undefined } as never,
    pools as unknown as StoragePoolsService,
    queryService as unknown as WorkspaceQueryService,
  );
  return { service, workspace };
}

describe('WorkspaceQuotaService update authorization and ceilings', () => {
  it('rejects a non-owner even when they have another workspace role', async () => {
    const { service } = createService({ workspace: { createdBy: 'owner-1' } });

    await expect(service.updateQuotaLimit({ id: 'manager-1', roles: ['user'] }, 'ws-1', 600)).rejects.toMatchObject({
      response: { errorCode: 'WORKSPACE_QUOTA_FORBIDDEN' },
    });
  });

  it('allows the super admin to update a workspace owned by another user', async () => {
    const { service } = createService({ workspace: { createdBy: 'owner-1' } });

    await expect(service.updateQuotaLimit({ id: 'admin-1', roles: ['super_admin'] }, 'ws-1', 600)).resolves.toMatchObject({ quotaLimitBytes: '600' });
  });

  it('rejects a quota below actual workspace usage', async () => {
    const { service } = createService({ workspace: { storageUsedBytes: '700' } });

    await expect(service.updateQuotaLimit({ id: 'owner-1' }, 'ws-1', 699)).rejects.toMatchObject({
      response: { errorCode: 'WORKSPACE_QUOTA_LIMIT_TOO_LOW' },
    });
  });

  it('rejects an allocation above the remaining account quota', async () => {
    const workspace = { id: 'ws-1', createdBy: 'owner-1', storageUsedBytes: '100', quotaLimitBytes: '500' } as WorkspaceEntity;
    const { service } = createService({
      workspace,
      poolQuota: '1000',
      ownedWorkspaces: [workspace, { id: 'ws-2', createdBy: 'owner-1', quotaLimitBytes: '600' } as WorkspaceEntity],
    });

    await expect(service.updateQuotaLimit({ id: 'owner-1' }, 'ws-1', 401)).rejects.toMatchObject({
      response: { errorCode: 'INSUFFICIENT_ACCOUNT_QUOTA', details: { maxAvailableBytes: '400' } },
    });
  });

  it('caps a null limit at the remaining account quota instead of making it unlimited', async () => {
    const workspace = { id: 'ws-1', createdBy: 'owner-1', storageUsedBytes: '100', quotaLimitBytes: '300' } as WorkspaceEntity;
    const { service } = createService({
      workspace,
      poolQuota: '1000',
      ownedWorkspaces: [workspace, { id: 'ws-2', createdBy: 'owner-1', quotaLimitBytes: '600' } as WorkspaceEntity],
    });

    await expect(service.updateQuotaLimit({ id: 'owner-1' }, 'ws-1', null)).resolves.toMatchObject({ quotaLimitBytes: '400' });
  });
});
