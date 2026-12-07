import { Injectable } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { FileEntity, FileVersionEntity, JobEntity, JobStatus, ScanStorageTransferEntity } from '@entities/index';
import { StorageService } from '@modules/storage/storage.service';

@Injectable()
export class ScanStorageTransferService {
  constructor(private readonly db: DataSource, private readonly storage: StorageService, private readonly config: ConfigService) {}
  async copy(input: { id: string; fileId: string; versionId: string; workspaceId: string; sourceArea: 'temp' | 'original'; targetArea: 'original' | 'quarantine'; sourceKey: string; targetKey: string; sizeBytes: string }): Promise<string> {
    const intent = await this.db.transaction(async manager => {
      const file = await manager.getRepository(FileEntity).findOne({ where: { id: input.fileId, workspaceId: input.workspaceId }, lock: { mode: 'pessimistic_write' } });
      if (!file || file.purgeRequestedAt) throw new Error('Transfer target is missing or pending purge.');
      const repo = manager.getRepository(ScanStorageTransferEntity);
      const existing = await repo.findOneBy({ id: input.id });
      if (existing) {
        if (existing.sourceKey !== input.sourceKey || existing.sourceArea !== input.sourceArea || existing.targetArea !== input.targetArea || existing.versionId !== input.versionId || existing.fileId !== input.fileId) throw new Error('Scan transfer identity changed; reconcile before retrying.');
        return existing;
      }
      const version = await manager.getRepository(FileVersionEntity).findOne({ where: { id: input.versionId, fileId: file.id }, lock: { mode: 'pessimistic_write' } });
      if (!version || version.retentionRequestedAt || version.storageKey !== input.sourceKey) throw new Error('Scan source changed or is pending retention.');
      return repo.save(repo.create({ ...input, sourceVersion: { ...version, createdAt: version.createdAt?.toISOString() }, status: 'PREPARED', lastError: null }));
    });
    if (intent.status !== 'PREPARED') return intent.targetKey;
    // Source deletion waits for a separately committed metadata transaction.
    // Stable, persisted destination makes lost COPY replies safe to retry.
    if (intent.targetArea === 'original') await this.storage.copyTempObjectToOriginal(intent.sourceKey, intent.targetKey);
    else if (intent.sourceArea === 'temp') await this.storage.copyTempObjectToQuarantine(intent.sourceKey, intent.targetKey);
    else await this.storage.copyObjectToQuarantine(intent.sourceKey, intent.targetKey);
    const target = intent.targetArea === 'original' ? await this.storage.headObject(intent.targetKey) : await this.storage.headQuarantineObject(intent.targetKey);
    if (String(target.size) !== intent.sizeBytes) throw new Error('Transferred object size mismatch.');
    return intent.targetKey;
  }
  async committed(manager: EntityManager, id: string): Promise<void> {
    await manager.getRepository(ScanStorageTransferEntity).update({ id, status: 'PREPARED' }, { status: 'COMMITTED' });
  }
  async isCommitted(id: string): Promise<boolean> {
    const intent = await this.db.getRepository(ScanStorageTransferEntity).findOneBy({ id });
    return Boolean(intent && intent.status !== 'PREPARED');
  }
  async isPrepared(id: string): Promise<boolean> {
    return this.db.getRepository(ScanStorageTransferEntity).existsBy({ id, status: 'PREPARED' });
  }
  @Interval(60_000)
  async cleanSources(): Promise<void> {
    if (!this.config.get<boolean>('app.jobWorkerEnabled')) return;
    const tasks = await this.db.getRepository(ScanStorageTransferEntity).find({ where: { status: 'COMMITTED' }, take: 100, order: { createdAt: 'ASC' } });
    for (const task of tasks) {
      try {
        await this.db.transaction(async manager => {
          const file = await manager.getRepository(FileEntity).findOne({ where: { id: task.fileId }, lock: { mode: 'pessimistic_write' } });
          const repo = manager.getRepository(ScanStorageTransferEntity);
          const intent = await repo.findOne({ where: { id: task.id }, lock: { mode: 'pessimistic_write' } });
          if (!intent || intent.status !== 'COMMITTED') return;
          if (!file || file.purgeRequestedAt || (file.legalHoldUntil && file.legalHoldUntil.getTime() > Date.now())) throw new Error('Transfer cleanup paused for hold, purge or missing file.');
          const job = await manager.getRepository(JobEntity).findOneBy({ id: intent.id });
          if (!job || job.status !== JobStatus.COMPLETED) return;
          const target = intent.targetArea === 'original' ? await this.storage.headObject(intent.targetKey) : await this.storage.headQuarantineObject(intent.targetKey);
          if (String(target.size) !== intent.sizeBytes) throw new Error('Committed transfer target is unavailable.');
          if (intent.sourceArea === 'temp') await this.storage.deleteTempObject(intent.sourceKey);
          else await this.storage.deleteObject(intent.sourceKey);
          await repo.update(intent.id, { status: 'CLEANED', lastError: null });
          // Keep quarantine destination metadata, including rejected candidates
          // whose version was removed, for explicit retention/reconciliation.
        });
      } catch {
        await this.db.getRepository(ScanStorageTransferEntity).createQueryBuilder().update().set({ attempts: () => 'attempts + 1', lastError: 'Source cleanup needs retry or reconciliation.' }).where('id = :id', { id: task.id }).execute();
      }
    }
  }
}
