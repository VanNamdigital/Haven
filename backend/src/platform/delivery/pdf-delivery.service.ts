import { Inject, Injectable, OnModuleDestroy, OnModuleInit, Optional, ServiceUnavailableException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Interval } from '@nestjs/schedule';
import { Queue, Worker, UnrecoverableError } from 'bullmq';
import Redis from 'ioredis';
import { createRedisConnection } from '@common/redis-connection';
import { Repository } from 'typeorm';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { FileEntity, FileVersionEntity, UserEntity, WorkspaceEntity, PublicLinkEntity } from '@entities/index';
import { FileDerivativeEntity } from '@entities/file-derivative.entity';
import { PresetBindingService } from '@modules/platform/presets/preset-binding.service';
import { isAvailableAntivirusScanStatus } from '@modules/files/upload-antivirus-policy';
import { OBJECT_STORAGE_PORT, ObjectStoragePort } from '@platform/ports';
import { PDF_WATERMARK_RENDERER, PdfWatermarkRenderer } from '@platform/ports/pdf-watermark.port';
import { renderWatermarkTemplate, validateWatermarkTemplate, WATERMARK_TEMPLATE_REVISION } from './watermark-template';

type WatermarkPolicy = { text: string; opacity: number };
type Payload = { id: string; workspaceId: string; fileId: string; versionId: string; audience: string; policy: WatermarkPolicy; revision: string; issuedAt: string; renderedText: string };
export type DeliveryObject = { storageKey: string; sizeBytes: string; processed: boolean; issuanceId?: string };
const MAX_PDF_BYTES = 32 * 1024 * 1024;
const CACHE_MS = 24 * 60 * 60 * 1000;

export function derivativeId(workspaceId: string, versionId: string, audience: string, policy: WatermarkPolicy, revision: string): string {
  return createHash('sha256').update(JSON.stringify([workspaceId, versionId, audience, policy.text, policy.opacity, revision])).digest('hex');
}

@Injectable()
export class PdfDeliveryService implements OnModuleInit, OnModuleDestroy {
  private queue?: Queue<Payload>;
  private worker?: Worker<Payload>;
  private connection?: Redis;

  constructor(
    private readonly config: ConfigService,
    private readonly bindings: PresetBindingService,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
    @InjectRepository(FileDerivativeEntity) private readonly derivatives: Repository<FileDerivativeEntity>,
    @InjectRepository(FileEntity) private readonly files: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity) private readonly versions: Repository<FileVersionEntity>,
    @Optional() @Inject(PDF_WATERMARK_RENDERER) private readonly renderer?: PdfWatermarkRenderer,
  ) {}

  async onModuleInit(): Promise<void> {
    this.connection = createRedisConnection(this.config.getOrThrow<string>('app.redisUrl'), { maxRetriesPerRequest: null });
    this.queue = new Queue<Payload>('pdf-derivatives', { connection: this.connection });
    if (this.config.get<boolean>('app.jobWorkerEnabled')) {
      this.worker = new Worker<Payload>('pdf-derivatives', (job) => this.generate(job.data), { connection: this.connection, concurrency: 1 });
      this.worker.on('error', () => undefined);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit();
  }

  /** Read the stored policy, even when its plugin is absent from this build. */
  private async policy(workspaceId: string): Promise<WatermarkPolicy | null> {
    const binding = await this.bindings.getActiveBinding(workspaceId);
    const flag = binding && this.bindings.resolveSchemaSnapshot(binding).uiModules.find((module) => module.key === 'watermark' && module.enabled);
    if (!flag) return null;
    const text = flag.config?.watermarkText;
    const opacity = flag.config?.opacity ?? 30;
    if (!validateWatermarkTemplate(text) || ![20, 30, 40, 50].includes(Number(opacity)) || typeof opacity !== 'number') {
      throw new ForbiddenException({ message: 'PDF watermark policy is invalid.', errorCode: 'WATERMARK_POLICY_INVALID' });
    }
    return { text, opacity };
  }

  async isRequired(file: FileEntity, version: FileVersionEntity): Promise<boolean> {
    return this.isPdf(file, version) && Boolean(await this.policy(file.workspaceId));
  }

  private isPdf(file: FileEntity, version: FileVersionEntity): boolean {
    return version.mimeType === 'application/pdf' || file.extension?.toLowerCase() === 'pdf' || /\.pdf$/i.test(file.name);
  }

  /** Callers must first enforce authorization, public-link policy, scan and promotion. */
  async resolve(file: FileEntity, version: FileVersionEntity, audience: string): Promise<DeliveryObject> {
    const policy = this.isPdf(file, version) ? await this.policy(file.workspaceId) : null;
    if (!policy) return { storageKey: version.storageKey, sizeBytes: version.sizeBytes, processed: false };
    if (!this.renderer) throw new ServiceUnavailableException({ message: 'Required PDF watermark renderer is unavailable.', errorCode: 'WATERMARK_UNAVAILABLE' });
    if (file.isDeleted || file.purgeRequestedAt || version.retentionRequestedAt || version.quotaReleasedAt || !isAvailableAntivirusScanStatus(file.antivirusScanStatus) || version.storageKey.startsWith('staging/')) {
      throw new ForbiddenException({ message: 'Source file is unavailable for watermark delivery.', errorCode: 'WATERMARK_SOURCE_UNAVAILABLE' });
    }
    if (Number(version.sizeBytes) > MAX_PDF_BYTES) throw new ForbiddenException({ message: 'PDF exceeds the 32 MiB watermark limit.', errorCode: 'WATERMARK_PDF_TOO_LARGE' });
    const revision = `${this.renderer.revision}:${WATERMARK_TEMPLATE_REVISION}`;
    const id = derivativeId(file.workspaceId, version.id, audience, policy, revision);
    const cached = await this.derivatives.findOneBy({ id });
    if (cached?.sizeBytes && cached.expiresAt.getTime() > Date.now()) {
      // Missing objects or storage outages fail closed. Never substitute the original.
      const object = await this.storage.headProcessedObject(cached.storageKey).catch(() => null);
      if (object && String(object.size) === cached.sizeBytes) return { storageKey: cached.storageKey, sizeBytes: cached.sizeBytes, processed: true, issuanceId: cached.issuedAt?.toISOString() };
    }
    if (!this.queue) throw new ServiceUnavailableException({ message: 'PDF watermark queue is unavailable.', errorCode: 'WATERMARK_UNAVAILABLE' });
    const [workspace, recipient] = await Promise.all([
      this.files.manager.getRepository(WorkspaceEntity).findOneBy({ id: file.workspaceId }),
      audience.startsWith('public:')
        ? this.files.manager.getRepository(PublicLinkEntity).findOneBy({ id: audience.slice(7), workspaceId: file.workspaceId, isRevoked: false })
        : this.files.manager.getRepository(UserEntity).findOneBy({ id: audience }),
    ]);
    if (!workspace || !recipient) throw new ForbiddenException({ message: 'Watermark recipient could not be verified.', errorCode: 'WATERMARK_IDENTITY_UNAVAILABLE' });
    const issuedAt = new Date();
    const renderedText = renderWatermarkTemplate(policy.text, { workspace: workspace.name, recipient: audience.startsWith('public:') ? `Public link ${recipient.id}` : (recipient as UserEntity).name, issuedAt, identitySource: audience.startsWith('public:') ? 'public-link' : 'authenticated-user' });
    // Persist issuance before queuing. Concurrent preview/download/retries use
    // the winning row's timestamp and text, even after a worker restart.
    await this.derivatives.createQueryBuilder().insert().values({ id, workspaceId: file.workspaceId, fileId: file.id, versionId: version.id, storageKey: `watermark/${file.workspaceId}/${version.id}/${id}.pdf`, sizeBytes: null, issuedAt, renderedText, expiresAt: new Date(Date.now() + CACHE_MS) }).orIgnore().execute();
    await this.derivatives.createQueryBuilder().update().set({ sizeBytes: null, issuedAt, renderedText, expiresAt: new Date(issuedAt.getTime() + CACHE_MS) }).where('id = :id AND expires_at <= :now', { id, now: issuedAt }).execute();
    const issuance = await this.derivatives.findOneByOrFail({ id });
    if (!issuance.issuedAt || !issuance.renderedText) throw new ServiceUnavailableException({ message: 'Watermark delivery needs renewal.', errorCode: 'WATERMARK_UNAVAILABLE' });
    let existing = await this.queue.getJob(id);
    if (existing && existing.data.issuedAt !== issuance.issuedAt.toISOString() && await existing.getState() !== 'active') { await existing.remove(); existing = undefined; }
    if (existing && await existing.getState() === 'failed') throw new ServiceUnavailableException({ message: 'PDF watermark generation failed. Retry after the failed job expires.', errorCode: 'WATERMARK_FAILED' });
    await this.queue.add('pdf-watermark', { id, workspaceId: file.workspaceId, fileId: file.id, versionId: version.id, audience, policy, revision, issuedAt: issuance.issuedAt.toISOString(), renderedText: issuance.renderedText }, {
      jobId: id, attempts: 2, backoff: { type: 'exponential', delay: 1000 }, removeOnComplete: true, removeOnFail: { age: 3600, count: 1000 },
    });
    throw new ServiceUnavailableException({ message: 'PDF watermark is being prepared.', errorCode: 'WATERMARK_PENDING', suggestedAction: 'Wait a moment and retry preview or download.' });
  }

  async generate(data: Payload): Promise<void> {
    if (!this.renderer || `${this.renderer.revision}:${WATERMARK_TEMPLATE_REVISION}` !== data.revision) throw new UnrecoverableError('Matching watermark renderer is unavailable.');
    const file = await this.files.findOneBy({ id: data.fileId, workspaceId: data.workspaceId, isDeleted: false });
    const version = await this.versions.findOneBy({ id: data.versionId, fileId: data.fileId });
    const policy = file && await this.policy(file.workspaceId);
    if (!file || file.purgeRequestedAt || !version || version.retentionRequestedAt || version.quotaReleasedAt || !policy || JSON.stringify(policy) !== JSON.stringify(data.policy) || !isAvailableAntivirusScanStatus(file.antivirusScanStatus) || version.storageKey.startsWith('staging/') || Number(version.sizeBytes) > MAX_PDF_BYTES) {
      throw new UnrecoverableError('Source or watermark policy changed.');
    }
    if (derivativeId(data.workspaceId, data.versionId, data.audience, policy, data.revision) !== data.id) throw new UnrecoverableError('Invalid derivative identity.');
    const storageKey = `watermark/${data.workspaceId}/${data.versionId}/${data.id}.pdf`;
    // Register before object writes so crashes and source deletion cannot orphan cache bytes.
    const issuance = await this.derivatives.findOneBy({ id: data.id });
    if (!issuance || issuance.renderedText !== data.renderedText || issuance.issuedAt?.toISOString() !== data.issuedAt || issuance.expiresAt.getTime() <= Date.now()) throw new UnrecoverableError('Delivery issuance changed or expired.');
    const directory = await mkdtemp(path.join(os.tmpdir(), 'haven-watermark-'));
    try {
      const input = path.join(directory, 'input.pdf');
      const output = path.join(directory, 'output.pdf');
      const source = await this.storage.headObject(version.storageKey);
      if (source.size > MAX_PDF_BYTES) throw new UnrecoverableError('PDF source exceeds renderer limit.');
      await this.storage.writeObjectToFile(version.storageKey, input);
      if ((await stat(input)).size > MAX_PDF_BYTES) throw new UnrecoverableError('PDF source exceeds renderer limit.');
      if (version.checksum) {
        const digest = createHash('sha256');
        for await (const chunk of createReadStream(input)) digest.update(chunk);
        if (digest.digest('hex') !== version.checksum.toLowerCase()) throw new UnrecoverableError('PDF source checksum changed.');
      }
      await this.renderer.render(input, output, issuance.renderedText, policy.opacity);
      const size = (await stat(output)).size;
      if (!size || size > MAX_PDF_BYTES * 2) throw new UnrecoverableError('Invalid derivative size.');
      await this.derivatives.manager.transaction(async (manager) => {
        const records = manager.getRepository(FileDerivativeEntity);
        const record = await records.findOne({ where: { id: data.id }, lock: { mode: 'pessimistic_write' } });
        const availableFile = await manager.getRepository(FileEntity).findOneBy({ id: data.fileId, workspaceId: data.workspaceId, isDeleted: false });
        const availableVersion = await manager.getRepository(FileVersionEntity).findOneBy({ id: data.versionId, fileId: data.fileId });
        if (!record || record.issuedAt?.toISOString() !== data.issuedAt || record.renderedText !== data.renderedText || record.expiresAt.getTime() <= Date.now() || !availableFile || availableFile.purgeRequestedAt || !availableVersion || availableVersion.retentionRequestedAt || availableVersion.quotaReleasedAt || !isAvailableAntivirusScanStatus(availableFile.antivirusScanStatus) || availableVersion.storageKey !== version.storageKey) throw new UnrecoverableError('PDF source or delivery issuance was removed or changed during rendering.');
        await this.storage.putProcessedObject(storageKey, await readFile(output), 'application/pdf');
        await records.update(data.id, { sizeBytes: String(size) });
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  /** Core cleanup remains active after renderer/plugin removal; originals are untouched. */
  @Interval(60_000)
  async cleanExpired(): Promise<void> {
    if (!this.config.get<boolean>('app.jobWorkerEnabled')) return;
    await this.derivatives.manager.transaction(async (manager) => {
      const records = manager.getRepository(FileDerivativeEntity);
      const stale = await records.createQueryBuilder('d')
        .where('d.expiresAt < :now', { now: new Date() })
        .orWhere('NOT EXISTS (SELECT 1 FROM file_versions v WHERE v.id = d.version_id)')
        .orWhere('NOT EXISTS (SELECT 1 FROM files f WHERE f.id = d.file_id AND f.is_deleted = false)')
        .setLock('pessimistic_write').setOnLocked('skip_locked').take(100).getMany();
      for (const row of stale) {
        try {
          await this.storage.deleteProcessedObject(row.storageKey);
          await records.delete(row.id);
        } catch { /* retain record and retry on the next tick */ }
      }
    });
  }
}
