import { BadRequestException, Inject, Injectable, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue, Worker, Job, QueueEvents, UnrecoverableError } from 'bullmq';
import { In, Repository } from 'typeorm';
import Redis from 'ioredis';
import { createRedisConnection } from '@common/redis-connection';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Socket } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { inflateRawSync } from 'node:zlib';
import { JobEntity } from '@entities/job.entity';
import { AntivirusScanStatus, JobStatus, JobType, StorageReservationStatus } from '@entities/enums';
import { FileMetadataEntity } from '@entities/file-metadata.entity';
import { FileEntity } from '@entities/file.entity';
import { isAvailableAntivirusScanStatus } from '@modules/files/upload-antivirus-policy';
import { FileVersionEntity } from '@entities/file-version.entity';
import { WorkspaceEntity } from '@entities/workspace.entity';
import { StorageReservationEntity } from '@entities/storage-reservation.entity';
import { StorageService } from '@modules/storage/storage.service';
import { AuditService } from '@modules/audit/audit.service';
import { NotificationsService } from '@modules/notifications/notifications.service';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import { EVENT_PUBLISHER_PORT, type EventPublisherPort, type JobDispatchPort } from '@platform/ports';
import { createFileAvailabilityEvents } from '@platform/events/file-availability-events';
import { ScanStorageTransferService } from './scan-storage-transfer.service';
import {
  resolveFileCapabilities,
  technicalModelExtensions,
} from '@modules/files/file-capabilities';

const execFileAsync = promisify(execFile);
const requireFromJobsService = createRequire(__filename);

function killProcess(child: import('node:child_process').ChildProcess | null): void {
  if (child && !child.killed) {
    try {
      child.kill();
    } catch {
      /* ignore */
    }
  }
}

function appendBoundedLog(current: string, chunk: Buffer, maxLength = 128 * 1024): string {
  const next = current + chunk.toString();
  return next.length > maxLength ? next.slice(-maxLength) : next;
}

function isWebIfcWasmAbort(value: string): boolean {
  return /Aborted\(\)\. Build with -sASSERTIONS|WebAssembly\.RuntimeError: Aborted/i.test(value);
}

function describeIfcConversionFailure(rawError: string, webIfcErrorLines: string[]): string {
  const cleanRawError = rawError.replace(/\0/g, '').trim();
  if (!isWebIfcWasmAbort(cleanRawError)) {
    return cleanRawError;
  }

  const lastWebIfcError = webIfcErrorLines.at(-1)?.replace(/\0/g, '').trim();
  return [
    'web-ifc aborted while generating IFC geometry.',
    lastWebIfcError ? `Last web-ifc geometry error: ${lastWebIfcError}` : null,
    'This usually means the IFC contains geometry that web-ifc cannot triangulate or exceeds its Wasm geometry limits.',
  ]
    .filter(Boolean)
    .join(' ');
}

type IfcSchemaInfo = {
  raw: string;
  family: 'IFC2X3' | 'IFC4' | 'IFC4X1' | 'IFC4X2' | 'IFC4X3' | 'UNKNOWN';
  supported: boolean;
};

function detectIfcSchemaFromText(value: string): IfcSchemaInfo | null {
  const match = value.match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i);
  if (!match?.[1]) {
    return null;
  }

  const raw = match[1].trim().toUpperCase();
  const family = raw.startsWith('IFC2X3')
    ? 'IFC2X3'
    : raw.startsWith('IFC4X1')
      ? 'IFC4X1'
      : raw.startsWith('IFC4X2')
        ? 'IFC4X2'
        : raw.startsWith('IFC4X3')
          ? 'IFC4X3'
          : raw.startsWith('IFC4')
            ? 'IFC4'
            : 'UNKNOWN';

  return {
    raw,
    family,
    supported: family !== 'UNKNOWN',
  };
}

type QueuePayload = {
  internalJobId: string;
  workspaceId: string;
  fileId: string;
  versionId: string;
  storageKey?: string;
  tempStorageKey?: string;
  reservationKey?: string;
  finalStorageKey?: string;
  fileName: string;
  mimeType: string;
  userId?: string;
  sizeBytes?: number;
  checksum?: string | null;
  scanSource?: 'temp' | 'final';
  previousVersionId?: string | null;
};

type ArchiveEntry = {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
};

export function doesUploadedChecksumMatch(expected: string | null | undefined, actual: string): boolean {
  return !expected || expected.toLowerCase() === actual;
}

function sanitizeScanResult(value: string): string {
  return value.replace(/\0/g, '').trim();
}

function isClamAvLimitResponse(value: string): boolean {
  return /INSTREAM.*size limit|size limit reached|Heuristics\.Limits\.Exceeded|Max(File|Scan)Size/i.test(
    value,
  );
}

@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy, JobDispatchPort {
  private queue!: Queue<QueuePayload>;
  private antivirusQueue!: Queue<QueuePayload>;
  private antivirusLargeQueue!: Queue<QueuePayload>;
  private queueEvents: QueueEvents[] = [];
  private workers: Worker<QueuePayload>[] = [];
  private connection!: Redis;
  private workerHeartbeat: NodeJS.Timeout | null = null;

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(JobEntity)
    private readonly jobRepository: Repository<JobEntity>,
    @InjectRepository(FileMetadataEntity)
    private readonly metadataRepository: Repository<FileMetadataEntity>,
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
    @Inject(EVENT_PUBLISHER_PORT)
    private readonly eventPublisher: EventPublisherPort,
    @Optional() private readonly transfers?: ScanStorageTransferService,
  ) {}

  private async mergeVersionMetadataSnapshot(input: {
    versionId: string;
    extractedText?: string;
    documentMetadata?: Record<string, unknown>;
  }): Promise<void> {
    const version = await this.versionRepository.findOne({ where: { id: input.versionId } });
    if (!version) return;

    const snapshot = {
      ...(version.metadataSnapshot ?? {}),
      ...(input.documentMetadata ? { documentMetadata: input.documentMetadata } : {}),
      ...(input.extractedText !== undefined
        ? {
            extractedText: input.extractedText,
            extractedTextLength: input.extractedText.length,
            extractedTextSnapshotAt: new Date().toISOString(),
          }
        : {}),
    };
    version.metadataSnapshot = snapshot;
    await this.versionRepository.save(version);
  }

  async onModuleInit(): Promise<void> {
    this.connection = createRedisConnection(this.configService.getOrThrow<string>('app.redisUrl'), {
      maxRetriesPerRequest: null,
      retryStrategy: (times: number) => {
        if (times > 20) return null;
        return Math.min(times * 200, 5000);
      },
    });

    this.queue = new Queue<QueuePayload>('dms-jobs', {
      connection: this.connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: true,
        removeOnFail: { age: 86400, count: 1000 },
      },
    });
    this.antivirusQueue = new Queue<QueuePayload>('dms-antivirus', {
      connection: this.connection,
      defaultJobOptions: {
        attempts: this.configService.get<number>('app.antivirusMaxRetries') ?? 3,
        backoff: {
          type: 'exponential',
          delay: this.configService.get<number>('app.antivirusRetryDelayMs') ?? 60000,
        },
        removeOnComplete: true,
        removeOnFail: { age: 86400, count: 1000 },
      },
    });
    this.antivirusLargeQueue = new Queue<QueuePayload>('dms-antivirus-large', {
      connection: this.connection,
      defaultJobOptions: {
        attempts: this.configService.get<number>('app.antivirusMaxRetries') ?? 3,
        backoff: {
          type: 'exponential',
          delay: this.configService.get<number>('app.antivirusRetryDelayMs') ?? 60000,
        },
        removeOnComplete: true,
        removeOnFail: { age: 86400, count: 1000 },
      },
    });

    const workerEnabled = this.configService.get<boolean>('app.jobWorkerEnabled') === true;
    if (!workerEnabled) {
      return;
    }

    this.attachQueueEvents(this.queue, 'dms-jobs');
    this.attachQueueEvents(this.antivirusQueue, 'dms-antivirus');
    this.attachQueueEvents(this.antivirusLargeQueue, 'dms-antivirus-large');

    this.workers.push(
      new Worker<QueuePayload>('dms-jobs', (job: Job<QueuePayload>) => this.processQueueJob(job), {
        connection: this.connection,
        concurrency: this.configService.get<number>('app.jobWorkerConcurrency') ?? 4,
        lockDuration: 600_000,
        stalledInterval: 300_000,
      }),
    );

    const antivirusNormalConcurrency =
      this.configService.get<number>('app.antivirusNormalQueueConcurrency') ?? 3;
    const antivirusTimeout = this.configService.get<number>('app.clamavTimeoutMs') ?? 300_000;
    this.workers.push(
      new Worker<QueuePayload>(
        'dms-antivirus',
        (job: Job<QueuePayload>) => this.processQueueJob(job),
        {
          connection: this.connection,
          concurrency: antivirusNormalConcurrency,
          lockDuration: Math.max(antivirusTimeout + 60_000, 120_000),
        },
      ),
    );

    const largeTimeout = this.configService.get<number>('app.clamavLargeTimeoutMs') ?? 600_000;
    this.workers.push(
      new Worker<QueuePayload>(
        'dms-antivirus-large',
        (job: Job<QueuePayload>) => this.processQueueJob(job),
        {
          connection: this.connection,
          concurrency: this.configService.get<number>('app.antivirusLargeQueueConcurrency') ?? 1,
          lockDuration: Math.max(largeTimeout + 60_000, 120_000),
        },
      ),
    );

    await this.writeWorkerHeartbeat();
    this.workerHeartbeat = setInterval(() => {
      void this.writeWorkerHeartbeat().catch(() => undefined);
    }, 5000);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.workerHeartbeat) {
      clearInterval(this.workerHeartbeat);
      this.workerHeartbeat = null;
    }
    await Promise.all(this.workers.map((worker) => worker.close()));
    await Promise.all(this.queueEvents.map((events) => events.close()));
    await this.antivirusLargeQueue?.close();
    await this.antivirusQueue?.close();
    await this.queue?.close();
    await this.connection?.quit();
  }

  private async writeWorkerHeartbeat(): Promise<void> {
    await this.connection.set('dms:worker:heartbeat', new Date().toISOString(), 'PX', 15000);
    const instance = process.env.HOSTNAME ?? process.env.COMPUTERNAME ?? String(process.pid);
    await this.connection.set(`dms:worker:heartbeat:${instance}`, new Date().toISOString(), 'PX', 15000);
  }

  private attachQueueEvents(queue: Queue<QueuePayload>, queueName: string): void {
    const queueEvents = new QueueEvents(queueName, {
      connection: this.connection,
    });
    this.queueEvents.push(queueEvents);

    queueEvents.on('failed', async ({ jobId, failedReason }) => {
      if (!jobId) {
        return;
      }

      const entity = await this.jobRepository.findOne({ where: { queueJobId: jobId } });
      if (!entity) {
        return;
      }

      const queueJob = await queue.getJob(jobId);
      const attemptsMade = queueJob?.attemptsMade ?? entity.attempts;
      const queueState = await queueJob?.getState();
      entity.attempts = attemptsMade;
      entity.status =
        queueState === 'failed' || attemptsMade >= entity.maxRetries
          ? JobStatus.FAILED
          : JobStatus.RETRYING;
      entity.error = failedReason;
      await this.jobRepository.save(entity);

      if (
        entity.type === JobType.ANTIVIRUS_SCAN &&
        entity.status === JobStatus.FAILED &&
        entity.fileId
      ) {
        const file = await this.fileRepository.findOne({ where: { id: entity.fileId } });
        const versionId = queueJob?.data.versionId;
        await this.releaseReservation(
          queueJob?.data.tempStorageKey,
          StorageReservationStatus.FAILED,
        );
        if (file && versionId && file.currentVersionId && file.currentVersionId !== versionId) {
          const preserveTransfer = this.transfers && await this.transfers.isPrepared(entity.id);
          if (!preserveTransfer) await this.versionRepository.delete({ id: versionId, fileId: file.id });
          if (!preserveTransfer && queueJob?.data.tempStorageKey) {
            await this.storageService
              .scheduleObjectCleanup('temp', queueJob.data.tempStorageKey);
          }
        } else if (
          file &&
          [AntivirusScanStatus.PENDING, AntivirusScanStatus.SCANNING].includes(
            file.antivirusScanStatus,
          )
        ) {
          file.antivirusScanStatus = /timed?\s*out|timeout/i.test(failedReason)
            ? AntivirusScanStatus.TIMEOUT
            : AntivirusScanStatus.ERROR;
          file.antivirusScanResult = failedReason;
          file.antivirusScanEngine = 'clamav';
          file.antivirusScannedAt = new Date();
          await this.fileRepository.save(file);
        } else if (
          file &&
          queueJob?.data.scanSource === 'final' &&
          file.antivirusScanStatus === AntivirusScanStatus.DEFERRED
        ) {
          file.antivirusScanStatus = /timed?\s*out|timeout/i.test(failedReason)
            ? AntivirusScanStatus.TIMEOUT
            : AntivirusScanStatus.ERROR;
          file.antivirusScanResult = failedReason;
          file.antivirusScanEngine = 'clamav';
          file.antivirusScannedAt = new Date();
          await this.fileRepository.save(file);
        }
        if (file) {
          await this.auditService.log({
            workspaceId: entity.workspaceId,
            userId: queueJob?.data.userId ?? null,
            action: 'security.antivirus.error',
            resourceType: 'file',
            resourceId: file.id,
            details: {
              versionId,
              queueName,
              attemptsMade,
              failedReason,
              tempStorageKey: queueJob?.data.tempStorageKey,
            },
          });
        }
      }
    });

    queueEvents.on('progress', async ({ jobId, data }) => {
      if (!jobId) {
        return;
      }
      const entity = await this.jobRepository.findOne({ where: { queueJobId: jobId } });
      if (!entity) {
        return;
      }
      entity.progress = typeof data === 'number' ? data : 0;
      await this.jobRepository.save(entity);
    });

    queueEvents.on('completed', async ({ jobId }) => {
      if (!jobId) {
        return;
      }
      const entity = await this.jobRepository.findOne({ where: { queueJobId: jobId } });
      if (!entity) {
        return;
      }
      entity.status = JobStatus.COMPLETED;
      entity.progress = 100;
      await this.jobRepository.save(entity);
    });
  }

  private async assertProcessingSource(input: { fileId: string; workspaceId: string; versionId?: string; storageKey?: string }): Promise<void> {
    const file = await this.fileRepository.findOne({ where: { id: input.fileId, workspaceId: input.workspaceId } });
    const version = input.versionId ? await this.versionRepository.findOne({ where: { id: input.versionId, fileId: input.fileId } }) : null;
    if (!file || file.isDeleted || file.purgeRequestedAt || !isAvailableAntivirusScanStatus(file.antivirusScanStatus) || !version || version.retentionRequestedAt || version.quotaReleasedAt || version.storageKey.startsWith('staging/') || version.storageKey !== input.storageKey) {
      throw new UnrecoverableError('Processing source is unavailable, pending deletion, or has not passed antivirus scanning.');
    }
  }

  private async processQueueJob(job: Job<QueuePayload>): Promise<void> {
    const dbJob = await this.jobRepository.findOne({ where: { id: job.data.internalJobId } });
    if (!dbJob) {
      throw new Error('Job state not found in database');
    }

    dbJob.status = JobStatus.RUNNING;
    dbJob.attempts = job.attemptsMade;
    await this.jobRepository.save(dbJob);

    if (job.name === JobType.ANTIVIRUS_SCAN) {
      await this.processAntivirusScan(job, dbJob);
      return;
    }

    if ([JobType.METADATA, JobType.OCR, JobType.MODEL_CONVERSION].includes(job.name as JobType)) {
      await this.assertProcessingSource(job.data);
    }

    if (job.name === JobType.METADATA) {
      await this.processMetadataJob(job, dbJob);
      return;
    }

    if (job.name === JobType.OCR) {
      await this.processOcrJob(job, dbJob);
      return;
    }

    if (job.name === JobType.MODEL_CONVERSION) {
      await this.processModelConversionJob(job, dbJob);
      return;
    }

    dbJob.status = JobStatus.FAILED;
    dbJob.error = `Processor for ${job.name} is not configured on this node.`;
    await this.jobRepository.save(dbJob);
    throw new Error(dbJob.error);
  }

  private async processModelConversionJob(job: Job<QueuePayload>, dbJob: JobEntity): Promise<void> {
    if (!job.data.storageKey) {
      throw new Error('Model conversion job is missing final storage key.');
    }
    await job.updateProgress(5);
    let conversion: Awaited<ReturnType<typeof this.convertIfcToXkt>>;
    try {
      conversion = await this.convertIfcToXkt(job);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (isWebIfcWasmAbort(message)) {
        throw new UnrecoverableError(message);
      }
      throw error;
    }
    await job.updateProgress(85);
    await this.assertProcessingSource(job.data);
    const existing = await this.metadataRepository.findOne({ where: { fileId: job.data.fileId } });
    const documentMetadata = {
      ...(existing?.documentMetadata ?? {}),
      modelConversion: {
        format: 'xkt',
        sourceFormat: 'ifc',
        sourceStorageKey: job.data.storageKey,
        sourceContentType: conversion.sourceContentType,
        sourceSize: conversion.sourceSize,
        sourceSchema: conversion.sourceSchema,
        outputStorageKey: conversion.outputStorageKey,
        outputContentType: conversion.outputContentType,
        outputSize: conversion.outputSize,
        versionId: job.data.versionId,
        completedAt: new Date().toISOString(),
      },
    };

    if (existing) {
      existing.documentMetadata = documentMetadata;
      await this.metadataRepository.save(existing);
    } else {
      await this.metadataRepository.save(
        this.metadataRepository.create({
          fileId: job.data.fileId,
          customMetadata: {},
          extractedText: '',
          documentMetadata,
        }),
      );
    }

    await job.updateProgress(100);
    dbJob.status = JobStatus.COMPLETED;
    dbJob.progress = 100;
    await this.jobRepository.save(dbJob);
    await this.auditService.log({
      workspaceId: dbJob.workspaceId,
      userId: null,
      action: 'job.completed',
      resourceType: 'job',
      resourceId: dbJob.id,
      details: {
        type: dbJob.type,
        output: 'model-ready',
        outputFormat: 'xkt',
        outputSize: conversion.outputSize,
        sourceSchema: conversion.sourceSchema,
      },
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

  private async scanStorageObjectWithClamAv(options: {
    sizeBytes: number;
    streamObject: (onChunk: (chunk: Buffer) => Promise<void>) => Promise<void>;
    onProgress?: (scannedBytes: number, totalBytes: number) => Promise<void>;
  }): Promise<{ engine: string; result: string; clean: boolean; checksum: string }> {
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
        const digest = createHash('sha256');
        await options.streamObject(async (chunk) => {
          digest.update(chunk);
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

        const checksum = digest.digest('hex');
        if (/\bFOUND\b/.test(response)) {
          if (isClamAvLimitResponse(response)) {
            throw new UnrecoverableError(`ClamAV scan limit exceeded: ${response}`);
          }
          return { engine: 'clamav', result: response, clean: false, checksum };
        }
        if (/\bOK\b/.test(response)) {
          return { engine: 'clamav', result: response, clean: true, checksum };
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
  ): Promise<{ engine: string; result: string; clean: boolean; checksum: string }> {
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
  ): Promise<{ engine: string; result: string; clean: boolean; checksum: string }> {
    return this.scanStorageObjectWithClamAv({
      ...options,
      streamObject: (onChunk) => this.storageService.streamObject(storageKey, onChunk),
    });
  }

  private async rejectChecksumMismatch(params: {
    job: Job<QueuePayload>;
    dbJob: JobEntity;
    file: FileEntity;
    version: FileVersionEntity;
    workspaceId: string;
    versionId: string;
    tempStorageKey: string;
    userId?: string;
    expectedChecksum: string | null;
    actualChecksum: string;
  }): Promise<void> {
    const { job, dbJob, file, version, workspaceId, versionId, tempStorageKey, userId, expectedChecksum, actualChecksum } = params;
    if (!this.transfers) throw new Error('Durable scan transfer service is unavailable.');
    const quarantineStorageKey = await this.transfers.copy({ id: dbJob.id, workspaceId, fileId: file.id, versionId, sourceArea: 'temp', targetArea: 'quarantine', sourceKey: tempStorageKey, targetKey: `${workspaceId}/scan-${dbJob.id}`, sizeBytes: version.sizeBytes });
    if (job.data.reservationKey && job.data.reservationKey !== tempStorageKey) {
      await this.storageService.scheduleObjectCleanup('temp', job.data.reservationKey);
    }

    let restoredPreviousVersionId: string | null = null;
    await this.fileRepository.manager.transaction(async (manager) => {
      const versionRepository = manager.getRepository(FileVersionEntity);
      const fileRepository = manager.getRepository(FileEntity);
      const currentFile = await fileRepository.findOne({ where: { id: file.id, workspaceId }, lock: { mode: 'pessimistic_write' } });
      if (!currentFile || currentFile.purgeRequestedAt) throw new Error('Checksum rejection target changed.');
      await this.transfers!.committed(manager, dbJob.id);

      const previousVersion = currentFile.currentVersionId && currentFile.currentVersionId !== version.id
        ? await versionRepository.findOne({ where: { id: currentFile.currentVersionId, fileId: file.id } })
        : null;
      if (previousVersion) {
        previousVersion.isCurrent = true;
        await versionRepository.save(previousVersion);
        await versionRepository.delete({ id: version.id, fileId: file.id });
        restoredPreviousVersionId = previousVersion.id;
        await fileRepository.update({ id: currentFile.id, workspaceId }, {
          antivirusScanStatus: AntivirusScanStatus.CLEAN,
          antivirusScanResult: 'Upload rejected because content changed after checksum verification. Previous clean version restored.',
          antivirusScanEngine: 'sha256-integrity',
          antivirusScannedAt: new Date(),
          quarantineStorageKey: null,
          currentVersionId: previousVersion.id,
          mimeType: previousVersion.mimeType,
          sizeBytes: previousVersion.sizeBytes,
          ...(userId ? { updatedBy: userId } : {}),
        });
      } else {
        await fileRepository.update({ id: currentFile.id, workspaceId }, {
          antivirusScanStatus: AntivirusScanStatus.INFECTED,
          antivirusScanResult: 'Upload rejected because content changed after checksum verification.',
          antivirusScanEngine: 'sha256-integrity',
          antivirusScannedAt: new Date(),
          quarantineStorageKey,
          currentVersionId: null,
        });
      }
    });

    await this.releaseReservation(job.data.reservationKey ?? tempStorageKey, StorageReservationStatus.REJECTED);
    dbJob.status = JobStatus.COMPLETED;
    dbJob.progress = 100;
    await this.jobRepository.save(dbJob);
    await job.updateProgress(100);
    await this.auditService.log({
      workspaceId,
      userId: userId ?? null,
      action: 'security.file_checksum.mismatch',
      resourceType: 'file',
      resourceId: file.id,
      details: { versionId, expectedChecksum, actualChecksum, quarantineStorageKey, restoredPreviousVersionId },
    });
    if (file.createdBy) {
      await this.notificationsService.create({
        userId: file.createdBy,
        type: 'security.file_integrity.blocked',
        title: 'File upload failed integrity verification',
        message: `The uploaded file "${job.data.fileName}" changed after upload verification and was quarantined.`,
        data: { fileId: file.id, workspaceId, versionId },
      });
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
    let alreadyPromoted =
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
    let promotedAsCurrent = false;
    let quotaNotificationUserId: string | null = null;

    await this.fileRepository.manager.transaction(async (manager) => {
      const versionRepository = manager.getRepository(FileVersionEntity);
      const fileRepository = manager.getRepository(FileEntity);
      const workspaceRepository = manager.getRepository(WorkspaceEntity);
      const currentFile = await fileRepository.findOne({ where: { id: file.id, workspaceId }, lock: { mode: 'pessimistic_write' } });
      if (!currentFile || currentFile.purgeRequestedAt) {
        throw new Error('Antivirus clean promotion target file no longer exists.');
      }
      const lockedVersion = await versionRepository.findOne({ where: { id: version.id, fileId: file.id }, lock: { mode: 'pessimistic_write' } });
      if (!lockedVersion || lockedVersion.retentionRequestedAt || lockedVersion.quotaReleasedAt) throw new Error('Scan promotion version changed or is pending deletion.');
      const cleanEvidence = lockedVersion.metadataSnapshot?.antivirusEvidence as { status?: string } | undefined;
      alreadyPromoted = lockedVersion.storageKey === finalStorageKey && (cleanEvidence?.status === 'CLEAN' || (lockedVersion.isCurrent && currentFile.currentVersionId === lockedVersion.id && currentFile.antivirusScanStatus === AntivirusScanStatus.CLEAN));
      const priorCurrent = currentFile.currentVersionId ? await versionRepository.findOneBy({ id: currentFile.currentVersionId }) : null;
      promotedAsCurrent = !priorCurrent || priorCurrent.versionNumber <= lockedVersion.versionNumber;
      const isNewFile = !currentFile.currentVersionId;

      if (!alreadyPromoted && promotedAsCurrent) {
        await versionRepository.update({ fileId: file.id, isCurrent: true }, { isCurrent: false });
      }

      lockedVersion.storageKey = finalStorageKey;
      lockedVersion.isCurrent = promotedAsCurrent;
      lockedVersion.metadataSnapshot = { ...lockedVersion.metadataSnapshot, antivirusEvidence: { status: 'CLEAN', engine: 'clamav', checksum: lockedVersion.checksum, scannedAt: new Date().toISOString() } };
      await versionRepository.save(lockedVersion);

      if (promotedAsCurrent) await fileRepository.update(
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
          nextWorkspaceUsed = Number(BigInt(workspace.storageUsedBytes) + BigInt(version.sizeBytes));
          await workspaceRepository.createQueryBuilder().update(WorkspaceEntity).set({ storageUsedBytes: () => 'storage_used_bytes + :bytes' }).where('id = :id', { id: workspaceId, bytes: version.sizeBytes }).execute();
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
            BigInt(version.sizeBytes),
            manager,
          );
        }
        if (promotedAsCurrent) await Promise.all(
          createFileAvailabilityEvents({
            workspaceId,
            actorId: userId ?? currentFile.createdBy,
            fileId: currentFile.id,
            fileVersionId: version.id,
            folderId: currentFile.folderId,
            fileName: currentFile.name,
            versionNumber: version.versionNumber,
            mimeType: version.mimeType || job.data.mimeType,
            sizeBytes: version.sizeBytes,
            isNewFile,
          }).map((event) => this.eventPublisher.publish(event, manager)),
        );
      }
      await this.transfers?.committed(manager, dbJob.id);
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
    await this.releaseReservation(job.data.reservationKey ?? job.data.tempStorageKey, StorageReservationStatus.PROMOTED);
    if (job.data.reservationKey && job.data.tempStorageKey !== job.data.reservationKey) {
      await this.storageService.scheduleObjectCleanup('temp', job.data.reservationKey);
    }

    if (!promotedFileDeleted && promotedAsCurrent) {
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
    await this.fileRepository.manager.transaction(async manager => {
      const files = manager.getRepository(FileEntity);
      const current = await files.findOne({ where: { id: file.id, workspaceId }, lock: { mode: 'pessimistic_write' } });
      const versions = manager.getRepository(FileVersionEntity);
      const scanned = await versions.findOne({ where: { id: versionId, fileId: file.id }, lock: { mode: 'pessimistic_write' } });
      if (!current || current.purgeRequestedAt || !scanned || scanned.retentionRequestedAt || scanned.quotaReleasedAt || scanned.storageKey !== finalStorageKey) throw new UnrecoverableError('Deferred scan target changed or is pending deletion.');
      scanned.metadataSnapshot = { ...scanned.metadataSnapshot, antivirusEvidence: { status: 'CLEAN', engine: 'clamav', checksum: scanned.checksum, scannedAt: new Date().toISOString() } };
      await versions.save(scanned);
      // Scanning an older version must never clear a newer version's scan gate.
      if (current.currentVersionId === versionId) await files.update(current.id, { antivirusScanStatus: AntivirusScanStatus.CLEAN, antivirusScanResult: sanitizeScanResult(result), antivirusScanEngine: 'clamav', antivirusScannedAt: new Date(), quarantineStorageKey: null });
      await this.auditService.log({ workspaceId, userId: userId ?? null, action: 'security.antivirus.clean.commit', resourceType: 'file_version', resourceId: versionId, details: { finalStorageKey } }, manager);
    });
    const currentFile = await this.fileRepository.findOne({ where: { id: file.id, workspaceId } });

    if (currentFile && !currentFile.isDeleted && currentFile.currentVersionId === versionId) {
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
    if (!this.transfers) throw new Error('Durable scan transfer service is unavailable.');
    let quarantineStorageKey = await this.transfers.copy({ id: dbJob.id, workspaceId, fileId: file.id, versionId, sourceArea: 'original', targetArea: 'quarantine', sourceKey: finalStorageKey, targetKey: `${workspaceId}/scan-${dbJob.id}`, sizeBytes: version.sizeBytes });

    let restoredPreviousVersionId: string | null = null;
    const rejectedBytes = BigInt(version.sizeBytes);

    await this.fileRepository.manager.transaction(async (manager) => {
      const versionRepository = manager.getRepository(FileVersionEntity);
      const fileRepository = manager.getRepository(FileEntity);
      const workspaceRepository = manager.getRepository(WorkspaceEntity);
      const currentFile = await fileRepository.findOne({ where: { id: file.id, workspaceId }, lock: { mode: 'pessimistic_write' } });
      if (!currentFile) {
        return;
      }
      if (currentFile.purgeRequestedAt) throw new UnrecoverableError('File purge is already pending.');
      const currentVersion = await versionRepository.findOne({ where: { id: versionId, fileId: file.id }, lock: { mode: 'pessimistic_write' } });
      if (!currentVersion || currentVersion.retentionRequestedAt) throw new UnrecoverableError('Scan target version is missing or pending deletion.');
      if (currentVersion.quotaReleasedAt) {
        quarantineStorageKey = currentFile.quarantineStorageKey ?? quarantineStorageKey;
        return;
      }

      const previousVersion = job.data.previousVersionId
        ? await versionRepository.findOne({
            where: { id: job.data.previousVersionId, fileId: file.id },
          })
        : null;

      const previousEvidence = previousVersion?.metadataSnapshot?.antivirusEvidence as { status?: string } | undefined;
      if (currentFile.currentVersionId !== versionId) {
        await versionRepository.update(versionId, { quotaReleasedAt: new Date() });
      } else if (previousVersion && previousVersion.id !== version.id && !previousVersion.retentionRequestedAt && !previousVersion.quotaReleasedAt && !previousVersion.storageKey.startsWith('staging/') && previousEvidence?.status === 'CLEAN') {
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
        await versionRepository.update(versionId, { quotaReleasedAt: new Date() });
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

      await this.transfers!.committed(manager, dbJob.id);
      await this.auditService.log({ workspaceId, userId: userId ?? null, action: 'security.antivirus.quarantine.commit', resourceType: 'file_version', resourceId: versionId, details: { quarantineStorageKey, restoredPreviousVersionId, deferred: true } }, manager);

      const workspace = await workspaceRepository.findOne({ where: { id: workspaceId } });
      if (workspace) {
        await workspaceRepository.createQueryBuilder().update(WorkspaceEntity)
          .set({ storageUsedBytes: () => 'GREATEST(0, storage_used_bytes - :bytes)' })
          .where('id = :id', { id: workspaceId, bytes: rejectedBytes.toString() }).execute();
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
  }

  private async processAntivirusScan(job: Job<QueuePayload>, dbJob: JobEntity): Promise<void> {
    const { tempStorageKey, finalStorageKey, fileId, versionId, workspaceId, userId } = job.data;
    const scanSource = job.data.scanSource ?? 'temp';
    if (!finalStorageKey || (scanSource === 'temp' && !tempStorageKey)) {
      throw new Error('Antivirus job is missing required storage keys.');
    }
    if (this.transfers && await this.transfers.isCommitted(dbJob.id)) {
      dbJob.status = JobStatus.COMPLETED; dbJob.progress = 100; dbJob.error = null;
      await this.jobRepository.save(dbJob); await job.updateProgress(100);
      if (await this.versionRepository.existsBy({ id: versionId, fileId, storageKey: finalStorageKey, isCurrent: true })) {
        await this.enqueueFileProcessingJobs({ workspaceId, fileId, versionId, storageKey: finalStorageKey, fileName: job.data.fileName, mimeType: job.data.mimeType });
      }
      return;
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

      if (!result.clean || !doesUploadedChecksumMatch(version.checksum, result.checksum)) {
        await this.rejectDeferredFinalScan({
          job,
          dbJob,
          file,
          version,
          workspaceId,
          versionId,
          finalStorageKey: scanStorageKey,
          userId,
          result: !doesUploadedChecksumMatch(version.checksum, result.checksum) ? { ...result, clean: false, engine: 'sha256-integrity', result: 'Final storage checksum differs from the uploaded version.' } : result,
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
      if (!this.transfers) throw new Error('Durable scan transfer service is unavailable.');
      const quarantineStorageKey = await this.transfers.copy({ id: dbJob.id, workspaceId, fileId: file.id, versionId, sourceArea: 'temp', targetArea: 'quarantine', sourceKey: tempScanStorageKey, targetKey: `${workspaceId}/scan-${dbJob.id}`, sizeBytes: version.sizeBytes });
      await this.fileRepository.manager.transaction(async manager => {
        const files = manager.getRepository(FileEntity);
        const current = await files.findOne({ where: { id: fileId, workspaceId }, lock: { mode: 'pessimistic_write' } });
        if (!current || current.purgeRequestedAt) throw new Error('Quarantine target changed.');
        if (current.currentVersionId && current.currentVersionId !== version.id) await manager.getRepository(FileVersionEntity).delete({ id: version.id, fileId: current.id });
        else await files.update(current.id, { antivirusScanStatus: AntivirusScanStatus.INFECTED, antivirusScanResult: sanitizeScanResult(result.result), antivirusScanEngine: result.engine, antivirusScannedAt: new Date(), quarantineStorageKey });
        await this.transfers!.committed(manager, dbJob.id);
        await this.auditService.log({ workspaceId, userId: userId ?? null, action: 'security.antivirus.quarantine.commit', resourceType: 'file', resourceId: file.id, details: { versionId, quarantineStorageKey } }, manager);
      });
      await this.releaseReservation(job.data.reservationKey ?? tempScanStorageKey, StorageReservationStatus.REJECTED);
      if (job.data.reservationKey && job.data.reservationKey !== tempScanStorageKey) {
        await this.storageService.scheduleObjectCleanup('temp', job.data.reservationKey);
      }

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
      return;
    }

    if (!doesUploadedChecksumMatch(version.checksum, result.checksum)) {
      await this.rejectChecksumMismatch({
        job,
        dbJob,
        file,
        version,
        workspaceId,
        versionId,
        tempStorageKey: tempScanStorageKey,
        userId,
        expectedChecksum: version.checksum,
        actualChecksum: result.checksum,
      });
      return;
    }

    if (!this.transfers) throw new Error('Durable scan transfer service is unavailable.');
    await this.transfers.copy({ id: dbJob.id, workspaceId, fileId, versionId, sourceArea: 'temp', targetArea: 'original', sourceKey: tempScanStorageKey, targetKey: finalStorageKey, sizeBytes: version.sizeBytes });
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

  private getIfcConversionOptions(fileSizeMB?: number): Record<string, unknown> {
    const splitTypes = (value?: string): string[] | undefined => {
      const types = (value ?? '')
        .split(',')
        .map((item) => item.trim().toUpperCase())
        .filter(Boolean);
      return types.length > 0 ? types : undefined;
    };

    const isLargeFile = (fileSizeMB ?? 0) > 200;

    return {
      includeTypes: splitTypes(this.configService.get<string>('app.ifcConversionIncludeTypes')),
      excludeTypes: splitTypes(this.configService.get<string>('app.ifcConversionExcludeTypes')),
      reuseGeometries:
        this.configService.get<boolean>('app.ifcConversionDisableGeometryReuse') !== true,
      minTileSize:
        this.configService.get<number>('app.ifcConversionMinTileSize') ??
        (isLargeFile ? 500 : 1000),
      includeTextures: false,
      includeNormals: false,
      maxIndicesForEdge: this.configService.get<number>('app.ifcConversionMaxIndicesForEdge') ?? 0,
      autoNormals: true,
      skipPropertySets: true,
    };
  }

  private async detectIfcSchema(
    storageKey: string,
    sizeBytes: number,
  ): Promise<IfcSchemaInfo | null> {
    const headerBytes = Math.min(Math.max(sizeBytes, 0), 1024 * 1024);
    if (headerBytes === 0) {
      return null;
    }

    const header = await this.storageService.readObjectRange(
      storageKey,
      `bytes=0-${headerBytes - 1}`,
    );
    return detectIfcSchemaFromText(header.toString('utf8'));
  }

  private getIfcConversionScript(wasmDir: string): string {
    const xeokitUrl = pathToFileURL(requireFromJobsService.resolve('@xeokit/xeokit-convert')).href;
    const webIfcUrl = pathToFileURL(requireFromJobsService.resolve('web-ifc')).href;
    const wasmDirNormalized = path.resolve(wasmDir).replace(/\\/g, '/');

    return `import { parseIFCIntoXKTModel, writeXKTModelToArrayBuffer, XKTModel } from ${JSON.stringify(xeokitUrl)};
import WebIFC from ${JSON.stringify(webIfcUrl)};
import fs from 'fs';
const originalConsoleLog = console.log.bind(console);
const originalConsoleWarn = console.warn.bind(console);
console.log = (...args) => {
  const message = args.map(String).join(' ');
  if (message.startsWith('excluding: ')) {
    return;
  }
  originalConsoleLog(...args);
};
console.warn = (...args) => {
  const message = args.map(String).join(' ');
  if (message.includes('[XKTModel.createGeometry] Geometry has too many triangles for edge calculation')) {
    return;
  }
  originalConsoleWarn(...args);
};
if (typeof globalThis.TextEncoder === 'undefined') {
  const { TextEncoder, TextDecoder } = await import('node:util');
  globalThis.TextEncoder = TextEncoder;
  globalThis.TextDecoder = TextDecoder;
}
const [, , source, output, rawOptions] = process.argv;
const options = JSON.parse(rawOptions);
const startTime = Date.now();
const log = (msg) => { process.stdout.write('[convert2xkt] ' + msg + '\\n'); };
const normalizeIfcType = (typeName) => String(typeName || '').trim().toUpperCase();
const includeTypeSet = new Set((options.includeTypes || []).map(normalizeIfcType));
const excludeTypeSet = new Set((options.excludeTypes || []).map(normalizeIfcType));
const shouldConvertIfcType = (typeName) => {
  const key = normalizeIfcType(typeName);
  if (includeTypeSet.size > 0 && !includeTypeSet.has(key)) {
    return false;
  }
  return !excludeTypeSet.has(key);
};
const emptyIfcVector = () => ({
  size: () => 0,
  get: () => undefined,
  [Symbol.iterator]: function* () {}
});
const patchWebIfcGeometryLoading = () => {
  const proto = WebIFC?.IfcAPI?.prototype;
  if (!proto || proto.__dmsFilteredGeometryPatch) {
    return;
  }
  const originalInit = proto.Init;
  const originalOpenModel = proto.OpenModel;
  const originalLoadAllGeometry = proto.LoadAllGeometry;
  const originalGetGeometry = proto.GetGeometry;
  const originalGetVertexArray = proto.GetVertexArray;
  const originalGetIndexArray = proto.GetIndexArray;
  const originalGetLineIDsWithType = proto.GetLineIDsWithType;
  proto.Init = async function(...args) {
    const result = await originalInit.apply(this, args);
    this.SetLogLevel?.(6);
    return result;
  };
  proto.OpenModel = function(data, settings) {
    return originalOpenModel.call(this, data, {
      COORDINATE_TO_ORIGIN: true,
      ...(settings || {})
    });
  };
  proto.LoadAllGeometry = function(modelID) {
    if (typeof this.StreamAllMeshesWithTypes !== 'function' || typeof this.GetAllTypesOfModel !== 'function') {
      return originalLoadAllGeometry.call(this, modelID);
    }
    const geometryCache = new Map();
    this.__dmsGeometryCache = geometryCache;
    const selectedTypes = this.GetAllTypesOfModel(modelID)
      .filter((type) => this.IsIfcElement(type.typeID))
      .filter((type) => shouldConvertIfcType(type.typeName));
    if (selectedTypes.length === 0) {
      log('Geometry type filter selected no IFC element types.');
      return emptyIfcVector();
    }
    log('Geometry type filter selected ' + selectedTypes.length + ' IFC element types: ' + selectedTypes.map((type) => type.typeName).join(', '));
    const meshes = [];
    this.StreamAllMeshesWithTypes(
      modelID,
      selectedTypes.map((type) => type.typeID),
      (mesh) => {
        const placedGeometries = mesh.geometries;
        for (let i = 0, len = placedGeometries?.size?.() || 0; i < len; i++) {
          const placedGeometry = placedGeometries.get(i);
          const geometryExpressID = placedGeometry.geometryExpressID;
          if (geometryCache.has(geometryExpressID)) {
            continue;
          }
          const geometry = originalGetGeometry.call(this, modelID, geometryExpressID);
          try {
            geometryCache.set(geometryExpressID, {
              vertexData: originalGetVertexArray.call(
                this,
                geometry.GetVertexData(),
                geometry.GetVertexDataSize()
              ),
              indexData: originalGetIndexArray.call(
                this,
                geometry.GetIndexData(),
                geometry.GetIndexDataSize()
              )
            });
          } finally {
            geometry?.delete?.();
          }
        }
        meshes.push(mesh);
      }
    );
    log('Streamed ' + meshes.length + ' filtered IFC meshes.');
    return {
      size: () => meshes.length,
      get: (index) => meshes[index],
      [Symbol.iterator]: function* () {
        yield* meshes;
      }
    };
  };
  proto.GetGeometry = function(modelID, geometryExpressID) {
    const cached = this.__dmsGeometryCache?.get?.(geometryExpressID);
    if (!cached) {
      return originalGetGeometry.call(this, modelID, geometryExpressID);
    }
    return {
      GetVertexData: () => cached.vertexData,
      GetVertexDataSize: () => cached.vertexData.length,
      GetIndexData: () => cached.indexData,
      GetIndexDataSize: () => cached.indexData.length,
      delete: () => undefined
    };
  };
  proto.GetVertexArray = function(ptr, size) {
    if (ArrayBuffer.isView(ptr)) {
      return ptr;
    }
    return originalGetVertexArray.call(this, ptr, size);
  };
  proto.GetIndexArray = function(ptr, size) {
    if (ArrayBuffer.isView(ptr)) {
      return ptr;
    }
    return originalGetIndexArray.call(this, ptr, size);
  };
  proto.GetLineIDsWithType = function(modelID, type, ...args) {
    if (type === WebIFC.IFCSPACE && !shouldConvertIfcType('IFCSPACE')) {
      return emptyIfcVector();
    }
    return originalGetLineIDsWithType.call(this, modelID, type, ...args);
  };
  proto.__dmsFilteredGeometryPatch = true;
};
try {
  log("Reading input file: " + source);
  const fileBuffer = fs.readFileSync(source);
  const sourceData = fileBuffer.buffer.slice(fileBuffer.byteOffset, fileBuffer.byteOffset + fileBuffer.byteLength);
  const sourceFileSizeBytes = sourceData.byteLength;
  const sourceFileSizeMB = (sourceFileSizeBytes / (1024 * 1024));
  log("Input file size: " + sourceFileSizeMB.toFixed(2) + " MB");
  const isLargeFile = sourceFileSizeMB > 200;
  if (isLargeFile) {
    log("Large file detected (>200 MB). Applying optimizations...");
  }
  const stats = {};
  const xktModel = new XKTModel({
    minTileSize: options.minTileSize || (isLargeFile ? 500 : 1000),
    maxIndicesForEdge: options.maxIndicesForEdge || 0
  });
  patchWebIfcGeometryLoading();
  await parseIFCIntoXKTModel({
    WebIFC,
    data: sourceData,
    xktModel,
    wasmPath: ${JSON.stringify(`${wasmDirNormalized}/`)},
    includeTypes: undefined,
    excludeTypes: undefined,
    autoNormals: true,
    stats,
    log,
    skipPropertySets: options.skipPropertySets !== false
  });
  if (options.skipPropertySets === false) {
    log("Property sets included.");
  } else {
    log("Property sets skipped (not needed for visualization).");
  }
  log("Input file parsed OK (" + stats.numGeometries + " geometries, " + stats.numTriangles + " triangles). Building XKT document...");
  xktModel.createDefaultMetaObjects();
  await xktModel.finalize();
  log("XKT document built OK. Writing to XKT file...");
  const xktArrayBuffer = writeXKTModelToArrayBuffer(xktModel, null, stats, { zip: true });
  log("Conversion time: " + ((Date.now() - startTime) / 1000).toFixed(2) + " s");
  log("Converted geometries: " + stats.numGeometries);
  log("Converted triangles: " + stats.numTriangles);
  log("Converted vertices: " + stats.numVertices);
  fs.writeFileSync(output, Buffer.from(xktArrayBuffer));
  console.log('DURATION:' + (Date.now() - startTime) + 'ms');
} catch (err) {
  console.error('CONVERSION_ERROR:' + (err.message || err));
  process.exit(1);
}
`;
  }

  private async convertIfcToXkt(job: Job<QueuePayload>): Promise<{
    sourceContentType: string | null;
    sourceSize: number;
    sourceSchema: IfcSchemaInfo | null;
    outputStorageKey: string;
    outputContentType: string;
    outputSize: number;
  }> {
    const conversionTimeoutMs =
      this.configService.get<number>('app.ifcConversionTimeoutMs') ?? 300_000;
    const workDir = path.join(os.tmpdir(), `dms-xkt-${job.data.fileId}-${randomUUID()}`);
    const sourcePath = path.join(workDir, 'source.ifc');
    const outputPath = path.join(workDir, 'model.xkt');
    const outputStorageKey = `${job.data.workspaceId}/${job.data.fileId}/${job.data.versionId}.xkt`;
    const outputContentType = 'application/octet-stream';
    const sourceStorageKey = job.data.storageKey;
    if (!sourceStorageKey) {
      throw new Error('Model conversion source storage key is missing.');
    }

    await mkdir(workDir, { recursive: true });
    let childProcess: import('node:child_process').ChildProcess | null = null;

    try {
      await job.updateProgress(10);
      const sourceMetadata = await this.storageService.headObject(sourceStorageKey);
      const fileSizeMB = sourceMetadata.size / (1024 * 1024);
      await job.log(`Source file size: ${fileSizeMB.toFixed(1)} MB`);
      const sourceSchema = await this.detectIfcSchema(sourceStorageKey, sourceMetadata.size).catch(
        () => null,
      );
      if (sourceSchema) {
        await job.log(
          `Detected IFC schema: ${sourceSchema.raw} (${sourceSchema.supported ? 'supported' : 'unknown'})`,
        );
      } else {
        await job.log('IFC schema header was not detected; conversion will continue.');
      }
      await this.storageService.writeObjectToFile(sourceStorageKey, sourcePath);

      await job.updateProgress(25);
      const converterScriptPath = path.join(workDir, 'convert-ifc.mjs');
      const wasmDir = path.dirname(requireFromJobsService.resolve('web-ifc/web-ifc.wasm'));
      await writeFile(converterScriptPath, this.getIfcConversionScript(wasmDir), 'utf8');

      const sizeBasedTimeoutMs = Math.min(Math.ceil(fileSizeMB) * 1000, 900_000);
      const effectiveTimeoutMs = Math.max(conversionTimeoutMs, sizeBasedTimeoutMs);
      await job.log(`Conversion timeout set to ${(effectiveTimeoutMs / 1000).toFixed(0)}s`);

      const abortController = new AbortController();
      const timeoutId = setTimeout(() => {
        abortController.abort();
      }, effectiveTimeoutMs);

      await job.updateProgress(30);

      const nodeMemoryMB = Math.max(4096, Math.min(Math.ceil(fileSizeMB * 8), 24576));
      await job.log(`Node old-space limit set to ${nodeMemoryMB} MB`);
      const xktBuffer = await new Promise<Buffer>((resolve, reject) => {
        const child = spawn(
          process.execPath,
          [
            `--max-old-space-size=${nodeMemoryMB}`,
            converterScriptPath,
            sourcePath,
            outputPath,
            JSON.stringify(this.getIfcConversionOptions(fileSizeMB)),
          ],
          {
            cwd: workDir,
            stdio: ['ignore', 'pipe', 'pipe'],
            signal: abortController.signal,
            windowsHide: true,
          },
        );
        childProcess = child;

        let stdout = '';
        let stderr = '';

        child.stdout.on('data', (data: Buffer) => {
          stdout = appendBoundedLog(stdout, data);
        });

        child.stderr.on('data', (data: Buffer) => {
          stderr = appendBoundedLog(stderr, data);
        });

        child.on('close', async (code) => {
          clearTimeout(timeoutId);
          if (code === 0) {
            const durationMatch = stdout.match(/DURATION:(\d+)ms/);
            if (durationMatch) {
              const durationMs = parseInt(durationMatch[1], 10);
              await job.log(`IFC conversion completed in ${durationMs}ms`);
            }
            try {
              const buffer = await readFile(outputPath);
              resolve(buffer);
            } catch {
              reject(new Error(`XKT output file not found: ${outputPath}`));
            }
          } else {
            const combinedOutput = stdout + '\n' + stderr;
            const logLines = combinedOutput
              .split('\n')
              .filter((l) => l.includes('[convert2xkt]') || l.includes('[WEB-IFC][error]'));
            for (const line of logLines.slice(-30)) {
              await job.log(line);
            }
            const webIfcErrorLines = combinedOutput
              .split('\n')
              .filter((l) => l.includes('[WEB-IFC][error]'));
            const errorLines = combinedOutput
              .split('\n')
              .filter(
                (l) =>
                  l.includes('CONVERSION_ERROR:') ||
                  l.includes('[ERROR]') ||
                  l.includes('[convert2xkt] [ERROR]') ||
                  l.includes('Aborted(). Build with -sASSERTIONS') ||
                  l.includes('WebAssembly.RuntimeError: Aborted'),
              );
            const rawErrorMsg =
              errorLines.length > 0
                ? errorLines.join('; ').replace(/CONVERSION_ERROR:/g, '')
                : `Conversion process exited with code ${code}`;
            const errorMsg = describeIfcConversionFailure(rawErrorMsg, webIfcErrorLines);
            reject(new Error(errorMsg));
          }
        });

        child.on('error', (err) => {
          clearTimeout(timeoutId);
          if (err.name === 'AbortError') {
            reject(new Error(`IFC conversion timed out after ${effectiveTimeoutMs / 1000}s`));
          } else {
            reject(err);
          }
        });
      });

      await job.updateProgress(80);
      await this.storageService.putProcessedObject(outputStorageKey, xktBuffer, outputContentType);

      return {
        sourceContentType: sourceMetadata.contentType,
        sourceSize: sourceMetadata.size,
        sourceSchema,
        outputStorageKey,
        outputContentType,
        outputSize: xktBuffer.byteLength,
      };
    } catch (error) {
      killProcess(childProcess);
      throw error;
    } finally {
      killProcess(childProcess);
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private isTextExtractable(extension: string, mimeType: string): boolean {
    return (
      mimeType.startsWith('text/') ||
      [
        'txt',
        'md',
        'csv',
        'json',
        'xml',
        'yaml',
        'yml',
        'log',
        'html',
        'css',
        'js',
        'ts',
        'tsx',
      ].includes(extension)
    );
  }

  private isArchive(extension: string): boolean {
    return ['zip', 'jar', 'war', 'ear'].includes(extension);
  }

  private isOfficeTextExtractable(extension: string): boolean {
    return ['docx', 'pptx', 'xlsx', 'odt', 'odp', 'ods'].includes(extension);
  }

  private isCadOrModel(extension: string): boolean {
    return technicalModelExtensions.has(extension);
  }

  private isOcrCandidate(extension: string, mimeType: string): boolean {
    return (
      mimeType === 'application/pdf' ||
      ['pdf', 'png', 'jpg', 'jpeg', 'tif', 'tiff', 'webp', 'bmp'].includes(extension)
    );
  }

  private isPdfDocument(extension: string, mimeType: string): boolean {
    return extension === 'pdf' || mimeType === 'application/pdf';
  }

  private async extractPdfTextViaPdftotext(storageKey: string, fileId: string): Promise<string> {
    const workDir = path.join(os.tmpdir(), `dms-pdf-text-${fileId}-${randomUUID()}`);
    await mkdir(workDir, { recursive: true });
    const sourcePath = path.join(workDir, 'source.pdf');
    try {
      await this.storageService.writeObjectToFile(storageKey, sourcePath);
      const { stdout } = await execFileAsync(
        'pdftotext',
        ['-layout', '-enc', 'UTF-8', sourcePath, '-'],
        {
          maxBuffer: 10 * 1024 * 1024,
          timeout: this.configService.get<number>('app.ocrPdfRenderTimeoutMs') ?? 120_000,
          windowsHide: true,
        },
      );
      return stdout.replace(/\0/g, '').slice(0, 500_000);
    } catch {
      return '';
    } finally {
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private async runTesseract(inputPath: string): Promise<string> {
    const languages = this.configService.get<string>('app.ocrLanguages') ?? 'eng+vie+rus+chi_sim+chi_tra';
    const { stdout } = await execFileAsync('tesseract', [inputPath, 'stdout', '-l', languages], {
      maxBuffer: 10 * 1024 * 1024,
      timeout: this.configService.get<number>('app.ocrTimeoutMs') ?? 120_000,
      killSignal: 'SIGKILL',
      windowsHide: true,
    });
    return stdout;
  }

  private parseZipLocalEntries(buffer: Buffer): ArchiveEntry[] {
    const entries: ArchiveEntry[] = [];
    let offset = 0;
    while (offset + 30 <= buffer.byteLength && entries.length < 500) {
      if (buffer.readUInt32LE(offset) !== 0x04034b50) {
        break;
      }
      const flags = buffer.readUInt16LE(offset + 6);
      const compressedSize = buffer.readUInt32LE(offset + 18);
      const uncompressedSize = buffer.readUInt32LE(offset + 22);
      const nameLength = buffer.readUInt16LE(offset + 26);
      const extraLength = buffer.readUInt16LE(offset + 28);
      const nameStart = offset + 30;
      const nameEnd = nameStart + nameLength;
      if (nameEnd > buffer.byteLength) {
        break;
      }
      const name = buffer.subarray(nameStart, nameEnd).toString('utf8');
      if (name && !name.endsWith('/')) {
        entries.push({ name, compressedSize, uncompressedSize });
      }
      if ((flags & 0x08) !== 0 || compressedSize === 0xffffffff) {
        break;
      }
      offset = nameEnd + extraLength + compressedSize;
    }
    return entries;
  }

  private shouldExtractOfficeEntry(name: string, extension: string): boolean {
    if (extension === 'docx') {
      return /^word\/(document|header\d*|footer\d*|comments)\.xml$/i.test(name);
    }
    if (extension === 'pptx') {
      return /^ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/i.test(name);
    }
    if (extension === 'xlsx') {
      return /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/i.test(name);
    }
    return /^content\.xml$/i.test(name);
  }

  private decodeXmlText(value: string): string {
    return value
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");
  }

  private officeXmlToText(xml: string): string {
    return this.decodeXmlText(
      xml
        .replace(/<\/(?:w:p|a:p|text:p|row)>/g, '\n')
        .replace(/<\/(?:w:tab|a:tab)>/g, '\t')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim(),
    );
  }

  private inflateZipEntry(method: number, compressed: Buffer): Buffer | null {
    if (method === 0) return compressed;
    if (method === 8) {
      try {
        return inflateRawSync(compressed);
      } catch {
        return null;
      }
    }
    return null;
  }

  private extractOfficeTextFromZip(buffer: Buffer, extension: string): string {
    const chunks: string[] = [];
    let offset = 0;
    while (offset + 30 <= buffer.byteLength && chunks.join('\n\n').length < 500_000) {
      if (buffer.readUInt32LE(offset) !== 0x04034b50) {
        break;
      }
      const flags = buffer.readUInt16LE(offset + 6);
      const method = buffer.readUInt16LE(offset + 8);
      const compressedSize = buffer.readUInt32LE(offset + 18);
      const nameLength = buffer.readUInt16LE(offset + 26);
      const extraLength = buffer.readUInt16LE(offset + 28);
      const nameStart = offset + 30;
      const nameEnd = nameStart + nameLength;
      if (nameEnd > buffer.byteLength) break;

      const name = buffer.subarray(nameStart, nameEnd).toString('utf8');
      const dataStart = nameEnd + extraLength;
      const dataEnd = dataStart + compressedSize;
      if ((flags & 0x08) !== 0 || compressedSize === 0xffffffff || dataEnd > buffer.byteLength) {
        break;
      }

      if (this.shouldExtractOfficeEntry(name, extension)) {
        const inflated = this.inflateZipEntry(method, buffer.subarray(dataStart, dataEnd));
        if (inflated) {
          const text = this.officeXmlToText(inflated.toString('utf8'));
          if (text) chunks.push(text);
        }
      }

      const nextOffset = dataEnd;
      if (nextOffset <= offset) break;
      offset = nextOffset;
    }

    return chunks.join('\n\n').replace(/\0/g, '').slice(0, 500_000);
  }

  private buildThumbnailSvg(fileName: string, extension: string, mimeType: string): Buffer {
    const safeName = fileName.replace(/[<>&"]/g, '').slice(0, 72);
    const safeExt = (extension || 'file').toUpperCase().slice(0, 8);
    const safeMime = mimeType.replace(/[<>&"]/g, '').slice(0, 80);
    return Buffer.from(`
      <svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
        <rect width="640" height="360" rx="18" fill="#f8fafc"/>
        <rect x="32" y="32" width="576" height="296" rx="14" fill="#ffffff" stroke="#cbd5e1"/>
        <rect x="72" y="72" width="112" height="136" rx="10" fill="#e0f2fe" stroke="#0284c7"/>
        <path d="M160 72v42h42" fill="none" stroke="#0284c7" stroke-width="10" stroke-linejoin="round"/>
        <text x="128" y="248" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="30" font-weight="700" fill="#0369a1">${safeExt}</text>
        <text x="224" y="128" font-family="Inter,Arial,sans-serif" font-size="28" font-weight="700" fill="#0f172a">${safeName}</text>
        <text x="224" y="174" font-family="Inter,Arial,sans-serif" font-size="18" fill="#64748b">${safeMime}</text>
        <text x="224" y="222" font-family="Inter,Arial,sans-serif" font-size="16" fill="#0f766e">Generated preview thumbnail</text>
      </svg>
    `);
  }

  private async processMetadataJob(job: Job<QueuePayload>, dbJob: JobEntity): Promise<void> {
    if (!job.data.storageKey) {
      throw new Error('Metadata job is missing final storage key.');
    }

    await job.updateProgress(15);
    const objectMetadata = await this.storageService.headObject(job.data.storageKey);
    const extension = path.extname(job.data.fileName).replace('.', '').toLowerCase();
    const ifcSchema =
      extension === 'ifc'
        ? await this.detectIfcSchema(job.data.storageKey, objectMetadata.size).catch(() => null)
        : null;
    const thumbnailStorageKey = `${job.data.workspaceId}/${job.data.fileId}/${job.data.versionId}.thumbnail.svg`;
    await this.storageService.putProcessedObject(
      thumbnailStorageKey,
      this.buildThumbnailSvg(job.data.fileName, extension, job.data.mimeType),
      'image/svg+xml',
    );

    await job.updateProgress(45);
    let extractedText = '';
    let archiveEntries: ArchiveEntry[] = [];
    if (this.isPdfDocument(extension, job.data.mimeType)) {
      extractedText = await this.extractPdfTextViaPdftotext(job.data.storageKey, job.data.fileId);
    } else if (this.isTextExtractable(extension, job.data.mimeType)) {
      const maxTextBytes = Math.min(Number(objectMetadata.size), 1024 * 1024);
      if (maxTextBytes > 0) {
        const textBuffer = await this.storageService.readObjectRange(
          job.data.storageKey,
          `bytes=0-${maxTextBytes - 1}`,
        );
        extractedText = textBuffer.toString('utf8').replace(/\0/g, '').slice(0, 500_000);
      }
    } else if (this.isOfficeTextExtractable(extension)) {
      const maxOfficeBytes = Math.min(Number(objectMetadata.size), 2 * 1024 * 1024);
      if (maxOfficeBytes > 0) {
        const officeBuffer = await this.storageService.readObjectRange(
          job.data.storageKey,
          `bytes=0-${maxOfficeBytes - 1}`,
        );
        extractedText = this.extractOfficeTextFromZip(officeBuffer, extension);
        archiveEntries = this.parseZipLocalEntries(officeBuffer);
      }
    } else if (this.isArchive(extension)) {
      const maxArchiveBytes = Math.min(Number(objectMetadata.size), 2 * 1024 * 1024);
      if (maxArchiveBytes > 0) {
        const archiveBuffer = await this.storageService.readObjectRange(
          job.data.storageKey,
          `bytes=0-${maxArchiveBytes - 1}`,
        );
        archiveEntries = this.parseZipLocalEntries(archiveBuffer);
      }
    }

    await job.updateProgress(80);
    await this.assertProcessingSource(job.data);
    const existing = await this.metadataRepository.findOne({ where: { fileId: job.data.fileId } });
    const documentMetadata = {
      ...(existing?.documentMetadata ?? {}),
      processing: {
        versionId: job.data.versionId,
        completedAt: new Date().toISOString(),
        detectedContentType: objectMetadata.contentType,
        detectedSize: objectMetadata.size,
        thumbnail: {
          status: 'ready',
          storageKey: thumbnailStorageKey,
          contentType: 'image/svg+xml',
        },
        textExtraction: {
          status: extractedText
            ? 'ready'
            : this.isTextExtractable(extension, job.data.mimeType) ||
                this.isOfficeTextExtractable(extension) ||
                this.isPdfDocument(extension, job.data.mimeType)
              ? 'empty'
              : 'not_supported',
          length: extractedText.length,
        },
        ocr: {
          status: this.isOcrCandidate(extension, job.data.mimeType) ? 'queued' : 'not_supported',
        },
        archive: {
          status:
            archiveEntries.length > 0
              ? 'ready'
              : this.isArchive(extension)
                ? 'empty_or_unsupported'
                : 'not_archive',
          entries: archiveEntries,
        },
        cad: {
          status: this.isCadOrModel(extension) ? 'detected' : 'not_cad',
          ifcSchema,
          previewMode:
            extension === 'ifc'
              ? 'xkt_conversion'
              : extension === 'xkt'
                ? 'direct_xkt'
                : this.isCadOrModel(extension)
                  ? 'metadata_only'
                  : 'none',
        },
      },
    };

    if (existing) {
      existing.extractedText = extractedText || existing.extractedText || '';
      existing.documentMetadata = documentMetadata;
      await this.metadataRepository.save(existing);
    } else {
      await this.metadataRepository.save(
        this.metadataRepository.create({
          fileId: job.data.fileId,
          customMetadata: {},
          extractedText,
          documentMetadata,
        }),
      );
    }
    await this.mergeVersionMetadataSnapshot({
      versionId: job.data.versionId,
      extractedText,
      documentMetadata,
    });

    await job.updateProgress(100);
    dbJob.status = JobStatus.COMPLETED;
    dbJob.progress = 100;
    await this.jobRepository.save(dbJob);
    await this.auditService.log({
      workspaceId: dbJob.workspaceId,
      userId: null,
      action: 'job.completed',
      resourceType: 'job',
      resourceId: dbJob.id,
      details: {
        type: dbJob.type,
        detectedContentType: objectMetadata.contentType,
        detectedSize: objectMetadata.size,
        thumbnail: 'ready',
        extractedTextLength: extractedText.length,
        archiveEntries: archiveEntries.length,
      },
    });
  }

  private async processOcrJob(job: Job<QueuePayload>, dbJob: JobEntity): Promise<void> {
    if (!job.data.storageKey) {
      throw new Error('OCR job is missing final storage key.');
    }
    if (this.configService.get<boolean>('app.ocrEnabled') === false) {
      throw new Error('OCR worker is disabled by configuration.');
    }

    const extension = path.extname(job.data.fileName).replace('.', '').toLowerCase();
    if (!this.isOcrCandidate(extension, job.data.mimeType)) {
      dbJob.status = JobStatus.COMPLETED;
      dbJob.progress = 100;
      await this.jobRepository.save(dbJob);
      return;
    }

    const workDir = path.join(os.tmpdir(), `dms-ocr-${job.data.fileId}-${randomUUID()}`);
    await mkdir(workDir, { recursive: true });
    const sourcePath = path.join(workDir, `source.${extension || 'bin'}`);
    const startedAt = Date.now();

    try {
      await job.updateProgress(15);
      await this.storageService.writeObjectToFile(job.data.storageKey, sourcePath);

      let extractedText = '';
      if (extension === 'pdf' || job.data.mimeType === 'application/pdf') {
        const prefix = path.join(workDir, 'page');
        const maxPages = this.configService.get<number>('app.ocrMaxPdfPages') ?? 3;
        await execFileAsync(
          'pdftoppm',
          ['-png', '-f', '1', '-l', String(maxPages), sourcePath, prefix],
          {
            maxBuffer: 10 * 1024 * 1024,
            timeout: this.configService.get<number>('app.ocrPdfRenderTimeoutMs') ?? 120_000,
            killSignal: 'SIGKILL',
            windowsHide: true,
          },
        );
        await job.updateProgress(45);
        const pageFiles = (await readdir(workDir))
          .filter((name) => /^page-\d+\.png$/.test(name))
          .sort();
        const chunks: string[] = [];
        for (const [index, pageFile] of pageFiles.entries()) {
          chunks.push(await this.runTesseract(path.join(workDir, pageFile)));
          await job.updateProgress(
            45 + Math.round(((index + 1) / Math.max(pageFiles.length, 1)) * 45),
          );
        }
        extractedText = chunks.join('\n\n').replace(/\0/g, '').slice(0, 500_000);
      } else {
        extractedText = (await this.runTesseract(sourcePath)).replace(/\0/g, '').slice(0, 500_000);
        await job.updateProgress(90);
      }

      await this.assertProcessingSource(job.data);
      const existing = await this.metadataRepository.findOne({
        where: { fileId: job.data.fileId },
      });
      const documentMetadata = {
        ...(existing?.documentMetadata ?? {}),
        processing: {
          ...((existing?.documentMetadata?.processing as Record<string, unknown> | undefined) ??
            {}),
          ocr: {
            status: extractedText ? 'ready' : 'empty',
            engine: 'tesseract',
            languages: this.configService.get<string>('app.ocrLanguages') ?? 'eng',
            length: extractedText.length,
            versionId: job.data.versionId,
            completedAt: new Date().toISOString(),
          },
        },
      };

      const effectiveExtractedText = extractedText || existing?.extractedText || '';

      if (existing) {
        existing.extractedText = effectiveExtractedText;
        existing.documentMetadata = documentMetadata;
        await this.metadataRepository.save(existing);
      } else {
        await this.metadataRepository.save(
          this.metadataRepository.create({
            fileId: job.data.fileId,
            customMetadata: {},
            extractedText: effectiveExtractedText,
            documentMetadata,
          }),
        );
      }
      await this.mergeVersionMetadataSnapshot({
        versionId: job.data.versionId,
        extractedText: effectiveExtractedText,
        documentMetadata,
      });

      dbJob.status = JobStatus.COMPLETED;
      dbJob.progress = 100;
      dbJob.error = null;
      await this.jobRepository.save(dbJob);
      await job.updateProgress(100);
      await this.auditService.log({
        workspaceId: dbJob.workspaceId,
        userId: null,
        action: 'job.completed',
        resourceType: 'job',
        resourceId: dbJob.id,
        details: {
          type: dbJob.type,
          engine: 'tesseract',
          extractedTextLength: extractedText.length,
          durationMs: Date.now() - startedAt,
        },
      });
    } finally {
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  async enqueueFileProcessingJobs(params: {
    workspaceId: string;
    fileId: string;
    versionId: string;
    storageKey: string;
    fileName: string;
    mimeType: string;
  }): Promise<JobEntity[]> {
    await this.assertProcessingSource(params);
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

    const existingJobs = await this.jobRepository.find({
      where: {
        fileId: params.fileId,
        type: In(types),
        status: In([JobStatus.PENDING, JobStatus.RUNNING, JobStatus.RETRYING]),
      },
    });
    const staleUnqueuedJobs = existingJobs.filter(
      (job) => job.status === JobStatus.PENDING && !job.queueJobId,
    );
    if (staleUnqueuedJobs.length > 0) {
      await Promise.all(
        staleUnqueuedJobs.map((job) =>
          this.jobRepository.save({
            ...job,
            status: JobStatus.FAILED,
            error: 'Job record was created but was not enqueued.',
          }),
        ),
      );
    }
    const activeExistingJobs = existingJobs.filter((job) => !staleUnqueuedJobs.includes(job));
    const activeTypes = new Set(activeExistingJobs.map((job) => job.type));
    const jobs: JobEntity[] = [...activeExistingJobs];

    for (const type of types.filter((jobType) => !activeTypes.has(jobType))) {
      const entity = this.jobRepository.create({
        workspaceId: params.workspaceId,
        fileId: params.fileId,
        type,
        status: JobStatus.PENDING,
        maxRetries: 3,
        progress: 0,
      });

      const saved = await this.jobRepository.save(entity);

      let queueJob: Awaited<ReturnType<typeof this.queue.add>>;
      try {
        queueJob = await this.queue.add(
          type,
          {
            internalJobId: saved.id,
            workspaceId: params.workspaceId,
            fileId: params.fileId,
            versionId: params.versionId,
            storageKey: params.storageKey,
            fileName: params.fileName,
            mimeType: params.mimeType,
          },
          {
            attempts: saved.maxRetries,
            jobId: [type, params.fileId, params.versionId, saved.id].join('-'),
          },
        );
      } catch (error) {
        saved.status = JobStatus.FAILED;
        saved.error = error instanceof Error ? error.message : String(error);
        await this.jobRepository.save(saved);
        throw error;
      }

      saved.queueJobId = queueJob.id as string;
      await this.jobRepository.save(saved);
      jobs.push(saved);
    }

    return jobs;
  }

  async enqueueAntivirusScan(fileId: string, versionId: string, storageKey: string): Promise<JobEntity> {
    const file = await this.fileRepository.findOne({ where: { id: fileId } });
    if (!file) {
      throw new Error(`File ${fileId} not found.`);
    }
    return this.enqueueAntivirusScanJob({
      workspaceId: file.workspaceId,
      fileId,
      versionId,
      finalStorageKey: storageKey,
      fileName: file.name,
      mimeType: file.mimeType,
      userId: file.createdBy,
    });
  }

  async enqueueLargeFileAntivirusScan(fileId: string, versionId: string, storageKey: string): Promise<JobEntity> {
    const file = await this.fileRepository.findOne({ where: { id: fileId } });
    if (!file) {
      throw new Error(`File ${fileId} not found.`);
    }
    return this.enqueueAntivirusScanJob({
      workspaceId: file.workspaceId,
      fileId,
      versionId,
      finalStorageKey: storageKey,
      fileName: file.name,
      mimeType: file.mimeType,
      userId: file.createdBy,
      sizeBytes: Number(file.sizeBytes),
    });
  }

  async retryTrackedScan(id: string): Promise<void> {
    const entity = await this.jobRepository.findOneBy({ id });
    if (!entity || entity.type !== JobType.ANTIVIRUS_SCAN || !entity.queueJobId || entity.status !== JobStatus.FAILED || !await this.transfers?.isPrepared(id)) throw new BadRequestException('Only a failed scan with a preserved transfer can be retried.');
    for (const queue of [this.antivirusQueue, this.antivirusLargeQueue]) {
      const job = await queue.getJob(entity.queueJobId);
      if (job && await job.getState() === 'failed') {
        await this.jobRepository.update({ id, status: JobStatus.FAILED }, { status: JobStatus.RETRYING, error: null });
        try { await job.retry(); } catch (error) { await this.jobRepository.update({ id, status: JobStatus.RETRYING }, { status: JobStatus.FAILED }); throw error; }
        return;
      }
    }
    throw new BadRequestException('The preserved queue payload expired; manual reconciliation is required.');
  }

  async requestManualRescan(fileId: string): Promise<JobEntity> {
    const { file, version } = await this.fileRepository.manager.transaction(async manager => {
      const repository = manager.getRepository(FileEntity);
      const file = await repository.findOne({ where: { id: fileId }, lock: { mode: 'pessimistic_write' } });
      if (!file) throw new Error('File not found.');
      if (file.purgeRequestedAt) throw new UnrecoverableError('File purge is already pending.');
      if (!file.currentVersionId) throw new Error('File has no current version to rescan.');
      const version = await manager.getRepository(FileVersionEntity).findOne({ where: { id: file.currentVersionId, fileId }, lock: { mode: 'pessimistic_write' } });
      if (!version || version.retentionRequestedAt || version.quotaReleasedAt) throw new UnrecoverableError('Current version is unavailable for rescan.');
      file.antivirusScanStatus = AntivirusScanStatus.PENDING;
      file.antivirusScanResult = 'Manual rescan queued.';
      await repository.save(file);
      return { file, version };
    });

    return this.enqueueAntivirusScanJob({
      workspaceId: file.workspaceId,
      fileId,
      versionId: version.id,
      storageKey: version.storageKey,
      finalStorageKey: version.storageKey,
      fileName: file.name,
      mimeType: version.mimeType || file.mimeType,
      userId: file.createdBy,
      sizeBytes: Number(version.sizeBytes),
      scanSource: 'final',
      previousVersionId: null,
    });
  }

  async getScanStatus(fileId: string): Promise<{
    fileId: string;
    antivirusScanStatus: AntivirusScanStatus;
    antivirusScanResult: string | null;
    antivirusScanEngine: string | null;
    antivirusScannedAt: Date | null;
    quarantineStorageKey: string | null;
    latestJobStatus: JobStatus | null;
    latestJobProgress: number | null;
  }> {
    const file = await this.fileRepository.findOne({ where: { id: fileId } });
    if (!file) {
      throw new Error(`File ${fileId} not found.`);
    }
    const latestJob = await this.jobRepository
      .createQueryBuilder('job')
      .where('job.file_id = :fileId', { fileId })
      .andWhere('job.type = :type', { type: JobType.ANTIVIRUS_SCAN })
      .orderBy('job.created_at', 'DESC')
      .getOne();

    return {
      fileId: file.id,
      antivirusScanStatus: file.antivirusScanStatus,
      antivirusScanResult: file.antivirusScanResult,
      antivirusScanEngine: file.antivirusScanEngine,
      antivirusScannedAt: file.antivirusScannedAt,
      quarantineStorageKey: file.quarantineStorageKey,
      latestJobStatus: latestJob?.status ?? null,
      latestJobProgress: latestJob?.progress ?? null,
    };
  }

  async getQuarantinedFiles(filters?: {
    workspaceId?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ items: FileEntity[]; total: number }> {
    const take = Math.min(filters?.limit ?? 100, 1000);
    const skip = filters?.offset ?? 0;
    const where: Record<string, unknown> = {
      antivirusScanStatus: AntivirusScanStatus.INFECTED,
    };
    if (filters?.workspaceId) {
      where.workspaceId = filters.workspaceId;
    }

    const [items, total] = await this.fileRepository.findAndCount({
      where,
      take,
      skip,
      order: { antivirusScannedAt: 'DESC' },
    });

    return { items, total };
  }

  async enqueueAntivirusScanJob(params: {
    workspaceId: string;
    fileId: string;
    versionId: string;
    tempStorageKey?: string;
    reservationKey?: string;
    finalStorageKey: string;
    storageKey?: string;
    fileName: string;
    mimeType: string;
    userId: string;
    sizeBytes?: number;
    checksum?: string | null;
    scanSource?: 'temp' | 'final';
    previousVersionId?: string | null;
    delayMs?: number;
  }): Promise<JobEntity> {
    const largeThreshold =
      this.configService.get<number>('app.clamavLargeFileThresholdBytes') ?? 200 * 1024 * 1024;
    const useLargeQueue =
      params.scanSource === 'final' || (params.sizeBytes ?? 0) >= largeThreshold;
    const targetQueue = useLargeQueue ? this.antivirusLargeQueue : this.antivirusQueue;
    const entity = this.jobRepository.create({
      workspaceId: params.workspaceId,
      fileId: params.fileId,
      type: JobType.ANTIVIRUS_SCAN,
      status: JobStatus.PENDING,
      maxRetries: 3,
      progress: 0,
    });

    const saved = await this.jobRepository.save(entity);
    let queueJob: Awaited<ReturnType<typeof targetQueue.add>>;
    try {
      queueJob = await targetQueue.add(
        JobType.ANTIVIRUS_SCAN,
        {
          internalJobId: saved.id,
          workspaceId: params.workspaceId,
          fileId: params.fileId,
          versionId: params.versionId,
          storageKey: params.storageKey,
          tempStorageKey: params.tempStorageKey,
          reservationKey: params.reservationKey,
          finalStorageKey: params.finalStorageKey,
          fileName: params.fileName,
          mimeType: params.mimeType,
          userId: params.userId,
          sizeBytes: params.sizeBytes,
          checksum: params.checksum ?? null,
          scanSource: params.scanSource ?? 'temp',
          previousVersionId: params.previousVersionId ?? null,
        },
        {
          attempts: saved.maxRetries,
          ...(params.delayMs && params.delayMs > 0 ? { delay: params.delayMs } : {}),
          backoff: {
            type: 'exponential',
            delay: useLargeQueue ? 5000 : 1000,
          },
        },
      );
    } catch (error) {
      saved.status = JobStatus.FAILED;
      saved.error = error instanceof Error ? error.message : String(error);
      await this.jobRepository.save(saved);
      throw error;
    }

    saved.queueJobId = queueJob.id as string;
    return this.jobRepository.save(saved);
  }

  async listByWorkspace(workspaceId: string, fileId?: string): Promise<JobEntity[]> {
    return this.jobRepository.find({
      where: {
        workspaceId,
        ...(fileId ? { fileId } : {}),
      },
      order: {
        createdAt: 'DESC',
      },
      take: 100,
    });
  }
}
