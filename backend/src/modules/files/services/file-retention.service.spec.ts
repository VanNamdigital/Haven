import { describe, expect, it } from '@jest/globals';
import type { DataSource, Repository } from 'typeorm';
import { FileEntity, FileMetadataEntity, FileVersionEntity, TrashObjectCleanupEntity, WorkspaceEntity } from '@entities/index';
import { DEFAULT_WORKSPACE_RETENTION_POLICY } from '@entities/workspace.entity';
import type { FileQueryService } from './file-query.service';
import type { FileReservationService } from './file-reservation.service';
import { FileRetentionService } from './file-retention.service';

function makeService(input: {
  files?: FileEntity[];
  versions?: FileVersionEntity[];
  retentionPolicy?: Record<string, unknown>;
  fileDeleteError?: unknown;
}) {
  const files = input.files ?? [];
  const versions = input.versions ?? [];
  const cleanupRows: Array<Record<string, unknown>> = [];
  const fileRepository = {
    find: async () => files,
    findOne: async ({ where }: { where: Record<string, unknown> }) => files.find((file) => file.id === where.id) ?? null,
    update: async () => ({ affected: 1 }),
  };
  const versionRepository = {
    find: async ({ where }: { where: Record<string, unknown> }) => versions.filter((version) => where.fileId === version.fileId || (where.fileId as { _value?: string[] })?._value?.includes(version.fileId)),
    createQueryBuilder: () => ({
      select: () => ({ where: () => ({ getRawOne: async () => ({ bytes: '0' }) }) }),
    }),
  };
  const cleanupRepository = {
    find: async ({ where }: { where: Record<string, unknown> }) => cleanupRows.filter((row) =>
      Object.entries(where).every(([key, value]) => row[key] === value || (value && typeof value === 'object' && 'value' in value && row[key] === (value as { value: unknown }).value)),
    ),
  };
  const workspace = { id: 'workspace-1', createdBy: 'owner-1', retentionPolicy: input.retentionPolicy ?? {} } as WorkspaceEntity;
  const manager = {
    getRepository: (entity: unknown) => {
      if (entity === FileEntity) return {
        findOne: fileRepository.findOne,
        update: fileRepository.update,
        delete: async () => {
          if (input.fileDeleteError) throw input.fileDeleteError;
          return { affected: 1 };
        },
      };
      if (entity === FileVersionEntity) return { find: async () => versions, delete: async () => ({ affected: versions.length }) };
      if (entity === FileMetadataEntity) return { delete: async () => ({ affected: 1 }) };
      if (entity === TrashObjectCleanupEntity) return { insert: async (rows: Record<string, unknown> | Record<string, unknown>[]) => { cleanupRows.push(...(Array.isArray(rows) ? rows : [rows])); } };
      if (entity === WorkspaceEntity) return { createQueryBuilder: () => ({ update: () => ({ set: () => ({ where: () => ({ execute: async () => undefined }) }) }) }) };
      throw new Error('Unexpected repository');
    },
  };
  const service = new FileRetentionService(
    { getWorkspace: async () => workspace, resolveFileWithVersion: async () => files[0] } as unknown as FileQueryService,
    fileRepository as unknown as Repository<FileEntity>,
    { log: async () => undefined } as never,
    versionRepository as unknown as Repository<FileVersionEntity>,
    { deleteObject: async () => undefined } as never,
    { find: async () => [workspace] } as unknown as Repository<WorkspaceEntity>,
    { decreaseStorageUsageForPoolOwner: async () => undefined } as unknown as FileReservationService,
    { transaction: async (work: (manager: unknown) => Promise<unknown>) => work(manager) } as unknown as DataSource,
    cleanupRepository as unknown as Repository<TrashObjectCleanupEntity>,
  );
  return { service, cleanupRows };
}

function trashedFile(overrides: Partial<FileEntity> = {}): FileEntity {
  return {
    id: 'file-1', workspaceId: 'workspace-1', isDeleted: true,
    deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
    legalHoldUntil: null, purgeRequestedAt: null,
    ...overrides,
  } as FileEntity;
}

describe('FileRetentionService safe trash purge', () => {
  it('defaults retention to 30 days and never uses legacy hold-bypass policy data', () => {
    expect(DEFAULT_WORKSPACE_RETENTION_POLICY.trashRetentionDays).toBe(30);
    const { service } = makeService({ retentionPolicy: { trashRetentionDays: 30, preventPermanentDeleteOnHold: false } });
    expect(service.getRetentionPolicy({ retentionPolicy: { trashRetentionDays: 30, preventPermanentDeleteOnHold: false } } as unknown as WorkspaceEntity))
      .toEqual({ trashRetentionDays: 30, legalHoldEnabled: false });
  });

  it('treats active holds as non-purgeable in early mode even when legacy policy disables protection', async () => {
    const held = trashedFile({ legalHoldUntil: new Date(Date.now() + 86400000) });
    const free = trashedFile({ id: 'file-2', deletedAt: new Date() });
    const { service } = makeService({
      files: [held, free],
      retentionPolicy: { preventPermanentDeleteOnHold: false },
    });
    const preview = await service.previewTrashPurge('workspace-1', true);
    expect(preview).toMatchObject({ eligibleFileCount: 1, heldFileCount: 1, eligibleBytes: '0' });
  });

  it('keeps recently trashed files within retention but includes them for admin early purge preview', async () => {
    const recent = trashedFile({ deletedAt: new Date() });
    const { service } = makeService({ files: [recent] });

    await expect(service.previewTrashPurge('workspace-1')).resolves.toMatchObject({
      eligibleFileCount: 0,
      retainedFileCount: 1,
    });
    await expect(service.previewTrashPurge('workspace-1', true)).resolves.toMatchObject({
      eligibleFileCount: 1,
      retainedFileCount: 0,
    });
  });
});
