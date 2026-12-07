import { chargedVersionBytes } from '../version-storage-accounting';
import { ScanStorageTransferEntity } from '@entities/scan-storage-transfer.entity';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, LessThanOrEqual, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { Cron } from '@nestjs/schedule';
import { AntivirusScanStatus, FileEntity, FileMetadataEntity, FileVersionEntity, TrashObjectCleanupEntity, VersionRetentionCleanupEntity, VersionRetentionMode, WorkspaceEntity } from '@entities/index';
import { UpdateLegalHoldDto } from '../dto-files';
import { DEFAULT_WORKSPACE_RETENTION_POLICY, WorkspaceRetentionPolicy } from '@entities/workspace.entity';
import { Inject } from '@nestjs/common';
import { OBJECT_STORAGE_PORT, ObjectStoragePort, AUDIT_SINK, AuditSink } from '@platform/ports';
import { FileQueryService } from './file-query.service';
import { FileReservationService } from './file-reservation.service';

@Injectable()
export class FileRetentionService {
  constructor(
    private readonly query: FileQueryService,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    @InjectRepository(FileVersionEntity)
    private readonly versionRepository: Repository<FileVersionEntity>,
    @Inject(OBJECT_STORAGE_PORT) private readonly storageService: ObjectStoragePort,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    private readonly reservation: FileReservationService,
    private readonly dataSource: DataSource,
    @InjectRepository(TrashObjectCleanupEntity)
    private readonly trashCleanupRepository: Repository<TrashObjectCleanupEntity>,
  ) {}

  getRetentionPolicy(workspace: WorkspaceEntity): WorkspaceRetentionPolicy {
    return {
      trashRetentionDays: workspace.retentionPolicy?.trashRetentionDays ?? DEFAULT_WORKSPACE_RETENTION_POLICY.trashRetentionDays,
      legalHoldEnabled: workspace.retentionPolicy?.legalHoldEnabled ?? DEFAULT_WORKSPACE_RETENTION_POLICY.legalHoldEnabled,
    };
  }
  
  async updateLegalHold(
      actor: { id: string },
      workspaceId: string,
      fileId: string,
      body: UpdateLegalHoldDto,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<FileEntity> {
      const workspace = await this.query.getWorkspace(workspaceId);
      const retentionPolicy = this.getRetentionPolicy(workspace);
      if (!retentionPolicy.legalHoldEnabled && body.until) {
        throw new BadRequestException({
          message: 'Legal hold is disabled for this workspace.',
          errorCode: 'LEGAL_HOLD_DISABLED',
          suggestedAction:
            'Enable legal hold in workspace retention policy before placing files on hold.',
        });
      }
  
      return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(FileEntity);
      const file = await repository.findOne({
        where: { id: fileId, workspaceId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!file) {
        throw new NotFoundException({ message: 'File not found.', errorCode: 'FILE_NOT_FOUND' });
      }
      if (body.until && await manager.getRepository(VersionRetentionCleanupEntity).exists({ where: { fileId } })) {
        throw new BadRequestException({ message: 'Version retention deletion is already in progress for this file.', errorCode: 'VERSION_PURGE_PENDING' });
      }
      if (file.purgeRequestedAt && body.until) {
        throw new BadRequestException({
          message: 'A permanent deletion is already in progress for this file. An active legal hold may still be cleared by a workspace administrator.',
          errorCode: 'FILE_PURGE_PENDING',
        });
      }
      file.legalHoldUntil = body.until ? new Date(body.until) : null;
      file.legalHoldReason = body.reason ?? null;
      const saved = await repository.save(file);
  
      await this.auditService.log({
        workspaceId,
        userId: actor.id,
        action: file.legalHoldUntil ? 'file.legal_hold.set' : 'file.legal_hold.clear',
        resourceType: 'file',
        resourceId: fileId,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: {
          legalHoldUntil: file.legalHoldUntil?.toISOString() ?? null,
          legalHoldReason: file.legalHoldReason,
        },
      }, manager);
  
      return saved;
      });
    }
  
  async deleteRetainedVersions(
      workspace: WorkspaceEntity,
      versions: FileVersionEntity[],
    ): Promise<number> {
      if (versions.length === 0) {
        return 0;
      }
  
      const queued: string[] = [];
      for (const candidate of versions) {
        const seed = await this.versionRepository.findOne({ where: { id: candidate.id } });
        if (!seed) continue;
        const taskId = await this.dataSource.transaction(async (manager) => {
          const file = await manager.getRepository(FileEntity).findOne({
            where: { id: seed.fileId, workspaceId: workspace.id }, lock: { mode: 'pessimistic_write' },
          });
          if (!file || file.purgeRequestedAt || (file.legalHoldUntil && file.legalHoldUntil.getTime() > Date.now())) return null;
          if (await manager.getRepository(ScanStorageTransferEntity).existsBy({ fileId: file.id, status: In(['PREPARED', 'COMMITTED']) })) return null;
          const repository = manager.getRepository(FileVersionEntity);
          const version = await repository.findOne({ where: { id: seed.id, fileId: file.id }, lock: { mode: 'pessimistic_write' } });
          if (!version || version.isCurrent || version.id === file.currentVersionId || version.retentionRequestedAt || version.storageKey.startsWith('staging/')) return null;
          const currentPolicy = await manager.getRepository(WorkspaceEntity).findOneByOrFail({ id: workspace.id });
          const value = currentPolicy.versionRetentionValue;
          if (value <= 0 || currentPolicy.versionRetentionMode === VersionRetentionMode.KEEP_ALL) return null;
          if (currentPolicy.versionRetentionMode === VersionRetentionMode.KEEP_DAYS_N && version.createdAt.getTime() >= Date.now() - value * 86400000) return null;
          if (currentPolicy.versionRetentionMode === VersionRetentionMode.KEEP_LAST_N) {
            const [{ count }] = await manager.query('SELECT count(*)::int AS count FROM file_versions WHERE file_id=$1 AND version_number>$2 AND storage_key NOT LIKE $3', [file.id, version.versionNumber, 'staging/%']);
            if (count < value) return null;
          }
          // Check actual FK arbitration without removing the retained metadata.
          await manager.query('SAVEPOINT retention_reference_check');
          try {
            await repository.delete({ id: version.id, isCurrent: false });
          } catch (error) {
            await manager.query('ROLLBACK TO SAVEPOINT retention_reference_check');
            await manager.query('RELEASE SAVEPOINT retention_reference_check');
            if (this.isReferenceBlocked(error)) return null;
            throw error;
          }
          await manager.query('ROLLBACK TO SAVEPOINT retention_reference_check');
          await manager.query('RELEASE SAVEPOINT retention_reference_check');
          const task = await manager.getRepository(VersionRetentionCleanupEntity).save({
            fileId: file.id, versionId: version.id, workspaceId: workspace.id,
            poolOwnerUserId: currentPolicy.createdBy, storageKey: version.storageKey, sizeBytes: version.sizeBytes,
          });
          await repository.update(version.id, { retentionRequestedAt: new Date() });
          await this.auditService.log({
            workspaceId: workspace.id, userId: null, action: 'file.version.retention.requested',
            resourceType: 'file_version', resourceId: version.id,
            details: { fileId: file.id, retentionMode: currentPolicy.versionRetentionMode, retentionValue: value },
          }, manager);
          return task.id;
        });
        if (taskId) queued.push(taskId);
      }
      return queued.length ? this.processVersionObjectCleanups(queued.length, queued) : 0;
    }

  private isReferenceBlocked(error: unknown): boolean {
    const failure = error as { code?: string; driverError?: { code?: string } } | null;
    return failure?.code === '23503' || failure?.driverError?.code === '23503';
  }

  @Cron('*/2 * * * *')
  async processVersionObjectCleanups(limit = 100, ids?: string[]): Promise<number> {
    const cleanup = this.dataSource.getRepository(VersionRetentionCleanupEntity);
    const tasks = await cleanup.find({
      where: { ...(ids ? { id: In(ids) } : {}), nextAttemptAt: LessThanOrEqual(new Date()) },
      order: { createdAt: 'ASC' }, take: limit,
    });
    let deleted = 0;
    for (const task of tasks) {
      let objectDeletionStarted = false;
      try {
        const completed = await this.dataSource.transaction(async (manager) => {
          const file = await manager.getRepository(FileEntity).findOne({ where: { id: task.fileId }, lock: { mode: 'pessimistic_write' } });
          const queue = manager.getRepository(VersionRetentionCleanupEntity);
          const lockedTask = await queue.findOne({ where: { id: task.id }, lock: { mode: 'pessimistic_write' } });
          if (!lockedTask) return false;
          if (!file || (file.legalHoldUntil && file.legalHoldUntil.getTime() > Date.now())) throw new Error('Version deletion paused by missing file or active Legal Hold.');
          const versions = manager.getRepository(FileVersionEntity);
          const version = await versions.findOne({ where: { id: task.versionId, fileId: file.id }, lock: { mode: 'pessimistic_write' } });
          if (!version || version.isCurrent || version.id === file.currentVersionId || !version.retentionRequestedAt || version.storageKey !== task.storageKey) throw new Error('Version cleanup target changed; reconciliation is required.');
          const removed = await versions.delete({ id: version.id, isCurrent: false });
          if (removed.affected !== 1) throw new Error('Version changed before retention deletion.');
          objectDeletionStarted = true;
          await this.storageService.deleteObject(task.storageKey);
          const releasedBytes = chargedVersionBytes([version]).toString();
          await manager.getRepository(WorkspaceEntity).createQueryBuilder().update(WorkspaceEntity)
            .set({ storageUsedBytes: () => 'GREATEST(0, storage_used_bytes - :bytes)' })
            .where('id = :workspaceId', { workspaceId: task.workspaceId, bytes: releasedBytes }).execute();
          await this.reservation.decreaseStorageUsageForPoolOwner(task.poolOwnerUserId, [version], manager);
          await queue.delete(task.id);
          await this.auditService.log({
            workspaceId: task.workspaceId, userId: null, action: 'file.version.retention.enforce',
            resourceType: 'file_version', resourceId: version.id,
            details: { fileId: file.id, releasedBytes, cleanupId: task.id },
          }, manager);
          return true;
        });
        if (completed) deleted++;
      } catch (error) {
        if (!objectDeletionStarted && this.isReferenceBlocked(error)) {
          // FK rejection occurs before any blob deletion. Keep the referenced
          // version available, and cancel this retention intent under the file lock.
          await this.dataSource.transaction(async (manager) => {
            await manager.getRepository(FileEntity).findOne({ where: { id: task.fileId }, lock: { mode: 'pessimistic_write' } });
            const queue = manager.getRepository(VersionRetentionCleanupEntity);
            const intent = await queue.findOne({ where: { id: task.id }, lock: { mode: 'pessimistic_write' } });
            if (!intent) return;
            await manager.getRepository(FileVersionEntity).update(task.versionId, { retentionRequestedAt: null });
            await queue.delete(task.id);
          });
        } else {
          await cleanup.createQueryBuilder().update(VersionRetentionCleanupEntity).set({
            attempts: () => 'attempts + 1', lastError: error instanceof Error ? error.message.slice(0, 2000) : 'Version cleanup failed.',
            nextAttemptAt: () => "now() + LEAST(3600, POWER(2, LEAST(attempts + 1, 10))) * interval '1 second'",
          }).where('id = :id', { id: task.id }).execute();
        }
      }
    }
    return deleted;
  }
  
  @Cron('17 * * * *')
    async enforceVersionRetention(): Promise<void> {
      const workspaces = await this.workspaceRepository
        .createQueryBuilder('workspace')
        .where('workspace.version_retention_mode != :keepAll', {
          keepAll: VersionRetentionMode.KEEP_ALL,
        })
        .andWhere('workspace.version_retention_value > 0')
        .getMany();
  
      for (const workspace of workspaces) {
        if (workspace.versionRetentionMode === VersionRetentionMode.KEEP_LAST_N) {
          const excessVersions = await this.dataSource.query(
            `SELECT ranked.id, ranked.file_id AS "fileId", ranked.storage_key AS "storageKey", ranked.size_bytes AS "sizeBytes", ranked.is_current AS "isCurrent"
             FROM (
               SELECT v.id, v.storage_key, v.size_bytes, v.is_current, v.file_id,
                      ROW_NUMBER() OVER (PARTITION BY v.file_id ORDER BY v.version_number DESC) AS rn
               FROM file_versions v
               JOIN files f ON f.id = v.file_id
               WHERE f.workspace_id = $1 AND v.storage_key NOT LIKE 'staging/%'
                 AND (f.legal_hold_until IS NULL OR f.legal_hold_until <= now()) AND f.purge_requested_at IS NULL
             ) ranked
             WHERE ranked.rn > $2 AND ranked.is_current = false`,
            [workspace.id, workspace.versionRetentionValue],
          );
          if (excessVersions.length > 0) {
            await this.deleteRetainedVersions(workspace, excessVersions);
          }
        }
  
        if (workspace.versionRetentionMode === VersionRetentionMode.KEEP_DAYS_N) {
          const threshold = new Date(
            Date.now() - workspace.versionRetentionValue * 24 * 60 * 60 * 1000,
          );
          const expiredVersions = await this.versionRepository
            .createQueryBuilder('version')
            .innerJoin(FileEntity, 'file', 'file.id = version.file_id')
            .where('file.workspace_id = :workspaceId', { workspaceId: workspace.id })
            .andWhere('version.is_current = false')
            .andWhere('version.retention_requested_at IS NULL')
            .andWhere('(file.legal_hold_until IS NULL OR file.legal_hold_until <= now())')
            .andWhere('file.purge_requested_at IS NULL')
            .andWhere('version.created_at < :threshold', { threshold: threshold.toISOString() })
            .getMany();
  
          await this.deleteRetainedVersions(workspace, expiredVersions);
        }
      }
    }
  
  async previewTrashPurge(workspaceId: string, early = false): Promise<{
    eligibleFileCount: number;
    eligibleBytes: string;
    heldFileCount: number;
    retainedFileCount: number;
    pendingCleanupCount: number;
  }> {
    const workspace = await this.query.getWorkspace(workspaceId);
    const policy = this.getRetentionPolicy(workspace);
    const files = await this.fileRepository.find({ where: { workspaceId, isDeleted: true } });
    const pendingTasks = await this.trashCleanupRepository.find({ where: { workspaceId, objectKey: IsNull(), status: 'pending' } });
    const pendingFileIds = new Set(pendingTasks.map((task) => task.fileId));
    const availableFiles = files.filter((file) => !pendingFileIds.has(file.id));
    const now = Date.now();
    const eligible = availableFiles.filter((file) => this.isEligibleForTrashPurge(file, policy.trashRetentionDays, early, now));
    const heldFileCount = availableFiles.filter((file) => Boolean(file.legalHoldUntil && file.legalHoldUntil.getTime() > now)).length;
    const versions = eligible.length
      ? await this.versionRepository.find({ where: { fileId: In(eligible.map((file) => file.id)) } })
      : [];
    return {
      eligibleFileCount: eligible.length,
      eligibleBytes: chargedVersionBytes(versions).toString(),
      heldFileCount,
      retainedFileCount: Math.max(0, availableFiles.length - eligible.length - heldFileCount),
      pendingCleanupCount: pendingFileIds.size,
    };
  }

  async emptyTrash(
    actor: { id: string | null },
    workspaceId: string,
    early = false,
  ): Promise<{ deletedCount: number; releasedBytes: string; pendingCleanupCount: number; heldFileCount: number; referencedFileCount: number }> {
    const workspace = await this.query.getWorkspace(workspaceId);
    const policy = this.getRetentionPolicy(workspace);
    const files = await this.fileRepository.find({ where: { workspaceId, isDeleted: true } });
    const pendingTasks = await this.trashCleanupRepository.find({ where: { workspaceId, objectKey: IsNull(), status: 'pending' } });
    const pendingFileIds = new Set(pendingTasks.map((task) => task.fileId));
    const availableFiles = files.filter((file) => !pendingFileIds.has(file.id));
    const now = Date.now();
    const heldFileCount = availableFiles.filter((file) => Boolean(file.legalHoldUntil && file.legalHoldUntil.getTime() > now)).length;
    const candidates = availableFiles.filter((file) => this.isEligibleForTrashPurge(file, policy.trashRetentionDays, early, now));
    let deletedCount = 0;
    let referencedFileCount = 0;
    let releasedBytes = 0n;
    let pendingCleanupCount = 0;
    const queuedParents: Array<{ id: string; bytes: bigint }> = [];
    for (const file of candidates) {
      const parentId = randomUUID();
      try {
        const enqueued = await this.dataSource.transaction(async (manager) => {
          const lockedFile = await manager.getRepository(FileEntity).findOne({
            where: { id: file.id, workspaceId, isDeleted: true },
            lock: { mode: 'pessimistic_write' },
          });
          if (!lockedFile || !this.isEligibleForTrashPurge(lockedFile, policy.trashRetentionDays, early, Date.now())) return null;
          if (await manager.getRepository(ScanStorageTransferEntity).existsBy({ fileId: file.id, status: In(['PREPARED', 'COMMITTED']) })) return null;
          const versions = await manager.getRepository(FileVersionEntity).find({ where: { fileId: file.id } });
          this.assertTrashAccountingVerified(lockedFile, versions);
          const totalBytes = chargedVersionBytes(versions);
          const cleanup = manager.getRepository(TrashObjectCleanupEntity);
          await cleanup.insert({
            id: parentId,
            workspaceId,
            poolOwnerUserId: workspace.createdBy,
            fileId: file.id,
            parentId: null,
            earlyPurge: early,
            objectKey: null,
            sizeBytes: totalBytes.toString(),
            status: 'pending',
            nextAttemptAt: new Date(),
          });
          if (versions.length) await cleanup.insert(versions.map((version) => ({
            workspaceId,
            poolOwnerUserId: workspace.createdBy,
            fileId: file.id,
            parentId,
            earlyPurge: early,
            objectKey: version.storageKey,
            sizeBytes: version.sizeBytes,
            status: 'pending',
            nextAttemptAt: new Date(),
          })));
          await manager.getRepository(FileEntity).update(
            { id: file.id, isDeleted: true, purgeRequestedAt: IsNull() },
            { purgeRequestedAt: new Date() },
          );
          await this.auditService.log({ workspaceId, userId: actor.id, action: 'trash.purge.requested', resourceType: 'file', resourceId: file.id, details: { cleanupId: parentId, releaseBytes: totalBytes.toString(), early } }, manager);
          return totalBytes;
        });
        if (enqueued !== null) {
          deletedCount += 1;
          queuedParents.push({ id: parentId, bytes: enqueued });
        }
      } catch (error) {
        const failure = error as { code?: string; driverError?: { code?: string } } | null;
        if (failure?.code === '23503' || failure?.driverError?.code === '23503') referencedFileCount += 1;
        else throw error;
      }
    }
    await this.processTrashObjectCleanups(100);
    const pendingParents = await this.trashCleanupRepository.find({
      where: { workspaceId, objectKey: IsNull(), status: 'pending' },
      select: { id: true, lastError: true },
    });
    pendingCleanupCount = pendingParents.length;
    referencedFileCount += pendingParents.filter((parent) => parent.lastError?.startsWith('REFERENCE_BLOCKED:')).length;
    const pendingIds = new Set(pendingParents.map((parent) => parent.id));
    const completedParents = queuedParents.filter((parent) => !pendingIds.has(parent.id));
    deletedCount = completedParents.length;
    releasedBytes = completedParents.reduce((sum, parent) => sum + parent.bytes, 0n);
    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: early ? 'trash.empty.early' : 'trash.empty.expired',
      resourceType: 'workspace',
      resourceId: workspaceId,
      details: { deletedCount, pendingCleanupCount, heldFileCount, referencedFileCount, releasedBytes: releasedBytes.toString(), early },
    });
    return { deletedCount, releasedBytes: releasedBytes.toString(), pendingCleanupCount, heldFileCount, referencedFileCount };
  }

  private isEligibleForTrashPurge(file: FileEntity, retentionDays: number, early: boolean, now: number): boolean {
    if (!file.isDeleted || file.purgeRequestedAt || !file.deletedAt) return false;
    if (file.legalHoldUntil && file.legalHoldUntil.getTime() > now) return false;
    return early || file.deletedAt.getTime() + retentionDays * 24 * 60 * 60 * 1000 <= now;
  }

  private assertTrashAccountingVerified(file: FileEntity, versions: FileVersionEntity[]): void {
    const current = versions.find(version => version.id === file.currentVersionId);
    if (file.antivirusScanStatus === AntivirusScanStatus.INFECTED && current && !current.storageKey.startsWith('staging/') && !current.quotaReleasedAt) {
      throw new BadRequestException({ message: 'Historical infected version accounting must be reconciled before purge.', errorCode: 'TRASH_ACCOUNTING_UNVERIFIED' });
    }
  }

  @Cron('*/2 * * * *')
  async processTrashObjectCleanups(limit = 100): Promise<void> {
    const parents = await this.trashCleanupRepository.find({
      where: { objectKey: IsNull(), status: 'pending', nextAttemptAt: LessThanOrEqual(new Date()) },
      order: { createdAt: 'ASC' },
      take: limit,
    });
    for (const parent of parents) {
      try {
        await this.dataSource.transaction(async (manager) => {
          const fileRepository = manager.getRepository(FileEntity);
          const file = await fileRepository.findOne({
            where: { id: parent.fileId, workspaceId: parent.workspaceId },
            lock: { mode: 'pessimistic_write' },
          });
          const cleanup = manager.getRepository(TrashObjectCleanupEntity);
          const freshParent = await cleanup.findOne({ where: { id: parent.id, status: 'pending' }, lock: { mode: 'pessimistic_write' } });
          if (!freshParent) return; // A competing worker committed this cleanup.
          if (!file || !file.isDeleted || !file.purgeRequestedAt) throw new Error('TRASH_STATE_CHANGED: cleanup requires reconciliation; intent retained.');
          if (file.legalHoldUntil && file.legalHoldUntil.getTime() > Date.now()) {
            throw new BadRequestException({ message: 'Purge paused because a legal hold is active.', errorCode: 'LEGAL_HOLD_ACTIVE' });
          }
          const objects = await cleanup.find({ where: { parentId: parent.id, status: 'pending' } });
          const versions = await manager.getRepository(FileVersionEntity).find({ where: { fileId: file.id } });
          this.assertTrashAccountingVerified(file, versions);
          const bytes = chargedVersionBytes(versions);
          const expectedKeys = versions.map(version => version.storageKey).sort();
          const queuedKeys = objects.map(object => object.objectKey).sort();
          if (bytes.toString() !== freshParent.sizeBytes || JSON.stringify(expectedKeys) !== JSON.stringify(queuedKeys)) throw new Error('TRASH_STATE_CHANGED: version objects/accounting differ from the durable intent.');
          await manager.getRepository(FileVersionEntity).delete({ fileId: file.id });
          await manager.getRepository(FileMetadataEntity).delete({ fileId: file.id });
          const removed = await fileRepository.delete({ id: file.id, workspaceId: parent.workspaceId, isDeleted: true });
          if (removed.affected !== 1) throw new Error('Trash file changed before permanent deletion.');
          await manager.query('SET CONSTRAINTS ALL IMMEDIATE');
          await this.auditService.log({ workspaceId: parent.workspaceId, userId: null, action: 'trash.purge.completed', resourceType: 'file', resourceId: file.id, details: { cleanupId: parent.id, releaseBytes: bytes.toString(), early: freshParent.earlyPurge } }, manager);
          for (const object of objects) {
            if (object.objectKey!.startsWith('staging/')) await this.storageService.deleteTempObject(object.objectKey!);
            else await this.storageService.deleteObject(object.objectKey!);
          }
          if (file.quarantineStorageKey) await this.storageService.deleteQuarantineObject(file.quarantineStorageKey);
          await manager.getRepository(WorkspaceEntity).createQueryBuilder()
            .update(WorkspaceEntity)
            .set({ storageUsedBytes: () => 'GREATEST(0, storage_used_bytes - :bytes)' })
            .where('id = :workspaceId', { workspaceId: parent.workspaceId, bytes: bytes.toString() })
            .execute();
          await this.reservation.decreaseStorageUsageForPoolOwner(parent.poolOwnerUserId, versions, manager);
          await cleanup.delete({ parentId: parent.id });
          await cleanup.delete({ id: parent.id });
        });
      } catch (error) {
        const response = error instanceof BadRequestException ? error.getResponse() : null;
        const held = response && typeof response === 'object' && 'errorCode' in response && (response as { errorCode?: string }).errorCode === 'LEGAL_HOLD_ACTIVE';
        const failure = error as { code?: string; driverError?: { code?: string } } | null;
        const referenced = failure?.code === '23503' || failure?.driverError?.code === '23503';
        await this.trashCleanupRepository.createQueryBuilder()
          .update(TrashObjectCleanupEntity)
          .set({
            attempts: () => 'attempts + 1',
            lastError: held
              ? 'LEGAL_HOLD_ACTIVE: purge paused because a legal hold is active.'
              : referenced
                ? `REFERENCE_BLOCKED: ${error instanceof Error ? error.message.slice(0, 1900) : 'File is referenced by business data.'}`
                : error instanceof Error ? error.message.slice(0, 2000) : 'Object storage cleanup failed.',
            nextAttemptAt: held || referenced
              ? () => "now() + interval '1 day'"
              : () => "now() + LEAST(3600, POWER(2, LEAST(attempts + 1, 10))) * interval '1 second'",
          })
          .where('(parent_id = :parentId OR id = :parentId) AND status = :status', { parentId: parent.id, status: 'pending' })
          .execute();
      }
    }
  }

  @Cron('23 2 * * *')
  async enforceTrashRetention(): Promise<void> {
    const workspaceIds = await this.fileRepository
      .createQueryBuilder('file')
      .select('file.workspace_id')
      .where('file.is_deleted = true')
      .distinct(true)
      .getRawMany<{ workspace_id: string }>();
    for (const row of workspaceIds) await this.emptyTrash({ id: null }, row.workspace_id).catch(() => undefined);
    await this.processTrashObjectCleanups(500);
  }
}
