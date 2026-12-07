import { BadRequestException, Inject, Injectable, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import Redis from 'ioredis';
import { createRedisConnection } from '@common/redis-connection';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as path from 'node:path';
import * as os from 'node:os';
import { FileEntity, FileVersionEntity } from '@entities/index';
import { OBJECT_STORAGE_PORT, ObjectStoragePort } from '@platform/ports';
import { PdfDeliveryService } from '@platform/delivery/pdf-delivery.service';
import { isAvailableAntivirusScanStatus } from '../upload-antivirus-policy';

type Source = { fileId: string; versionId: string; key: string; processed: boolean; sizeBytes: string; type: string; checksum: string | null; issuanceId?: string };
type Payload = { workspaceId: string; audience: string; mode: 'visual' | 'geometric' | 'rar'; left: Source; right: Source };
const exec = promisify(execFile);

@Injectable()
export class ComparisonService implements OnModuleInit, OnModuleDestroy {
  private queue?: Queue<Payload>; private worker?: Worker<Payload>; private connection?: Redis;
  constructor(private readonly config: ConfigService, private readonly db: DataSource, @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort, private readonly delivery: PdfDeliveryService) {}
  async onModuleInit(): Promise<void> {
    this.connection = createRedisConnection(this.config.getOrThrow<string>('app.redisUrl'), { maxRetriesPerRequest: null });
    this.queue = new Queue('content-comparisons', { connection: this.connection });
    if (this.config.get<boolean>('app.jobWorkerEnabled')) {
      this.worker = new Worker('content-comparisons', job => this.run(job.data), { connection: this.connection, concurrency: 1 });
      this.worker.on('error', () => undefined);
    }
  }
  async onModuleDestroy(): Promise<void> { await this.worker?.close(); await this.queue?.close(); await this.connection?.quit(); }
  async compare(audience: string, workspaceId: string, mode: Payload['mode'], leftVersion: FileVersionEntity, rightVersion: FileVersionEntity, leftType: string, rightType: string): Promise<Record<string, unknown>> {
    if (!this.queue) throw new ServiceUnavailableException('Comparison queue is unavailable.');
    const source = async (version: FileVersionEntity, type: string): Promise<Source> => {
      const file = await this.db.getRepository(FileEntity).findOneBy({ id: version.fileId, workspaceId });
      if (!file || file.isDeleted || file.purgeRequestedAt || version.retentionRequestedAt || version.quotaReleasedAt || version.storageKey.startsWith('staging/') || !isAvailableAntivirusScanStatus(file.antivirusScanStatus)) throw new BadRequestException('Comparison source is unavailable.');
      const object = await this.delivery.resolve(file, version, audience);
      if (BigInt(object.sizeBytes) > 32n * 1024n * 1024n) throw new BadRequestException('Content comparison supports files up to 32 MiB.');
      return { fileId: file.id, versionId: version.id, key: object.storageKey, processed: object.processed, sizeBytes: object.sizeBytes, type, checksum: object.processed ? null : version.checksum, issuanceId: object.issuanceId };
    };
    const [left, right] = await Promise.all([source(leftVersion, leftType), source(rightVersion, rightType)]);
    const payload = { audience, workspaceId, mode, left, right };
    const id = createHash('sha256').update(JSON.stringify(['comparison-v1', payload])).digest('hex');
    const existing = await this.queue.getJob(id);
    if (existing) {
      const state = await existing.getState();
      if (state === 'completed') return existing.returnvalue as Record<string, unknown>;
      if (state === 'failed') return { processing: { id, status: 'FAILED', message: 'Content comparison failed or exceeded supported format/resource limits.' } };
    }
    await this.queue.add('compare', payload, { jobId: id, attempts: 2, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { age: 3600, count: 200 }, removeOnFail: { age: 3600, count: 200 } });
    return { processing: { id, status: 'PENDING', retryAfterMs: 2000 } };
  }
  private async run(payload: Payload): Promise<Record<string, unknown>> {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'haven-comparison-'));
    try {
      for (const [name, source] of [['left', payload.left], ['right', payload.right]] as const) {
        const file = await this.db.getRepository(FileEntity).findOneBy({ id: source.fileId, workspaceId: payload.workspaceId, isDeleted: false });
        const version = await this.db.getRepository(FileVersionEntity).findOneBy({ id: source.versionId, fileId: source.fileId });
        if (!file || file.purgeRequestedAt || !version || version.retentionRequestedAt || version.quotaReleasedAt || !isAvailableAntivirusScanStatus(file.antivirusScanStatus)) throw new UnrecoverableError('Comparison source changed.');
        const current = await this.delivery.resolve(file, version, payload.audience);
        if (current.storageKey !== source.key || current.processed !== source.processed || current.sizeBytes !== source.sizeBytes || current.issuanceId !== source.issuanceId) throw new UnrecoverableError('Delivery policy or source changed.');
        const bytes = source.processed ? await this.storage.readProcessedObject(source.key) : await this.storage.readObjectRange(source.key, 'bytes=0-33554432');
        if (bytes.length !== Number(source.sizeBytes) || bytes.length > 32 * 1024 * 1024 || (source.checksum && createHash('sha256').update(bytes).digest('hex') !== source.checksum.toLowerCase())) throw new UnrecoverableError('Comparison source integrity failed.');
        await writeFile(path.join(directory, name), bytes);
      }
      const output = path.join(directory, 'result.json');
      await exec(process.execPath, ['--max-old-space-size=384', path.join(__dirname, 'comparison-worker.mjs'), payload.mode, path.join(directory, 'left'), path.join(directory, 'right'), output, payload.left.type, payload.right.type], { timeout: 120_000, maxBuffer: 8192, windowsHide: true, env: { ...process.env, VIPS_CONCURRENCY: '1' } });
      const result = await readFile(output);
      if (result.length > 8 * 1024 * 1024) throw new UnrecoverableError('Comparison result exceeds limit.');
      return JSON.parse(result.toString());
    } finally { await rm(directory, { recursive: true, force: true }); }
  }
}
