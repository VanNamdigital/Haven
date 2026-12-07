import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';
import Redis from 'ioredis';
import { createRedisConnection } from '@common/redis-connection';
import { ConfigService } from '@nestjs/config';
import { StorageService } from '@modules/storage/storage.service';
import { Queue } from 'bullmq';
import { Socket } from 'node:net';
import { MetricsService } from './metrics.service';
import { EmailService } from '@modules/email/email.service';
import { CircuitBreaker } from '@common/utils/circuit-breaker';
import { readFile } from 'node:fs/promises';
import { clamavSignatureAgeSeconds } from './clamav-signature-age';

@Injectable()
export class HealthService implements OnModuleDestroy {
  private clamavSignatureAge = NaN;
  private clamavSignatureStatus = 'unknown';
  private snapshot?: { at: number; value: Record<string, unknown> };
  private inFlight?: Promise<Record<string, unknown>>;
  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly storageService: StorageService,
    private readonly metricsService: MetricsService,
    private readonly emailService: EmailService,
  ) {}

  private isHealthy(status: unknown): boolean {
    return status === 'ok' || status === 'smtp:ok' || status === 'webhook:ok' || status === 'not_required';
  }

  private async checkDatabase(): Promise<string> {
    await this.dataSource.query('SELECT 1');
    return 'ok';
  }

  private async checkStorage(): Promise<string> {
    await this.storageService.ping();
    return 'ok';
  }

  private async checkClamAv(): Promise<string> {
    this.clamavSignatureAge = NaN; this.clamavSignatureStatus = 'unknown';
    const host = this.configService.getOrThrow<string>('app.clamavHost');
    const port = this.configService.getOrThrow<number>('app.clamavPort');
    const timeoutMs = this.configService.getOrThrow<number>('app.clamavTimeoutMs');
    const socket = new Socket();
    const chunks: Buffer[] = [];

    try {
      const response = await new Promise<string>((resolve, reject) => {
        socket.setTimeout(Math.min(timeoutMs, 5000));
        socket.once('timeout', () => reject(new Error('ClamAV version timed out.')));
        socket.once('error', reject);
        socket.once('connect', () => socket.write(Buffer.from('zVERSION\0', 'binary')));
        socket.on('data', chunk => {
          if (chunks.reduce((size,item)=>size+item.length,0)+chunk.length>4096) { reject(new Error('ClamAV response exceeds bounds.')); socket.destroy(); return; }
          chunks.push(Buffer.from(chunk));
          if (chunk.includes(0)) resolve(Buffer.concat(chunks).toString('utf8').replace(/\0/g,'').trim());
        });
        const complete = () => resolve(Buffer.concat(chunks).toString('utf8').trim());
        socket.once('end', complete);
        socket.once('close', complete);
        socket.connect(port, host);
      });

      this.clamavSignatureAge = clamavSignatureAgeSeconds(response, this.configService.get<string>('CLAMAV_SIGNATURE_TIMEZONE_OFFSET') ?? '');
      const maxHours = Number(this.configService.get('CLAMAV_MAX_SIGNATURE_AGE_HOURS') ?? 48);
      this.clamavSignatureStatus = Number.isFinite(this.clamavSignatureAge) && this.clamavSignatureAge <= maxHours * 3600 ? 'ok' : Number.isFinite(this.clamavSignatureAge) ? 'stale' : 'unknown';
      return /^ClamAV\s/.test(response) ? 'ok' : 'unavailable_version';
    } finally {
      socket.destroy();
    }
  }

  private readonly keycloakBreaker = new CircuitBreaker({ name: 'keycloak', failureThreshold: 3, resetTimeoutMs: 60000 });
  private readonly collaboraBreaker = new CircuitBreaker({ name: 'collabora', failureThreshold: 3, resetTimeoutMs: 60000 });

  private async checkKeycloak(): Promise<string> {
    if (this.configService.get<string>('app.nodeEnv') === 'production' && (!this.configService.get<string>('KEYCLOAK_INTROSPECTION_CLIENT_ID') || !this.configService.get<string>('KEYCLOAK_INTROSPECTION_CLIENT_SECRET'))) return 'missing_realtime_introspection';
    const baseUrl = this.configService.get<string>('app.keycloakAdminBaseUrl');
    if (!baseUrl) return 'missing';
    const realm = this.configService.getOrThrow<string>('app.keycloakRealm');
    const result = await this.keycloakBreaker.call(async () => {
      const response = await fetch(`${baseUrl}/realms/${realm}`, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error(`Keycloak returned ${response.status}`);
      return 'ok';
    });
    return result.success ? result.data! : `error:${result.error!.message}`;
  }

  private async checkCollabora(): Promise<string> {
    const url = this.configService.get<string>('app.collaboraInternalUrl');
    if (!url) return 'missing';
    const result = await this.collaboraBreaker.call(async () => {
      const response = await fetch(`${url}/hosting/discovery`, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error(`Collabora returned ${response.status}`);
      return 'ok';
    });
    return result.success ? result.data! : `error:${result.error!.message}`;
  }

  private redisClient: Redis | null = null;

  private getRedis(): Redis {
    if (!this.redisClient || !this.redisClient.status || this.redisClient.status === 'end') {
      this.redisClient = createRedisConnection(this.configService.getOrThrow<string>('app.redisUrl'), { maxRetriesPerRequest: 1, connectTimeout: 5000, retryStrategy: attempts=>attempts>2?null:500 });
      this.redisClient.on('error',()=>undefined);
    }
    return this.redisClient;
  }

  onModuleDestroy(): void { this.redisClient?.disconnect(); }

  live(): Record<string, unknown> {
    return {
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async ready(): Promise<Record<string, unknown>> {
    try {
      const health = await this.check();
      return {
        status: health.status === 'ok' ? 'ready' : 'not_ready',
        timestamp: new Date().toISOString(),
        checks: health,
      };
    } catch {
      return {
        status: 'not_ready',
        timestamp: new Date().toISOString(),
      };
    }
  }

  async check(): Promise<Record<string, unknown>> {
    if (this.snapshot && Date.now()-this.snapshot.at<10_000) return this.snapshot.value;
    if (!this.inFlight) this.inFlight=this.collectHealth().then(value=>{this.snapshot={at:Date.now(),value};return value;}).finally(()=>{this.inFlight=undefined;});
    return this.inFlight;
  }

  private async collectHealth(): Promise<Record<string, unknown>> {
    const redis = this.getRedis();
    const queue = new Queue('dms-jobs', { connection: redis });
    const largeQueue = new Queue('dms-antivirus-large', { connection: redis });
    const additionalQueues = ['dms-antivirus', 'pdf-watermark', 'content-comparisons'].map(name => new Queue(name, { connection: redis }));

    try {
      const failure = () => 'error';
      const [database,storageStatus,redisStatus,clamav,emailProvider,keycloak,collabora] = await Promise.all([
        this.checkDatabase().catch(failure), this.checkStorage().catch(failure),
        redis.ping().then(value=>value==='PONG'?'ok':'error').catch(failure),
        this.checkClamAv().catch(failure), this.emailService.verifyProvider().catch(failure),
        this.checkKeycloak().catch(failure), this.checkCollabora().catch(failure),
      ]);
      const emptyQueueCounts = { waiting: 0, active: 0, completed: 0, failed: 0 };
      let queueReadFailed = false;
      const queueFailure = () => { queueReadFailed = true; return emptyQueueCounts; };
      const [queueCounts, largeQueueCounts] = await Promise.all([
        queue.getJobCounts('waiting', 'active', 'completed', 'failed').catch(queueFailure),
        largeQueue.getJobCounts('waiting', 'active', 'completed', 'failed').catch(queueFailure),
      ]);
      const extra = await Promise.all(additionalQueues.map(item=>item.getJobCounts('waiting','active','completed','failed').catch(queueFailure)));
      const bullmqStatus = this.isHealthy(redisStatus) && !queueReadFailed ? 'ok' : 'error:queue_unavailable';
      const counts = [queueCounts,largeQueueCounts,...extra];
      const totalWaiting = counts.reduce((sum,item)=>sum+item.waiting,0);
      const totalActive = counts.reduce((sum,item)=>sum+item.active,0);
      const totalCompleted = counts.reduce((sum,item)=>sum+item.completed,0);
      const totalFailed = counts.reduce((sum,item)=>sum+item.failed,0);
      const failedRatio = totalCompleted + totalFailed > 0 ? totalFailed / (totalCompleted + totalFailed) : 0;
      const workerHeartbeat = await redis.get('dms:worker:heartbeat').catch(() => null);
      const workerRequired = this.configService.get<boolean>('app.jobWorkerRequired') === true;
      const workerStatus = !workerRequired
        ? workerHeartbeat ? 'ok' : 'not_required'
        : !workerHeartbeat
          ? 'down'
          : totalWaiting > 50 && totalActive === 0
            ? 'degraded'
            : failedRatio > 0.3
              ? 'degraded'
              : 'ok';
      const storage = this.isHealthy(database)
        ? await this.dataSource
            .query(
              "SELECT COALESCE(SUM(used_bytes), 0)::bigint AS used, COALESCE(SUM(quota_bytes), 0)::bigint AS quota FROM storage_pools WHERE pool_type = 'personal'",
            )
            .catch(() => [{ used: '0', quota: '0' }]) as Array<{ used: string; quota: string }>
        : [{ used: '0', quota: '0' }];
      const clamavRequired = this.configService.getOrThrow<boolean>('app.clamavRequired');
      const smtpConfigured = Boolean(this.configService.get<string>('app.smtpHost'));
      const webhookConfigured = Boolean(this.configService.get<string>('app.emailWebhookUrl'));
      const emailRequired = this.configService.get<string>('app.nodeEnv') === 'production' || smtpConfigured || webhookConfigured;
      const emailStatus = !emailRequired && emailProvider === 'missing' ? 'not_required' : emailProvider;
      const readinessStatuses = [
        database,
        storageStatus,
        redisStatus,
        bullmqStatus,
        workerStatus,
        ...(clamavRequired ? [clamav] : []),
        ...(clamavRequired && this.configService.get<string>('app.nodeEnv') === 'production' ? [this.clamavSignatureStatus] : []),
        keycloak,
        collabora,
        emailStatus,
      ];
      const status = readinessStatuses.every((value) => this.isHealthy(value)) ? 'ok' : 'degraded';

      return {
        status,
        database,
        storage: storageStatus,
        redis: redisStatus,
        bullmq: bullmqStatus,
        antivirusWorker: workerStatus,
        workerHeartbeat,
        clamav,
        clamavSignatures: this.clamavSignatureStatus,
        clamavSignatureAgeSeconds: Number.isFinite(this.clamavSignatureAge) ? this.clamavSignatureAge : null,
        queueDepth: totalWaiting,
        queueActive: totalActive,
        queueFailed: totalFailed,
        largeQueueDepth: largeQueueCounts.waiting,
        largeQueueActive: largeQueueCounts.active,
        largeQueueFailed: largeQueueCounts.failed,
        storageUsedBytes: storage[0]?.used ?? '0',
        storageQuotaBytes: storage[0]?.quota ?? '0',
        keycloak,
        collabora,
        smtp: smtpConfigured ? emailProvider : 'not_configured',
        emailProvider: emailStatus,
      };
    } finally {
      await queue.close();
      await largeQueue.close();
      await Promise.all(additionalQueues.map(item=>item.close()));
    }
  }

  async metrics(): Promise<string> {
    const health = await this.check();
    const up = health.status === 'ok' ? 1 : 0;

    const queueDepth = Number(health.queueDepth ?? 0);
    const queueFailed = Number(health.queueFailed ?? 0);
    const storageUsed = Number(health.storageUsedBytes ?? 0);
    const storageQuota = Number(health.storageQuotaBytes ?? 0);
    let operationsObserved = 1;
    const [operations] = await this.dataSource.query(`SELECT
      (SELECT count(*) FROM object_cleanup_ledger WHERE status IN ('PENDING','BLOCKED')) AS cleanup,
      (SELECT count(*) FROM email_outbox WHERE status<>'SENT') AS mail_pending,
      (SELECT count(*) FROM email_outbox WHERE status='FAILED' AND attempts>=8) AS mail_failed,
      (SELECT count(*) FROM esign_envelopes WHERE status IN ('CREATED','ERROR') AND created_at<now()-interval '10 minutes') AS signing_stuck,
      (SELECT count(*) FROM scan_storage_transfers WHERE status<>'CLEANED') AS transfers`).catch(()=>{operationsObserved=0;return[{}];});
    let backupAge = NaN; let backupRemote = 0;
    const statusFile = this.configService.get<string>('BACKUP_STATUS_FILE');
    if (statusFile) {
      try { const status=JSON.parse(await readFile(statusFile,'utf8')); const timestamp=new Date(status.completedAt).getTime(); if (Number.isFinite(timestamp)) backupAge=Math.max(0,(Date.now()-timestamp)/1000); backupRemote=status.remoteCopied===true?1:0; } catch { /* missing backup evidence remains unknown */ }
    }

    return [
      '# HELP dms_up Service availability status (1 = up, 0 = down)',
      '# TYPE dms_up gauge',
      `dms_up ${up}`,
      '# HELP dms_queue_depth Number of waiting jobs',
      '# TYPE dms_queue_depth gauge',
      `dms_queue_depth ${queueDepth}`,
      '# HELP dms_queue_failed Number of failed jobs',
      '# TYPE dms_queue_failed gauge',
      `dms_queue_failed ${queueFailed}`,
      '# HELP dms_storage_used_bytes Total workspace storage used bytes',
      '# TYPE dms_storage_used_bytes gauge',
      `dms_storage_used_bytes ${storageUsed}`,
      '# HELP dms_storage_quota_bytes Total workspace storage quota bytes',
      '# TYPE dms_storage_quota_bytes gauge',
      `dms_storage_quota_bytes ${storageQuota}`,
      `dms_operations_observed ${operationsObserved}`,
      `dms_cleanup_pending ${operations.cleanup ?? 'NaN'}`,
      `dms_email_pending ${operations.mail_pending ?? 'NaN'}`,
      `dms_email_dead_letter ${operations.mail_failed ?? 'NaN'}`,
      `dms_signing_stuck ${operations.signing_stuck ?? 'NaN'}`,
      `dms_scan_transfers_pending ${operations.transfers ?? 'NaN'}`,
      `dms_backup_configured ${statusFile ? 1 : 0}`,
      `dms_backup_age_seconds ${backupAge}`,
      `dms_backup_remote_copied ${backupRemote}`,
      `dms_clamav_signature_age_seconds ${this.clamavSignatureAge}`,
      `dms_clamav_signatures_observed ${Number.isFinite(this.clamavSignatureAge) ? 1 : 0}`,
      `dms_clamav_signature_max_age_seconds ${Number(this.configService.get('CLAMAV_MAX_SIGNATURE_AGE_HOURS') ?? 48)*3600}`,
      `dms_clamav_required ${this.configService.get<boolean>('app.clamavRequired') ? 1 : 0}`,
      ...this.metricsService.render(),
    ].join('\n');
  }
}
