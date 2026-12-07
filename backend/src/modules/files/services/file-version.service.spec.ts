import { describe, expect, it } from '@jest/globals';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { AntivirusScanStatus } from '@entities/enums';
import { FileEntity } from '@entities/file.entity';
import { FileVersionEntity } from '@entities/file-version.entity';
import { WorkspaceEntity } from '@entities/workspace.entity';
import type { AuditSink, EventPublisherPort, ObjectStoragePort, PlatformEvent } from '@platform/ports';
import { FileQueryService } from './file-query.service';
import { FileReservationService } from './file-reservation.service';
import { FileSecurityService } from './file-security.service';
import { FileVersionService } from './file-version.service';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import { FileVersionQueryService } from '../file-version-query.service';

const workspaceId = '3ad0f57e-b8a2-4d62-8914-eac4750639b4';
const fileId = '5cde72c3-05c5-4ed2-9098-b582b4519760';
const sourceVersionId = '4c7fd3f0-97e4-418c-a610-4af69f26041d';
const actorId = '41f89baa-55b5-4ce2-a6dd-cfd3e92cf710';

function setup(shouldRejectPublish = false): {
  service: FileVersionService;
  deletedObjects: string[];
  cleanedObjects: string[];
  published: Array<{ event: PlatformEvent; manager: EntityManager }>;
  transactionManager: EntityManager;
  auditActions: string[];
} {
  const file = {
    id: fileId,
    workspaceId,
    folderId: '6683bcb0-82cf-462b-871e-c83b9b70a4c2',
    name: 'drawing.pdf',
    mimeType: 'application/pdf',
    sizeBytes: '20',
    antivirusScanStatus: AntivirusScanStatus.CLEAN,
  } as FileEntity;
  const sourceVersion = {
    id: sourceVersionId,
    fileId,
    versionNumber: 2,
    storageKey: `${workspaceId}/source.pdf`,
    sizeBytes: '20',
    mimeType: 'application/pdf',
    metadataSnapshot: { revision: 'B' },
  } as unknown as FileVersionEntity;
  const latestVersion = { ...sourceVersion, id: '88bb7c7d-79af-4da5-a8aa-90984100c1fd' };
  const savedVersion = {
    ...sourceVersion,
    id: '6dbd69df-8a31-41d3-a1c5-26f558192434',
    versionNumber: 3,
  } as FileVersionEntity;
  const workspace = {
    id: workspaceId,
    createdBy: actorId,
    storageUsedBytes: '100',
  } as WorkspaceEntity;
  const updates: unknown[] = [];
  const versionRepository = {
    async findOne(options: { order?: unknown }) {
      return options.order ? latestVersion : sourceVersion;
    },
    async update(...args: unknown[]) {
      updates.push(args);
    },
    create(value: Partial<FileVersionEntity>) {
      return { ...savedVersion, ...value } as FileVersionEntity;
    },
    async save(value: FileVersionEntity) {
      return { ...value, id: savedVersion.id };
    },
  } as unknown as Repository<FileVersionEntity>;
  const fileRepository = {
    async findOne() {
      return file;
    },
    async save(value: FileEntity) {
      return value;
    },
  } as unknown as Repository<FileEntity>;
  const workspaceRepository = {
    async save(value: WorkspaceEntity) {
      return value;
    },
    createQueryBuilder() {
      return {
        update() { return this; },
        set() { return this; },
        where() { return this; },
        async execute() { return {}; },
      };
    },
  } as unknown as Repository<WorkspaceEntity>;
  const manager = {
    getRepository(target: unknown) {
      if (target === FileVersionEntity) return versionRepository;
      if (target === FileEntity) return fileRepository;
      if (target === WorkspaceEntity) return workspaceRepository;
      throw new Error('Unexpected repository');
    },
  } as unknown as EntityManager;
  const dataSource = {
    async transaction<T>(callback: (transactionManager: EntityManager) => Promise<T>): Promise<T> {
      return callback(manager);
    },
  } as unknown as DataSource;
  const deletedObjects: string[] = [];
  const cleanedObjects: string[] = [];
  const published: Array<{ event: PlatformEvent; manager: EntityManager }> = [];
  const auditActions: string[] = [];
  const eventPublisher: EventPublisherPort = {
    async publish(event, transaction) {
      if (shouldRejectPublish) throw new Error('outbox unavailable');
      published.push({ event, manager: transaction as EntityManager });
    },
  };
  const storage = {
    async scheduleObjectCleanup(_area: string, objectKey: string) {
      cleanedObjects.push(objectKey);
    },
    async copyObject() {},
    async deleteObject(objectKey: string) {
      deletedObjects.push(objectKey);
    },
  } as unknown as ObjectStoragePort;
  const audit: AuditSink = {
    async log(entry) {
      auditActions.push(entry.action);
    },
  };
  const service = new FileVersionService(
    {} as FileVersionQueryService,
    {
      async resolveFileWithVersion() {
        return file;
      },
      async getWorkspace() {
        return workspace;
      },
    } as unknown as FileQueryService,
    {
      async assertFileCleanForAction() {},
      async assertFileWritable() {},
      assertVersionPromoted() {},
      normalizeExtension() {
        return 'pdf';
      },
    } as unknown as FileSecurityService,
    versionRepository,
    {
      async enforcePersonalPoolQuota() {},
      async increasePersonalUsage() {},
    } as unknown as StoragePoolsService,
    {
      async enforceWorkspaceQuotaLimit() {},
      async enforceUserAndTeamQuota() {},
      async reserveUploadQuota() {},
      async attachReservationToFile() {},
      async releaseUploadReservation() {},
    } as unknown as FileReservationService,
    storage,
    audit,
    dataSource,
    eventPublisher,
  );

  expect(updates).toEqual([]);
  return { service, deletedObjects, cleanedObjects, published, transactionManager: manager, auditActions };
}

describe('FileVersionService.rollbackVersion', () => {
  it('persists a clean rollback version and its outbox event in one transaction', async () => {
    const { service, published, transactionManager, deletedObjects, auditActions } = setup();

    const saved = await service.rollbackVersion({ id: actorId }, workspaceId, fileId, sourceVersionId);

    expect(saved.id).toBe('6dbd69df-8a31-41d3-a1c5-26f558192434');
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      event: {
        key: 'file.version.created',
        workspaceId,
        actorId,
        resource: { resourceType: 'FILE_VERSION', resourceId: saved.id },
        payload: expect.objectContaining({
          fileId,
          fileVersionId: saved.id,
          versionNumber: 3,
          antivirusScanStatus: 'CLEAN',
        }),
      },
    });
    expect(published[0].manager).toBe(transactionManager);
    expect(auditActions).toEqual(['file.version.rollback']);
    expect(deletedObjects).toEqual([]);
  });

  it('removes rollback copy when outbox persistence rejects the transaction', async () => {
    const { service, published, cleanedObjects, auditActions } = setup(true);

    await expect(
      service.rollbackVersion({ id: actorId }, workspaceId, fileId, sourceVersionId),
    ).rejects.toThrow('outbox unavailable');

    expect(published).toEqual([]);
    expect(cleanedObjects.length).toBeGreaterThanOrEqual(1);
    expect(cleanedObjects[0]).toMatch(new RegExp(`^${workspaceId}/`));
    expect(auditActions).toEqual([]);
  });
});
