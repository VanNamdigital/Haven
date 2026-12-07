import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Job, UnrecoverableError } from 'bullmq';
import { Repository } from 'typeorm';
import { Socket } from 'node:net';
import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import { JobEntity } from '@entities/job.entity';
import { AntivirusScanStatus, JobStatus, JobType, StorageReservationStatus } from '@entities/enums';
import { FileEntity } from '@entities/file.entity';
import { FileVersionEntity } from '@entities/file-version.entity';
import { WorkspaceEntity } from '@entities/workspace.entity';
import { StorageReservationEntity } from '@entities/storage-reservation.entity';
import { StorageService } from '@modules/storage/storage.service';
import { AuditService } from '@modules/audit/audit.service';
import { NotificationsService } from '@modules/notifications/notifications.service';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import {
  resolveFileCapabilities,
} from '@modules/files/file-capabilities';

type QueuePayload = {
  internalJobId: string;
  workspaceId: string;
  fileId: string;
  versionId: string;
  storageKey?: string;
  tempStorageKey?: string;
  finalStorageKey?: string;
  fileName: string;
  mimeType: string;
  userId?: string;
  sizeBytes?: number;
  scanSource?: 'temp' | 'final';
  previousVersionId?: string | null;
};

function sanitizeScanResult(value: string): string {
  return value.replace(/\0/g, '').trim();
}

function isClamAvLimitResponse(value: string): boolean {
  return /INSTREAM.*size limit|size limit reached|Heuristics\.Limits\.Exceeded|Max(File|Scan)Size/i.test(
    value,
  );
}

@Injectable()
export class AntivirusProcessor {
  private readonly logger = new Logger(AntivirusProcessor.name);

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(JobEntity)
    private readonly jobRepository: Repository<JobEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly versionRepository: Repository<FileVersionEntity>,
    @InjectRepository(StorageReservationEntity)
    private readonly reservationRepository: Repository<StorageReservationEntity>,
    private readonly storageService: StorageService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly storagePoolsService: StoragePoolsService,
  ) {}

  async processAntivirusJob(job: Job<QueuePayload>): Promise<void> {
    const dbJob = await this.jobRepository.findOne({ where: { id: job.data.internalJobId } });
    if (!dbJob) {
      throw new Error('Job state not found in database');
    }

    dbJob.status = JobStatus.RUNNING;
    dbJob.attempts = job.attemptsMade;
    await this.jobRepository.save(dbJob);

    await this.processAntivirusScan(job, dbJob);
  }

  private clamavTimeoutForBytes(sizeBytes: number): number {
    const threshold =
      this.configService.get<number>('app.clamavLargeFileThresholdBytes') ?? 200 * 1024 * 1024;
    if (sizeBytes >= threshold) {
      return this.configService.get<number>('app.clamavLargeTimeoutMs') ?? 600_000;
    }
    return this.configService.getOrThrow<number>('app.clamavTimeoutMs');
  }

  private async runWithTimeout<T>(
    operation: () => Promise<T>,
    timeoutMs: number,
    errorMessage: string,
    onTimeout?: () => void,
  ): Promise<T> {
    let timeout: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        operation(),
        new Promise<T>((_, reject) => {
          timeout = setTimeout(() => {
            onTimeout?.();
            reject(new Error(errorMessage));
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timeout) {
        clearTimeout(timeout);
      }
    }
  }

  private async writeToClamSocket(socket: Socket, data: Buffer): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      socket.write(data, (error?: Error | null) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  private async scanStorageObjectWithClamAv(options: {
    sizeBytes: number;
    streamObject: (onChunk: (chunk: Buffer) => Promise<void>) => Promise<void>;
    onProgress?: (scannedBytes: number, totalBytes: number) => Promise<void>;
  }): Promise<{ engine: string; result: string; clean: boolean }> {
    const host = this.configService.getOrThrow<string>('app.clamavHost');
    const port = this.configService.getOrThrow<number>('app.clamavPort');
    const timeoutMs = this.clamavTimeoutForBytes(options.sizeBytes);
    const streamChunkSize =
      this.configService.get<number>('app.clamavStreamChunkSizeBytes') ?? 1024 * 1024;
    const socket = new Socket();
    const responseChunks: Buffer[] = [];

    socket.setTimeout(timeoutMs);
    socket.on('data', (chunk) => responseChunks.push(Buffer.from(chunk)));

    return this.runWithTimeout(
      async () => {
        await new Promise<void>((resolve, reject) => {
          socket.once('connect', resolve);
          socket.once('timeout', () => reject(new Error('ClamAV scan timed out.')));
          socket.once('error', reject);
          socket.connect(port, host);
        });

        await this.writeToClamSocket(socket, Buffer.from('zINSTREAM\0', 'binary'));

        let scannedBytes = 0;
        await options.streamObject(async (chunk) => {
          for (let offset = 0; offset < chunk.byteLength; offset += streamChunkSize) {
            const slice = chunk.subarray(offset, offset + streamChunkSize);
            const size = Buffer.alloc(4);
            size.writeUInt32BE(slice.byteLength, 0);
            await this.writeToClamSocket(socket, size);
            await this.writeToClamSocket(socket, slice);
            scannedBytes += slice.byteLength;
            if (options.onProgress) {
              await options.onProgress(scannedBytes, options.sizeBytes);
            }
          }
        });

        await this.writeToClamSocket(socket, Buffer.alloc(4));
        socket.end();

        const response = sanitizeScanResult(
          await new Promise<string>((resolve, reject) => {
            const complete = () => resolve(Buffer.concat(responseChunks).toString('utf8').trim());
            socket.once('end', complete);
            socket.once('close', complete);
            socket.once('error', reject);
          }),
        );

        if (/\bFOUND\b/.test(response)) {
          if (isClamAvLimitResponse(response)) {
            throw new UnrecoverableError(`ClamAV scan limit exceeded: ${response}`);
          }
          return { engine: 'clamav', result: response, clean: false };
        }
        if (/\bOK\b/.test(response)) {
          return { engine: 'clamav', result: response, clean: true };
        }
        if (isClamAvLimitResponse(response)) {
          throw new UnrecoverableError(`ClamAV scan limit exceeded: ${response}`);
        }
        throw new Error(`Unexpected ClamAV response: ${response || 'empty response'}`);
      },
      timeoutMs,
      `ClamAV scan timed out after ${timeoutMs}ms.`,
      () => {
        socket.destroy();
      },
    ).finally(() => {
      socket.destroy();
    });
  }

  private async scanTempObjectWithClamAv(
    tempStorageKey: string,
    options: {
      sizeBytes: number;
      onProgress?: (scannedBytes: number, totalBytes: number) => Promise<void>;
    },
  ): Promise<{ engine: string; result: string; clean: boolean }> {
    return this.scanStorageObjectWithClamAv({
      ...options,
      streamObject: (onChunk) => this.storageService.streamTempObject(tempStorageKey, onChunk),
    });
  }

  private async scanFinalObjectWithClamAv(
    storageKey: string,
    options: {
      sizeBytes: number;
      onProgress?: (scannedBytes: number, totalBytes: number) => Promise<void>;
    },
  ): Promise<{ engine: string; result: string; clean: boolean }> {
    return this.scanStorageObjectWithClamAv({
      ...options,
      streamObject: (onChunk) => this.storageService.streamObject(storageKey, onChunk),
    });
  }

  private async releaseReservation(
    objectKey: string | undefined,
    status: StorageReservationStatus,
  ): Promise<void> {
    if (!objectKey) {
      return;
    }
    const reservation = await this.reservationRepository.findOne({ where: { objectKey } });
    if (!reservation || reservation.releasedAt) {
      return;
    }
    reservation.status = status;
    reservation.releasedAt = new Date();
    await this.reservationRepository.save(reservation);
  }

  private crossedThreshold(
    previousUsed: number,
    nextUsed: number,
    quota: number,
    threshold: number,
  ): boolean {
    if (!quota || quota <= 0) {
      return false;
    }
    return previousUsed / quota < threshold && nextUsed / quota >= threshold;
  }

  private async emitQuotaWarnings(input: {
    userId: string | null;
    workspaceId: string;
    previousWorkspaceUsed: number;
    nextWorkspaceUsed: number;
    workspaceQuota: number;
    previousUserUsed: number;
    nextUserUsed: number;
    userQuota: number;
  }): Promise<void> {
    if (!input.userId) {
      return;
    }
    for (const threshold of [0.8, 0.95]) {
      if (
        this.crossedThreshold(
          input.previousWorkspaceUsed,
          input.nextWorkspaceUsed,
          input.workspaceQuota,
          threshold,
        )
      ) {
        await this.notificationsService.create({
          userId: input.userId,
          type: 'quota.workspace_threshold',
          title: `Workspace storage is at ${Math.round(threshold * 100)}%`,
          message: 'Workspace storage usage crossed a governance threshold.',
          data: {
            workspaceId: input.workspaceId,
            threshold,
            usedBytes: input.nextWorkspaceUsed,
            quotaBytes: input.workspaceQuota,
          },
        });
      }
      if (
        this.crossedThreshold(
          input.previousUserUsed,
          input.nextUserUsed,
          input.userQuota,
          threshold,
        )
      ) {
        await this.notificationsService.create({
          userId: input.userId,
          type: 'quota.user_threshold',
          title: `Your storage is at ${Math.round(threshold * 100)}%`,
          message: 'Your personal storage usage crossed a governance threshold.',
          data: {
            threshold,
            usedBytes: input.nextUserUsed,
            quotaBytes: input.userQuota,
          },
        });
      }
    }
  }

  private async completePromotedCleanScan(params: {
    job: Job<QueuePayload>;
    dbJob: JobEntity;
    file: FileEntity;
    version: FileVersionEntity;
    workspaceId: string;
    versionId: string;
    finalStorageKey: string;
    userId?: string;
    result: string;
  }): Promise<void> {
    const { job, dbJob, file, version, workspaceId, versionId, finalStorageKey, userId, result } =
      params;
    const alreadyPromoted =
      version.storageKey === finalStorageKey &&
      version.isCurrent &&
      file.currentVersionId === version.id &&
      file.antivirusScanStatus === AntivirusScanStatus.CLEAN;

    let previousWorkspaceUsed = 0;
    let nextWorkspaceUsed = 0;
    let previousUserUsed = 0;
    let nextUserUsed = 0;
    let workspaceQuota = 0;
    let userQuota = 0;
    let promotedFileDeleted = false;
    let quotaNotificationUserId: string | null = null;

    await this.fileRepository.manager.transaction(async (manager) => {
      const versionRepository = manager.getRepository(FileVersionEntity);
      const fileRepository = manager.getRepository(FileEntity);
      const workspaceRepository = manager.getRepository(WorkspaceEntity);
      const currentFile = await fileRepository.findOne({ where: { id: file.id, workspaceId } });
      if (!currentFile) {
        throw new Error('Antivirus clean promotion target file no longer exists.');
      }

      if (!alreadyPromoted) {
        await versionRepository.update({ fileId: file.id, isCurrent: true }, { isCurrent: false });
      }

      version.storageKey = finalStorageKey;
      version.isCurrent = true;
      await versionRepository.save(version);

      await fileRepository.update(
        { id: currentFile.id, workspaceId },
        {
          antivirusScanStatus: AntivirusScanStatus.CLEAN,
          antivirusScanResult: sanitizeScanResult(result),
          antivirusScanEngine: 'clamav',
          antivirusScannedAt: new Date(),
          quarantineStorageKey: null,
          currentVersionId: version.id,
          mimeType: job.data.mimeType,
          extension: path.extname(job.data.fileName).replace('.', '').toLowerCase(),
          sizeBytes: version.sizeBytes,
          ...(userId ? { updatedBy: userId } : {}),
        },
      );
      const promotedFile = await fileRepository.findOne({
        where: { id: currentFile.id, workspaceId },
      });
      promotedFileDeleted = promotedFile?.isDeleted ?? false;

      if (!alreadyPromoted) {
        const workspace = await workspaceRepository.findOne({ where: { id: workspaceId } });
        if (workspace) {
          previousWorkspaceUsed = Number(workspace.storageUsedBytes);
          workspaceQuota = workspace.quotaLimitBytes ? Number(workspace.quotaLimitBytes) : 0;
          nextWorkspaceUsed = previousWorkspaceUsed + Number(version.sizeBytes);
          workspace.storageUsedBytes = String(nextWorkspaceUsed);
          await workspaceRepository.save(workspace);
        }
        if (workspace?.createdBy) {
          quotaNotificationUserId = workspace.createdBy;
          const pool = await this.storagePoolsService.getOrCreatePersonalPool(
            workspace.createdBy,
            manager,
          );
          previousUserUsed = Number(pool.usedBytes);
          userQuota = Number(pool.quotaBytes);
          nextUserUsed = previousUserUsed + Number(version.sizeBytes);
          await this.storagePoolsService.increasePersonalUsage(
            workspace.createdBy,
            Number(version.sizeBytes),
            manager,
          );
        }
      }
    });

    if (!alreadyPromoted) {
      await this.emitQuotaWarnings({
        userId: quotaNotificationUserId,
        workspaceId,
        previousWorkspaceUsed,
        nextWorkspaceUsed,
        workspaceQuota,
        previousUserUsed,
        nextUserUsed,
        userQuota,
      });
    }
    await this.releaseReservation(job.data.tempStorageKey, StorageReservationStatus.PROMOTED);

    if (!promotedFileDeleted) {
      await this.enqueueFileProcessingJobs({
        workspaceId,
        fileId: file.id,
        versionId,
        storageKey: finalStorageKey,
        fileName: job.data.fileName,
        mimeType: job.data.mimeType,
      });
    }

    dbJob.status = JobStatus.COMPLETED;
    dbJob.progress = 100;
    dbJob.error = null;
    await this.jobRepository.save(dbJob);
    await job.updateProgress(100);

    await this.auditService.log({
      workspaceId,
      userId: userId ?? null,
      action: 'security.antivirus.clean',
      resourceType: 'file',
      resourceId: file.id,
      details: {
        versionId,
        scanEngine: 'clamav',
        scanResult: file.antivirusScanResult,
        finalStorageKey,
      },
    });
  }

  private async completeDeferredFinalScan(params: {
    job: Job<QueuePayload>;
    dbJob: JobEntity;
    file: FileEntity;
    version: FileVersionEntity;
    workspaceId: string;
    versionId: string;
    finalStorageKey: string;
    userId?: string;
    result: string;
  }): Promise<void> {
    const { job, dbJob, file, version, workspaceId, versionId, finalStorageKey, userId, result } =
      params;
    await this.fileRepository.update(
      { id: file.id, workspaceId },
      {
        antivirusScanStatus: AntivirusScanStatus.CLEAN,
        antivirusScanResult: sanitizeScanResult(result),
        antivirusScanEngine: 'clamav',
        antivirusScannedAt: new Date(),
        quarantineStorageKey: null,
      },
    );
    const currentFile = await this.fileRepository.findOne({ where: { id: file.id, workspaceId } });

    if (!currentFile?.isDeleted) {
      await this.enqueueFileProcessingJobs({
        workspaceId,
        fileId: file.id,
        versionId,
        storageKey: finalStorageKey,
        fileName: job.data.fileName,
        mimeType: version.mimeType || job.data.mimeType,
      });
    }

    dbJob.status = JobStatus.COMPLETED;
    dbJob.progress = 100;
    dbJob.error = null;
    await this.jobRepository.save(dbJob);
    await job.updateProgress(100);

    await this.auditService.log({
      workspaceId,
      userId: userId ?? null,
      action: 'security.antivirus.clean',
      resourceType: 'file',
      resourceId: file.id,
      details: {
        versionId,
        scanEngine: 'clamav',
        scanResult: result,
        finalStorageKey,
        deferred: true,
      },
    });
  }

  private async rejectDeferredFinalScan(params: {
    job: Job<QueuePayload>;
    dbJob: JobEntity;
    file: FileEntity;
    version: FileVersionEntity;
    workspaceId: string;
    versionId: string;
    finalStorageKey: string;
    userId?: string;
    result: { engine: string; result: string; clean: boolean };
  }): Promise<void> {
    const { job, dbJob, file, version, workspaceId, versionId, finalStorageKey, userId, result } =
      params;
    const quarantineStorageKey = `${workspaceId}/${randomUUID()}-${path.basename(finalStorageKey)}`;
    await this.storageService.moveObjectToQuarantine(finalStorageKey, quarantineStorageKey);

    let restoredPreviousVersionId: string | null = null;
    const rejectedBytes = Number(version.sizeBytes);

    await this.fileRepository.manager.transaction(async (manager) => {
      const versionRepository = manager.getRepository(FileVersionEntity);
      const fileRepository = manager.getRepository(FileEntity);
      const workspaceRepository = manager.getRepository(WorkspaceEntity);
      const currentFile = await fileRepository.findOne({ where: { id: file.id, workspaceId } });
      if (!currentFile) {
        return;
      }

      const previousVersion = job.data.previousVersionId
        ? await versionRepository.findOne({
            where: { id: job.data.previousVersionId, fileId: file.id },
          })
        : null;

      if (previousVersion && previousVersion.id !== version.id) {
        await versionRepository.update({ fileId: file.id, isCurrent: true }, { isCurrent: false });
        previousVersion.isCurrent = true;
        await versionRepository.save(previousVersion);
        await versionRepository.delete({ id: version.id, fileId: file.id });
        restoredPreviousVersionId = previousVersion.id;
        await fileRepository.update(
          { id: currentFile.id, workspaceId },
          {
            antivirusScanStatus: AntivirusScanStatus.CLEAN,
            antivirusScanResult: `Deferred antivirus scan rejected the uploaded version: ${sanitizeScanResult(result.result)}. Previous clean version restored.`,
            antivirusScanEngine: result.engine,
            antivirusScannedAt: new Date(),
            quarantineStorageKey: null,
            currentVersionId: previousVersion.id,
            mimeType: previousVersion.mimeType,
            sizeBytes: previousVersion.sizeBytes,
            ...(userId ? { updatedBy: userId } : {}),
          },
        );
      } else {
        await fileRepository.update(
          { id: currentFile.id, workspaceId },
          {
            antivirusScanStatus: AntivirusScanStatus.INFECTED,
            antivirusScanResult: sanitizeScanResult(result.result),
            antivirusScanEngine: result.engine,
            antivirusScannedAt: new Date(),
            quarantineStorageKey,
          },
        );
      }

      const workspace = await workspaceRepository.findOne({ where: { id: workspaceId } });
      if (workspace) {
        workspace.storageUsedBytes = String(
          Math.max(0, Number(workspace.storageUsedBytes) - rejectedBytes),
        );
        await workspaceRepository.save(workspace);
        if (workspace.createdBy) {
          await this.storagePoolsService.decreasePersonalUsage(
            workspace.createdBy,
            rejectedBytes,
            manager,
          );
        }
      }
    });

    dbJob.status = JobStatus.COMPLETED;
    dbJob.progress = 100;
    await this.jobRepository.save(dbJob);
    await job.updateProgress(100);

    await this.auditService.log({
      workspaceId,
      userId: userId ?? null,
      action: 'security.antivirus.block',
      resourceType: 'file',
      resourceId: file.id,
      details: {
        versionId,
        scanEngine: result.engine,
        scanResult: result.result,
        quarantineStorageKey,
        deferred: true,
        restoredPreviousVersionId,
      },
    });

    if (file.createdBy) {
      await this.notificationsService.create({
        userId: file.createdBy,
        type: 'security.antivirus.blocked',
        title: 'File blocked by antivirus scan',
        message: `Your file "${job.data.fileName}" was blocked by antivirus scan: ${sanitizeScanResult(result.result)}`,
        data: {
          fileId: file.id,
          workspaceId,
          scanResult: result.result,
          quarantineStorageKey,
        },
      });
    }
  }

  private async processAntivirusScan(job: Job<QueuePayload>, dbJob: JobEntity): Promise<void> {
    const { tempStorageKey, finalStorageKey, fileId, versionId, workspaceId, userId } = job.data;
    const scanSource = job.data.scanSource ?? 'temp';
    if (!finalStorageKey || (scanSource === 'temp' && !tempStorageKey)) {
      throw new Error('Antivirus job is missing required storage keys.');
    }

    const file = await this.fileRepository.findOne({ where: { id: fileId, workspaceId } });
    const version = await this.versionRepository.findOne({ where: { id: versionId, fileId } });
    if (!file || !version) {
      throw new Error('Antivirus job target file/version not found.');
    }

    if (scanSource === 'final') {
      const scanStorageKey = job.data.storageKey ?? finalStorageKey;
      await this.storageService.headObject(scanStorageKey);
      const scanTotalBytes = job.data.sizeBytes ?? Number(version.sizeBytes);
      let lastScanProgress = 15;
      await job.updateProgress(lastScanProgress);
      const result = await this.scanFinalObjectWithClamAv(scanStorageKey, {
        sizeBytes: scanTotalBytes,
        onProgress: async (scannedBytes, totalBytes) => {
          if (totalBytes <= 0) {
            return;
          }
          const nextProgress = Math.min(69, 15 + Math.floor((scannedBytes / totalBytes) * 54));
          if (nextProgress > lastScanProgress) {
            lastScanProgress = nextProgress;
            await job.updateProgress(nextProgress);
          }
        },
      });
      await job.updateProgress(70);

      if (!result.clean) {
        await this.rejectDeferredFinalScan({
          job,
          dbJob,
          file,
          version,
          workspaceId,
          versionId,
          finalStorageKey: scanStorageKey,
          userId,
          result,
        });
        return;
      }

      await this.completeDeferredFinalScan({
        job,
        dbJob,
        file,
        version,
        workspaceId,
        versionId,
        finalStorageKey: scanStorageKey,
        userId,
        result: result.result,
      });
      return;
    }

    const tempScanStorageKey = tempStorageKey;
    if (!tempScanStorageKey) {
      throw new Error('Antivirus temp scan is missing the temp storage key.');
    }

    if (
      [
        AntivirusScanStatus.PENDING,
        AntivirusScanStatus.ERROR,
        AntivirusScanStatus.TIMEOUT,
      ].includes(file.antivirusScanStatus)
    ) {
      file.antivirusScanStatus = AntivirusScanStatus.SCANNING;
      file.antivirusScanResult = 'Antivirus scan is running.';
      file.antivirusScanEngine = 'clamav';
      file.antivirusScannedAt = null;
      await this.fileRepository.save(file);
    }

    if (version.storageKey === finalStorageKey) {
      await this.storageService.headObject(finalStorageKey);
      await this.completePromotedCleanScan({
        job,
        dbJob,
        file,
        version,
        workspaceId,
        versionId,
        finalStorageKey,
        userId,
        result:
          file.antivirusScanResult && /\bOK\b/.test(file.antivirusScanResult)
            ? file.antivirusScanResult
            : 'Recovered clean scan after final storage promotion.',
      });
      return;
    }

    const tempObject = await this.storageService.headTempObject(tempScanStorageKey);
    const scanTotalBytes = job.data.sizeBytes ?? tempObject.size;
    let lastScanProgress = 15;
    await job.updateProgress(lastScanProgress);
    const result = await this.scanTempObjectWithClamAv(tempScanStorageKey, {
      sizeBytes: scanTotalBytes,
      onProgress: async (scannedBytes, totalBytes) => {
        if (totalBytes <= 0) {
          return;
        }
        const nextProgress = Math.min(69, 15 + Math.floor((scannedBytes / totalBytes) * 54));
        if (nextProgress > lastScanProgress) {
          lastScanProgress = nextProgress;
          await job.updateProgress(nextProgress);
        }
      },
    });
    await job.updateProgress(70);

    if (!result.clean) {
      const quarantineStorageKey = `${workspaceId}/${randomUUID()}-${path.basename(tempScanStorageKey)}`;
      await this.storageService.moveTempObjectToQuarantine(
        tempScanStorageKey,
        quarantineStorageKey,
      );
      const rejectedCandidateForExistingCleanFile = Boolean(
        file.currentVersionId && file.currentVersionId !== version.id,
      );

      if (rejectedCandidateForExistingCleanFile) {
        await this.versionRepository.delete({ id: version.id, fileId: file.id });
      } else {
        file.antivirusScanStatus = AntivirusScanStatus.INFECTED;
        file.antivirusScanResult = sanitizeScanResult(result.result);
        file.antivirusScanEngine = result.engine;
        file.antivirusScannedAt = new Date();
        file.quarantineStorageKey = quarantineStorageKey;
        await this.fileRepository.save(file);
      }
      await this.releaseReservation(tempScanStorageKey, StorageReservationStatus.REJECTED);

      dbJob.status = JobStatus.COMPLETED;
      dbJob.progress = 100;
      await this.jobRepository.save(dbJob);
      await job.updateProgress(100);

      await this.auditService.log({
        workspaceId,
        userId: userId ?? null,
        action: 'security.antivirus.block',
        resourceType: 'file',
        resourceId: file.id,
        details: {
          versionId,
          scanEngine: result.engine,
          scanResult: result.result,
          quarantineStorageKey,
        },
      });

      if (file.createdBy) {
        await this.notificationsService.create({
          userId: file.createdBy,
          type: 'security.antivirus.blocked',
          title: 'File blocked by antivirus scan',
          message: `Your file "${job.data.fileName}" was blocked by antivirus scan: ${sanitizeScanResult(result.result)}`,
          data: {
            fileId: file.id,
            workspaceId,
            scanResult: result.result,
            quarantineStorageKey,
          },
        });
      }
      return;
    }

    await this.storageService.promoteTempObject(tempScanStorageKey, finalStorageKey);
    await this.completePromotedCleanScan({
      job,
      dbJob,
      file,
      version,
      workspaceId,
      versionId,
      finalStorageKey,
      userId,
      result: result.result,
    });
  }

  private isOcrCandidate(extension: string, mimeType: string): boolean {
    return (
      mimeType === 'application/pdf' ||
      ['pdf', 'png', 'jpg', 'jpeg', 'tif', 'tiff', 'webp', 'bmp'].includes(extension)
    );
  }

  private async enqueueFileProcessingJobs(params: {
    workspaceId: string;
    fileId: string;
    versionId: string;
    storageKey: string;
    fileName: string;
    mimeType: string;
  }): Promise<void> {
    const extension = params.fileName.split('.').pop()?.toLowerCase();
    const capabilities = resolveFileCapabilities({
      fileName: params.fileName,
      mimeType: params.mimeType,
    });
    const types = [
      JobType.METADATA,
      ...(this.isOcrCandidate(extension ?? '', params.mimeType) ? [JobType.OCR] : []),
      ...(capabilities.conversionSupported && capabilities.conversionEngine === 'ifc-xkt'
        ? [JobType.MODEL_CONVERSION]
        : []),
    ];

    const createdJobs: JobEntity[] = [];
    for (const type of types) {
      const entity = this.jobRepository.create({
        workspaceId: params.workspaceId,
        fileId: params.fileId,
        type,
        status: JobStatus.PENDING,
        maxRetries: 3,
        progress: 0,
      });
      createdJobs.push(entity);
    }

    await this.jobRepository.save(createdJobs);
    this.logger.log(
      `Enqueued ${createdJobs.length} processing jobs for file ${params.fileId}`,
    );
  }
}
