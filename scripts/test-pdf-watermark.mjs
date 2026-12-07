// Disposable infrastructure integration: actual migrations, Redis queue, MinIO and renderer.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { DataSource } from 'typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { hash } from 'bcryptjs';
import { checkQuarantineMinio } from './check-quarantine-minio.mjs';
import { checkTrashMinio } from './check-trash-minio.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const requireBackend = createRequire(path.join(root, 'backend/package.json'));
const { TypeOrmModule } = requireBackend('@nestjs/typeorm');
const { ScheduleModule } = requireBackend('@nestjs/schedule');
const load = (relative) => require(path.join(root, 'backend/dist', relative));
const E = load('entities');
const { entities } = load('modules/database/entities.registry');
const { MIGRATIONS } = load('migrations');
const { StorageService } = load('modules/storage/storage.service');
const { PresetBindingService } = load('modules/platform/presets/preset-binding.service');
const { emptyPresetSchema } = load('modules/platform/presets/preset-types');
const { PdfDeliveryService, derivativeId } = load('platform/delivery/pdf-delivery.service');
const { PdfDeliveryModule } = load('platform/delivery/pdf-delivery.module');
const { QuarantineCleanupModule } = load('modules/files/quarantine-cleanup.module');
const { QuarantineCleanupService } = load('modules/files/services/quarantine-cleanup.service');
const { PdfRenderer } = load('generated/plugins/haven-pdf-watermark/backend/index');
const { pluginModules } = load('generated/plugins.registry');
const { FileQueryService } = load('modules/files/services/file-query.service');
const { FileSecurityService } = load('modules/files/services/file-security.service');
const { FileDownloadService } = load('modules/files/services/file-download.service');
const { SharesService } = load('modules/shares/shares.service');
const { FileWopiService } = load('platform/preview/file-wopi.service');
const { FilePreviewContentService } = load('platform/preview/file-preview-content.service');
const prefix = `haven-watermark-check-${process.pid}`;
const started = [];
let database;
let delivery;
let api;
let workerContext;
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const pause = () => new Promise((resolve) => setTimeout(resolve, 250));
async function until(action) {
  let error;
  for (let attempt = 0; attempt < 160; attempt++) {
    try { return await action(); } catch (failure) { error = failure; await pause(); }
  }
  throw error;
}
function start(name, port, image, args = [], env = []) {
  const container = `${prefix}-${name}`;
  docker('run', '-d', '--rm', '--name', container, '-p', `127.0.0.1::${port}`, ...env.flatMap((value) => ['-e', value]), image, ...args);
  started.push(container);
  return Number(docker('port', container, `${port}/tcp`).split(':').at(-1));
}
async function errorCode(action, code) {
  await assert.rejects(action, (error) => error.getResponse?.().errorCode === code, code);
}
async function contents(stream) { const chunks = []; for await (const chunk of stream) chunks.push(chunk); return Buffer.concat(chunks); }

try {
  const minioImage = process.env.MINIO_TEST_IMAGE ?? 'haven-minio:2025-02-18-source';
  if (!process.env.MINIO_TEST_IMAGE) docker('build', '-f', 'infrastructure/minio/Dockerfile', '-t', minioImage, root);
  const pg = start('postgres', 5432, 'postgres:16-alpine', [], ['POSTGRES_PASSWORD=watermark-test', 'POSTGRES_DB=watermark']);
  const redis = start('redis', 6379, 'redis:7-alpine');
  const minio = start('minio', 9000, minioImage, ['server', '/data'], ['MINIO_ROOT_USER=watermark-test', 'MINIO_ROOT_PASSWORD=watermark-test-password']);
  database = new DataSource({ type: 'postgres', url: `postgres://postgres:watermark-test@127.0.0.1:${pg}/watermark`, entities, migrations: MIGRATIONS, synchronize: false });
  await until(() => database.initialize());
  await database.runMigrations();
  await until(async () => { const response = await fetch(`http://127.0.0.1:${minio}/minio/health/live`); assert.equal(response.status, 200); });
  const settings = {
    redisUrl: `redis://127.0.0.1:${redis}`, jobWorkerEnabled: true,
    minioEndpoint: `127.0.0.1:${minio}`, minioRegion: 'us-east-1', minioAccessKey: 'watermark-test', minioSecretKey: 'watermark-test-password',
    minioBucketFiles: 'files', minioBucketTemp: 'temp', minioBucketProcessed: 'processed', minioBucketQuarantine: 'quarantine', minioEnableBucketVersioning: false,
    routeTokenSecret: randomUUID(), apiPublicUrl: 'http://localhost:3000', presignedUrlExpirySeconds: 300,
  };
  const config = new ConfigService({ app: settings });
  const apiConfig = new ConfigService({ app: { ...settings, jobWorkerEnabled: false } });
  const storage = new StorageService(config, database);
  await storage.onModuleInit();
  const repo = (entity) => database.getRepository(entity);
  const user = await repo(E.UserEntity).save({ keycloakId: randomUUID(), email: 'watermark@example.test', name: 'Watermark test' });
  const workspace = await repo(E.WorkspaceEntity).save({ name: 'Watermark test', type: 'project', createdBy: user.id });
  const folder = await repo(E.FolderEntity).save({ name: 'Root', path: '/', workspaceId: workspace.id, createdBy: user.id, updatedBy: user.id });
  const source = await PDFDocument.create();
  source.addPage([600, 800]).drawText('Original document - page 1', { x: 40, y: 740 });
  source.addPage([800, 600]).drawText('Original document - page 2', { x: 40, y: 540 });
  const original = Buffer.from(await source.save());
  const file = await repo(E.FileEntity).save({ name: 'sample.pdf', extension: 'pdf', mimeType: 'application/pdf', sizeBytes: String(original.length), workspaceId: workspace.id, folderId: folder.id, createdBy: user.id, updatedBy: user.id, antivirusScanStatus: E.AntivirusScanStatus.CLEAN });
  const key = `${workspace.id}/original.pdf`;
  await storage.putObject(key, original, 'application/pdf');
  const version = await repo(E.FileVersionEntity).save({ fileId: file.id, versionNumber: 1, storageKey: key, sizeBytes: String(original.length), mimeType: 'application/pdf', checksum: createHash('sha256').update(original).digest('hex'), isCurrent: true, createdBy: user.id });
  file.currentVersionId = version.id;
  await repo(E.FileEntity).save(file);
  const schema = { ...emptyPresetSchema(), uiModules: [{ key: 'watermark', enabled: true, config: { watermarkText: 'CONFIDENTIAL', opacity: 30 } }] };
  const preset = await repo(E.PresetDefinitionEntity).save({ key: 'watermark-test', name: 'Watermark test', semver: '1.0.0', schema });
  const binding = await repo(E.WorkspacePresetBindingEntity).save({ workspaceId: workspace.id, presetId: preset.id, presetSemver: '1.0.0', schemaSnapshot: schema });
  const bindings = new PresetBindingService(repo(E.WorkspacePresetBindingEntity), repo(E.WorkspaceEntity), repo(E.PresetDefinitionEntity), database, { log: async () => undefined });
  const makeDelivery = (configuration, renderer = new PdfRenderer()) => new PdfDeliveryService(configuration, bindings, storage, repo(E.FileDerivativeEntity), repo(E.FileEntity), repo(E.FileVersionEntity), renderer);
  // Verify real Nest composition discovers the optional renderer and binds worker dependencies.
  class WorkerComposition {}
  Module({ imports: [
    ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ app: settings })] }),
    TypeOrmModule.forRoot({ type: 'postgres', url: `postgres://postgres:watermark-test@127.0.0.1:${pg}/watermark`, entities, synchronize: false }),
    ScheduleModule.forRoot(), PdfDeliveryModule, QuarantineCleanupModule, ...pluginModules,
  ] })(WorkerComposition);
  workerContext = await NestFactory.createApplicationContext(WorkerComposition, { logger: false, abortOnError: false });
  assert.ok(workerContext.get(QuarantineCleanupService));
  delivery = workerContext.get(PdfDeliveryService);
  api = makeDelivery(apiConfig);
  await api.onModuleInit();
  const audit = { log: async () => undefined };
  const security = new FileSecurityService(config, {}, audit);
  const query = new FileQueryService(repo(E.WorkspaceEntity), repo(E.FolderEntity), repo(E.FileEntity), repo(E.FileVersionEntity));
  const downloads = new FileDownloadService(storage, query, security, repo(E.FileVersionEntity), config, audit, api);
  const token = security.createWopiAccessToken({ fileId: file.id, workspaceId: workspace.id, versionId: version.id, userId: user.id, mode: 'view' }, 300);
  const queuedAt = performance.now();
  await errorCode(() => downloads.getProtectedFileStream(file.id, token), 'WATERMARK_PENDING');
  const delivered = await until(() => downloads.getProtectedFileStream(file.id, token));
  const watermarked = await contents(delivered.stream);
  const queueLatency = performance.now() - queuedAt;
  assert.notDeepEqual(watermarked, original);
  assert.equal((await PDFDocument.load(watermarked)).getPageCount(), 2);
  assert.deepEqual(await storage.readObject(key), original);
  const range = await downloads.getProtectedFileStream(file.id, token, 'bytes=0-19');
  assert.deepEqual(await contents(range.stream), watermarked.subarray(0, 20));
  assert.equal(range.range.contentRange, `bytes 0-19/${watermarked.length}`);
  await assert.rejects(() => downloads.getProtectedFileStream(file.id, `${token}tampered`));
  const sourcePort = {
    verifyWopiAccessToken: security.verifyWopiAccessToken.bind(security), resolveFileWithVersion: query.resolveFileWithVersion.bind(query),
    findVersion: async (fileId, versionId) => repo(E.FileVersionEntity).findOneBy({ id: versionId, fileId }),
    assertFileCleanForAction: security.assertFileCleanForAction.bind(security), assertVersionPromoted: security.assertVersionPromoted.bind(security),
  };
  const accessMock = { hasEffectivePermissions: async () => true };
  const wopi = new FileWopiService(config, sourcePort, accessMock, storage, api);
  assert.deepEqual((await wopi.getWopiFileContents(file.id, token)).buffer, watermarked);
  assert.equal((await wopi.getWopiFileInfo(file.id, token)).Size, watermarked.length);
  const editToken = security.createWopiAccessToken({ fileId: file.id, workspaceId: workspace.id, versionId: version.id, userId: user.id, mode: 'edit' }, 300);
  await errorCode(() => wopi.putWopiFileContents(file.id, editToken, null, 100), 'WATERMARK_WOPI_READ_ONLY');
  const preview = new FilePreviewContentService(storage, {}, sourcePort, api);
  await errorCode(() => preview.getProtectedThumbnailStream(file.id, token), 'WATERMARK_ALTERNATE_DELIVERY_BLOCKED');
  await errorCode(() => preview.getProtectedModelStream(file.id, token), 'WATERMARK_ALTERNATE_DELIVERY_BLOCKED');
  const publicToken = 'watermark-public-test';
  const link = await repo(E.PublicLinkEntity).save({ workspaceId: workspace.id, resourceType: 'file', resourceId: file.id, tokenHash: createHash('sha256').update(publicToken).digest('hex'), createdBy: user.id, downloadLimit: 1, passwordHash: await hash('open-sesame', 4) });
  const shares = new SharesService(repo(E.ShareEntity), repo(E.PublicLinkEntity), repo(E.FileEntity), repo(E.FileVersionEntity), repo(E.FolderEntity), repo(E.UserEntity), repo(E.WorkspaceEntity), repo(E.WorkspaceMemberEntity), audit, {}, storage, config, api);
  await assert.rejects(() => shares.downloadPublicLink(publicToken, { password: 'wrong' }));
  await errorCode(() => shares.downloadPublicLink(publicToken, { password: 'open-sesame' }), 'WATERMARK_PENDING');
  assert.equal((await repo(E.PublicLinkEntity).findOneBy({ id: link.id })).downloadCount, 0);
  const publicDownload = await until(() => shares.downloadPublicLink(publicToken, { password: 'open-sesame' }));
  assert.notDeepEqual(publicDownload.buffer, original);
  await errorCode(() => shares.downloadPublicLink(publicToken, { password: 'open-sesame' }), 'PUBLIC_LINK_EXHAUSTED');
  await repo(E.PublicLinkEntity).update(link.id, { downloadLimit: null, isRevoked: true });
  await errorCode(() => shares.downloadPublicLink(publicToken, { password: 'open-sesame' }), 'PUBLIC_LINK_NOT_FOUND');
  await repo(E.PublicLinkEntity).update(link.id, { isRevoked: false, expiresAt: new Date(Date.now() - 1000) });
  await errorCode(() => shares.downloadPublicLink(publicToken, { password: 'open-sesame' }), 'PUBLIC_LINK_EXPIRED');
  const withoutPlugin = makeDelivery(apiConfig, null);
  await errorCode(() => withoutPlugin.resolve(file, version, user.id), 'WATERMARK_UNAVAILABLE');
  const originalCache = derivativeId(workspace.id, version.id, user.id, { text: 'CONFIDENTIAL', opacity: 30 }, `${new PdfRenderer().revision}:identity-time-v1`);
  const cached = await repo(E.FileDerivativeEntity).findOneBy({ id: originalCache });
  await storage.deleteProcessedObject(cached.storageKey);
  await errorCode(() => downloads.getProtectedFileStream(file.id, token), 'WATERMARK_PENDING');
  await until(() => api.resolve(file, version, user.id));
  // Cache expiration deletes only derivatives and forces regeneration.
  await repo(E.FileDerivativeEntity).update(originalCache, { expiresAt: new Date(Date.now() - 1000) });
  await delivery.cleanExpired();
  await errorCode(() => downloads.getProtectedFileStream(file.id, token), 'WATERMARK_PENDING');
  await until(() => api.resolve(file, version, user.id));
  await repo(E.WorkspacePresetBindingEntity).update(binding.id, { schemaSnapshot: { ...schema, uiModules: [{ key: 'watermark', enabled: true, config: { watermarkText: 'INTERNAL', opacity: 40 } }] } });
  await errorCode(() => downloads.getProtectedFileStream(file.id, token), 'WATERMARK_PENDING');
  const changed = await until(() => downloads.getProtectedFileStream(file.id, token));
  assert.notDeepEqual(await contents(changed.stream), watermarked);
  await repo(E.PublicLinkEntity).update(link.id, { expiresAt: null });
  for (const status of Object.values(E.AntivirusScanStatus).filter(status => status !== E.AntivirusScanStatus.CLEAN)) {
    await repo(E.FileEntity).update(file.id, { antivirusScanStatus: status });
    await assert.rejects(() => downloads.getDownloadUrl({ id: user.id }, file.id, { workspaceId: workspace.id }), `${status}: authenticated download grant`);
    await assert.rejects(() => downloads.getProtectedFileStream(file.id, token), `${status}: protected download`);
    await assert.rejects(() => wopi.getWopiFileContents(file.id, token), `${status}: WOPI contents`);
    await assert.rejects(() => wopi.getWopiFileInfo(file.id, token), `${status}: WOPI metadata`);
    await assert.rejects(() => preview.getProtectedThumbnailStream(file.id, token), `${status}: thumbnail`);
    await assert.rejects(() => preview.getProtectedModelStream(file.id, token), `${status}: model`);
    await assert.rejects(() => shares.downloadPublicLink(publicToken, { password: 'open-sesame' }), `${status}: public download`);
  }
  await repo(E.FileEntity).update(file.id, { antivirusScanStatus: E.AntivirusScanStatus.CLEAN, isDeleted: true });
  await assert.rejects(() => downloads.getProtectedFileStream(file.id, token));
  await delivery.cleanExpired();
  assert.equal(await repo(E.FileDerivativeEntity).count(), 0);
  assert.deepEqual(await storage.readObject(key), original);
  const output = path.join(root, 'output/watermark');
  mkdirSync(output, { recursive: true });
  writeFileSync(path.join(output, 'original.pdf'), original);
  writeFileSync(path.join(output, 'watermarked.pdf'), watermarked);
  const renderDirectory = await mkdtemp(path.join(os.tmpdir(), 'haven-render-check-'));
  try {
    const input = path.join(renderDirectory, 'input.pdf');
    const rendered = path.join(renderDirectory, 'output.pdf');
    const large = await PDFDocument.create();
    for (let page = 0; page < 100; page++) large.addPage([600, 800]).drawText(`Test page ${page + 1}`, { x: 40, y: 740 });
    await writeFile(input, await large.save());
    const began = performance.now();
    await new PdfRenderer().render(input, rendered, 'CONFIDENTIAL', 30);
    assert.equal((await PDFDocument.load(await readFile(rendered))).getPageCount(), 100);
    console.log(`Synthetic PDF timings on this machine: 2-page queue-to-delivery ${Math.round(queueLatency)} ms; 100-page child render ${Math.round(performance.now() - began)} ms. Not a production SLA.`);
    await writeFile(input, Buffer.from('invalid PDF'));
    await assert.rejects(() => new PdfRenderer().render(input, rendered, 'CONFIDENTIAL', 30));
  } finally {
    assert.ok(path.resolve(renderDirectory).startsWith(`${path.resolve(os.tmpdir())}${path.sep}haven-render-check-`));
    await rm(renderDirectory, { recursive: true, force: true });
  }
  await checkQuarantineMinio(database, root, storage);
  await checkTrashMinio(database, root, storage);
  console.log('PDF watermark integration passed: migrations, async worker, MinIO, ranges, WOPI, public passwords/limits, policy changes, unavailable renderer, scan/delete gates and cache cleanup.');
} finally {
  await api?.onModuleDestroy();
  await workerContext?.close();
  if (database?.isInitialized) await database.destroy();
  for (const container of started.reverse()) docker('rm', '-f', container);
}
