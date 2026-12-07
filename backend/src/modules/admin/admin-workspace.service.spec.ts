import { describe, expect, it } from '@jest/globals';
import type { Repository } from 'typeorm';
import { FileEntity, UserEntity, WorkspaceEntity, WorkspaceMemberEntity } from '@entities/index';
import type { AuditService } from '@modules/audit/audit.service';
import { AdminWorkspaceService } from './admin-workspace.service';

function createService() {
  const calls: string[] = [];
  const rows = [{ id: 'workspace-1', name: 'Project', createdAt: new Date(), createdBy: 'owner-1' }] as WorkspaceEntity[];
  const query = {
    leftJoin: () => query,
    andWhere: () => query,
    orderBy: (field: string) => { calls.push(field); return query; },
    skip: () => query,
    take: () => query,
    getManyAndCount: async () => [rows, 1] as [WorkspaceEntity[], number],
  };
  const members = [{
    id: 'member-1',
    workspaceId: 'workspace-1',
    userId: 'owner-1',
    role: 'owner',
    user: { id: 'owner-1', name: 'Owner', email: 'owner@example.com' },
  }];
  const service = new AdminWorkspaceService(
    { createQueryBuilder: () => query, findOne: async () => rows[0] } as unknown as Repository<WorkspaceEntity>,
    { count: async () => 1, find: async () => members } as unknown as Repository<WorkspaceMemberEntity>,
    { findOne: async () => ({ id: 'owner-1', name: 'Owner', email: 'owner@example.com' }) } as unknown as Repository<UserEntity>,
    { count: async () => 0 } as unknown as Repository<FileEntity>,
    { log: async () => undefined } as unknown as AuditService,
  );
  return { service, calls };
}

describe('AdminWorkspaceService', () => {
  it('orders workspace queries using the entity property mapped to created_at', async () => {
    const { service, calls } = createService();

    await expect(service.listWorkspaces({ id: 'admin-1' }, { limit: 200 })).resolves.toMatchObject({
      items: [{ id: 'workspace-1', createdBy: 'owner-1' }],
      total: 1,
    });
    expect(calls).toEqual(['workspace.createdAt']);
  });

  it('returns member user details in the nested shape consumed by workspace detail UI', async () => {
    const { service } = createService();

    await expect(service.getWorkspaceDetail('workspace-1')).resolves.toMatchObject({
      members: [{ id: 'member-1', user: { id: 'owner-1', name: 'Owner', email: 'owner@example.com' } }],
    });
  });
});
