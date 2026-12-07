import { describe, expect, it } from '@jest/globals';
import type { DataSource, Repository } from 'typeorm';
import { AuditLogEntity, FileEntity, FolderEntity, WorkspaceEntity, WorkspaceMemberEntity } from '@entities/index';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import type { CreateWorkspaceDto } from '../dto-create-workspace';
import type { WorkspacePolicyService } from './workspace-policy.service';
import type { WorkspaceQueryService } from './workspace-query.service';
import { WorkspaceCrudService } from './workspace-crud.service';

function createService(input: {
  accountQuota: string;
  ownedQuota: Array<string | null>;
  workspace?: WorkspaceEntity;
  fileCount?: number;
  auditLog?: (event: Record<string, unknown>, manager?: unknown) => Promise<void>;
  deleteWorkspace?: () => Promise<void>;
  transaction?: (work: (manager: unknown) => Promise<unknown>) => Promise<unknown>;
}) {
  const workspaceRepository = {
    findOne: async () => input.workspace ?? null,
    find: async () => input.ownedQuota.map((quotaLimitBytes, index) => ({ id: `owned-${index}`, quotaLimitBytes })),
    create: (value: Record<string, unknown>) => value,
    save: async (value: Record<string, unknown>) => ({ ...value, id: 'new-workspace' }),
  };
  const poolService = {
    getOrCreatePersonalPool: async () => ({ quotaBytes: input.accountQuota }),
  };
  const service = new WorkspaceCrudService(
    workspaceRepository as unknown as Repository<WorkspaceEntity>,
    { create: (value: unknown) => value, save: async (value: unknown) => value } as unknown as Repository<WorkspaceMemberEntity>,
    { create: (value: unknown) => value, save: async (value: unknown) => value } as unknown as Repository<FolderEntity>,
    { count: async () => input.fileCount ?? 0 } as unknown as Repository<FileEntity>,
    {} as Repository<AuditLogEntity>,
    { log: input.auditLog ?? (async () => undefined) } as never,
    poolService as unknown as StoragePoolsService,
    { normalizeTags: () => [] } as unknown as WorkspacePolicyService,
    { getById: async () => input.workspace } as unknown as WorkspaceQueryService,
    { transaction: input.transaction ?? (async (work: (manager: unknown) => Promise<unknown>) => work({
      getRepository: () => ({ delete: input.deleteWorkspace ?? (async () => undefined) }),
    })) } as unknown as DataSource,
  );
  return service;
}

const workspaceBody = { name: 'New project', type: 'project' } as CreateWorkspaceDto;

describe('WorkspaceCrudService workspace deletion', () => {
  const workspace = { id: 'workspace-1', name: 'Design project' } as WorkspaceEntity;

  it('rejects deletion while files remain and does not write an audit event', async () => {
    let auditWritten = false;
    const log = async () => { auditWritten = true; };
    const service = createService({ accountQuota: '0', ownedQuota: [], workspace, fileCount: 1, auditLog: log });

    await expect(service.deleteWorkspace({ id: 'owner-1' }, workspace.id)).rejects.toMatchObject({
      response: { errorCode: 'WORKSPACE_NOT_EMPTY' },
    });
    expect(auditWritten).toBe(false);
  });

  it('writes the workspace-scoped deletion event in the same transaction before deleting', async () => {
    const calls: string[] = [];
    const manager = {
      transactional: true,
      getRepository: () => ({ delete: async () => { calls.push('delete'); } }),
    };
    const log = async (event: Record<string, unknown>, auditManager?: unknown) => {
      calls.push('audit');
      expect(event).toMatchObject({
        workspaceId: workspace.id,
        action: 'workspace.delete',
        resourceId: workspace.id,
        details: { workspaceId: workspace.id, workspaceName: workspace.name },
      });
      expect(auditManager).toBe(manager);
    };
    const service = createService({
      accountQuota: '0',
      ownedQuota: [],
      workspace,
      auditLog: log,
      transaction: async (work) => work(manager),
      deleteWorkspace: async () => { calls.push('delete'); },
    });

    await service.deleteWorkspace({ id: 'owner-1' }, workspace.id);

    expect(calls).toEqual(['audit', 'delete']);
  });
});

describe('WorkspaceCrudService quota allocation', () => {
  it('defaults new workspaces to the smaller of five GB and remaining account quota', async () => {
    const service = createService({ accountQuota: '7516192768', ownedQuota: ['5368709120'] });

    const workspace = await service.create({ id: 'owner-1', roles: ['user'] }, workspaceBody);

    expect(workspace.quotaLimitBytes).toBe('2147483648');
  });

  it('rejects a requested quota above the remaining account quota', async () => {
    const service = createService({ accountQuota: '5368709120', ownedQuota: ['3221225472'] });

    await expect(service.create(
      { id: 'owner-1', roles: ['user'] },
      { ...workspaceBody, quotaLimitBytes: 3221225473 } as CreateWorkspaceDto,
    )).rejects.toMatchObject({
      response: {
        errorCode: 'INSUFFICIENT_ACCOUNT_QUOTA',
        details: { requestedQuotaBytes: '3221225473', remainingQuotaBytes: '2147483648' },
      },
    });
  });
});
