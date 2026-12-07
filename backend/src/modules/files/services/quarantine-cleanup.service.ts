import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource, In, LessThanOrEqual } from 'typeorm';
import { ScanStorageTransferEntity } from '@entities/scan-storage-transfer.entity';
import { AntivirusScanStatus, FileEntity, FileMetadataEntity, FileVersionEntity, QuarantineCleanupEntity, VersionRetentionCleanupEntity, WorkspaceEntity } from '@entities/index';
import type { QuarantineCleanupObject } from '@entities/quarantine-cleanup.entity';
import { AUDIT_SINK, AuditSink, OBJECT_STORAGE_PORT, ObjectStoragePort } from '@platform/ports';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import { chargedVersionBytes } from '../version-storage-accounting';

@Injectable()
export class QuarantineCleanupService {
  constructor(
    private readonly db: DataSource,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
    @Inject(AUDIT_SINK) private readonly audit: AuditSink,
    private readonly pools: StoragePoolsService,
  ) {}

  async request(actorId: string, fileId: string): Promise<{ fileId: string; deleted: boolean; pending: boolean; message: string }> {
    const taskId = await this.db.transaction(async (manager) => {
      const files = manager.getRepository(FileEntity);
      const file = await files.findOne({ where: { id: fileId }, lock: { mode: 'pessimistic_write' } });
      if (!file) throw new NotFoundException({ errorCode: 'FILE_NOT_FOUND', message: 'File not found.' });
      if (file.antivirusScanStatus !== AntivirusScanStatus.INFECTED) throw new ForbiddenException({ errorCode: 'FILE_NOT_INFECTED', message: 'Only infected files can be deleted from quarantine.' });
      if (!file.quarantineStorageKey) throw new BadRequestException({ errorCode: 'QUARANTINE_TARGET_UNVERIFIED', message: 'The quarantine storage target requires reconciliation before deletion.' });
      if (file.legalHoldUntil && file.legalHoldUntil.getTime() > Date.now()) throw new BadRequestException({ errorCode: 'LEGAL_HOLD_ACTIVE', message: 'An active Legal Hold prevents permanent deletion.' });
      if (await manager.getRepository(ScanStorageTransferEntity).existsBy({ fileId, status: In(['PREPARED', 'COMMITTED']) })) throw new BadRequestException({ errorCode: 'SCAN_TRANSFER_PENDING', message: 'Antivirus storage transfer must finish before quarantine purge.' });
      const queue = manager.getRepository(QuarantineCleanupEntity);
      const existing = await queue.findOneBy({ fileId });
      if (existing) return existing.id;
      if (file.purgeRequestedAt || await manager.getRepository(VersionRetentionCleanupEntity).existsBy({ fileId })) throw new BadRequestException({ errorCode: 'FILE_PURGE_PENDING', message: 'Another cleanup is already pending.' });
      const versions = await manager.getRepository(FileVersionEntity).find({ where: { fileId } });
      // Deferred final scan already released quota for the infected current
      // version. Old records without that evidence must not be guessed here.
      const current = versions.filter(v => v.id === file.currentVersionId || v.isCurrent);
      if (current.some(v => !v.storageKey.startsWith('staging/') && !v.quotaReleasedAt)) throw new BadRequestException({ errorCode: 'QUARANTINE_ACCOUNTING_UNVERIFIED', message: 'Storage accounting for this historical infected version requires reconciliation before deletion.' });
      if (versions.some(v => v.retentionRequestedAt)) throw new BadRequestException({ errorCode: 'VERSION_PURGE_PENDING', message: 'Version retention cleanup is pending.' });
      const workspace = await manager.getRepository(WorkspaceEntity).findOneByOrFail({ id: file.workspaceId });
      const objects: QuarantineCleanupObject[] = versions.map(v => ({ area: v.storageKey.startsWith('staging/') ? 'temp' : 'original', key: v.storageKey }));
      if (file.quarantineStorageKey) objects.push({ area: 'quarantine', key: file.quarantineStorageKey });
      const unique = [...new Map(objects.map(o => [`${o.area}:${o.key}`, o])).values()];
      const releaseBytes = chargedVersionBytes(versions).toString();
      // FK preflight occurs before any external deletion. Deferred constraints
      // are checked too; a later concurrent reference is checked again on retry.
      await manager.query('SAVEPOINT quarantine_reference_check');
      await manager.getRepository(FileVersionEntity).delete({ fileId });
      await manager.getRepository(FileMetadataEntity).delete({ fileId });
      await files.delete(fileId);
      await manager.query('SET CONSTRAINTS ALL IMMEDIATE');
      await manager.query('ROLLBACK TO SAVEPOINT quarantine_reference_check');
      await manager.query('RELEASE SAVEPOINT quarantine_reference_check');
      const intent = await queue.save(queue.create({ fileId, workspaceId: file.workspaceId, poolOwnerUserId: workspace.createdBy, requestedBy: actorId, objects: unique, releaseBytes }));
      await files.update(fileId, { purgeRequestedAt: new Date() });
      await this.audit.log({ workspaceId: file.workspaceId, userId: actorId, action: 'admin.antivirus.quarantine.delete.request', resourceType: 'file', resourceId: fileId, details: { cleanupId: intent.id, objectCount: unique.length, releaseBytes } }, manager);
      return intent.id;
    }).catch((error: unknown) => {
      const failure = error as { code?: string; driverError?: { code?: string } } | null;
      if (failure?.code === '23503' || failure?.driverError?.code === '23503') throw new BadRequestException({ errorCode: 'QUARANTINE_REFERENCE_BLOCKED', message: 'Business records still reference this file or version; no object was deleted.' });
      throw error;
    });
    await this.process(1, taskId);
    const pending = await this.db.getRepository(QuarantineCleanupEntity).existsBy({ id: taskId });
    return { fileId, deleted: !pending, pending, message: pending ? 'Permanent deletion is queued; cleanup will retry.' : 'Quarantined file permanently deleted.' };
  }

  @Cron('*/2 * * * *')
  async process(limit = 100, taskId?: string): Promise<number> {
    const queue = this.db.getRepository(QuarantineCleanupEntity);
    const tasks = await queue.find({ where: { ...(taskId ? { id: taskId } : {}), nextAttemptAt: LessThanOrEqual(new Date()) }, order: { createdAt: 'ASC' }, take: limit });
    let completed = 0;
    for (const task of tasks) {
      try {
        const done = await this.db.transaction(async (manager) => {
          const files = manager.getRepository(FileEntity);
          const file = await files.findOne({ where: { id: task.fileId }, lock: { mode: 'pessimistic_write' } });
          const intents = manager.getRepository(QuarantineCleanupEntity);
          const intent = await intents.findOne({ where: { id: task.id }, lock: { mode: 'pessimistic_write' } });
          if (!intent) return false;
          if (!file || !file.purgeRequestedAt || file.workspaceId !== intent.workspaceId || file.antivirusScanStatus !== AntivirusScanStatus.INFECTED) throw new Error('Cleanup target changed; reconciliation is required.');
          if (file.legalHoldUntil && file.legalHoldUntil.getTime() > Date.now()) throw new Error('LEGAL_HOLD_ACTIVE: quarantine purge is paused.');
          const versions = await manager.getRepository(FileVersionEntity).find({ where: { fileId: file.id } });
          const expected = versions.map(v => `${v.storageKey.startsWith('staging/') ? 'temp' : 'original'}:${v.storageKey}`);
          if (file.quarantineStorageKey) expected.push(`quarantine:${file.quarantineStorageKey}`);
          const actual = intent.objects.map(o => `${o.area}:${o.key}`);
          const bytes = chargedVersionBytes(versions);
          if (new Set(expected).size !== actual.length || expected.some(key => !actual.includes(key)) || bytes.toString() !== intent.releaseBytes) throw new Error('Cleanup targets/accounting changed; reconciliation is required.');
          await manager.getRepository(FileVersionEntity).delete({ fileId: file.id });
          await manager.getRepository(FileMetadataEntity).delete({ fileId: file.id });
          const removed = await files.delete(file.id);
          if (removed.affected !== 1) throw new Error('Quarantine file changed before deletion.');
          await manager.query('SET CONSTRAINTS ALL IMMEDIATE');
          for (const object of intent.objects) {
            if (object.area === 'quarantine') await this.storage.deleteQuarantineObject(object.key);
            else if (object.area === 'temp') await this.storage.deleteTempObject(object.key);
            else if (object.area === 'original') await this.storage.deleteObject(object.key);
            else throw new Error('Unknown storage area; reconciliation is required.');
          }
          await manager.getRepository(WorkspaceEntity).createQueryBuilder().update(WorkspaceEntity)
            .set({ storageUsedBytes: () => 'GREATEST(0, storage_used_bytes - :bytes)' })
            .where('id = :id', { id: intent.workspaceId, bytes: intent.releaseBytes }).execute();
          await this.pools.decreasePersonalUsage(intent.poolOwnerUserId, BigInt(intent.releaseBytes), manager);
          await this.audit.log({ workspaceId: intent.workspaceId, userId: intent.requestedBy, action: 'admin.antivirus.quarantine.delete', resourceType: 'file', resourceId: file.id, details: { cleanupId: intent.id, objectCount: intent.objects.length, releasedBytes: intent.releaseBytes } }, manager);
          await intents.delete(intent.id);
          return true;
        });
        if (done) completed++;
      } catch (error) {
        await queue.createQueryBuilder().update(QuarantineCleanupEntity).set({ attempts: () => 'attempts + 1', lastError: error instanceof Error ? error.message.slice(0, 2000) : 'Quarantine cleanup failed.', nextAttemptAt: () => "now() + LEAST(3600, POWER(2, LEAST(attempts + 1, 10))) * interval '1 second'" }).where('id = :id', { id: task.id }).execute();
      }
    }
    return completed;
  }
}
