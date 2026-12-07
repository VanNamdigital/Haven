import { describe, expect, it } from '@jest/globals';
import type { Repository } from 'typeorm';
import { FileEntity } from '@entities/file.entity';
import { UserEntity } from '@entities/user.entity';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import { WorkspacePresetBindingEntity } from '@entities/workspace-preset-binding.entity';
import { WorkspaceEntity } from '@entities/workspace.entity';
import { WorkspaceQueryService } from './workspace-query.service';
import { emptyPresetSchema } from '@modules/platform/presets/preset-types';

function createService(bindings: WorkspacePresetBindingEntity[]) {
  const queryBuilder = {
    innerJoin: () => queryBuilder,
    leftJoin: () => queryBuilder,
    andWhere: () => queryBuilder,
    skip: () => queryBuilder,
    take: () => queryBuilder,
    getMany: async () => [{ id: 'ws-1', name: 'Project', createdBy: 'user-1' }],
  };
  const bindingRepository = {
    find: async () => bindings,
  };
  const service = new WorkspaceQueryService(
    { createQueryBuilder: () => queryBuilder } as unknown as Repository<WorkspaceEntity>,
    bindingRepository as unknown as Repository<WorkspacePresetBindingEntity>,
    {} as Repository<WorkspaceMemberEntity>,
    {} as Repository<UserEntity>,
    {} as Repository<FileEntity>,
    {} as never,
    {} as never,
  );
  service.serializeWorkspaceForUser = async () => ({ id: 'ws-1', name: 'Project', quota_status: 'normal', last_activity_at: '2026-01-01' });
  return service;
}

describe('WorkspaceQueryService preset summary', () => {
  it('returns active preset display data and enabled resolved modules', async () => {
    const schema = {
      ...emptyPresetSchema(),
      uiModules: [
        { key: 'documents', enabled: true, label: 'Project documents' },
        { key: 'drawings', enabled: false, label: 'Drawings' },
      ],
    };
    const binding = {
      workspaceId: 'ws-1',
      isActive: true,
      preset: { key: 'cde-standard', name: 'CDE Standard' },
      schemaSnapshot: schema,
      overrides: {},
    } as WorkspacePresetBindingEntity;
    const service = createService([binding]);

    await expect(service.listForUser('user-1')).resolves.toMatchObject([
      {
        id: 'ws-1',
        preset: {
          key: 'cde-standard',
          name: 'CDE Standard',
          uiModules: [{ key: 'documents', label: 'Project documents' }],
        },
      },
    ]);
  });

  it('returns null preset metadata for an unbound workspace', async () => {
    const service = createService([]);

    await expect(service.listForUser('user-1')).resolves.toMatchObject([
      { id: 'ws-1', preset: null },
    ]);
  });
});
