import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import * as os from 'node:os';
import * as path from 'node:path';
import { PluginReleaseEntity } from '@entities/plugin-release.entity';
import { StorageService } from '@modules/storage/storage.service';
import { AuditService } from '@modules/audit/audit.service';

type Actor = { id: string; roles?: string[] };
const exec = promisify(execFile);

@Injectable()
export class PluginReleasesService {
  constructor(private readonly db: DataSource, private readonly storage: StorageService, private readonly audit: AuditService) {}
  private authorize(actor: Actor): void {
    if (!actor.roles?.includes('super_admin')) throw new ForbiddenException({ errorCode: 'SUPER_ADMIN_REQUIRED', message: 'Plugin releases require Super Admin access.' });
  }
  async list(actor: Actor): Promise<unknown> {
    this.authorize(actor);
    const catalog = JSON.parse(await readFile(path.resolve(__dirname, '../../generated/plugin-packages.registry.json'), 'utf8'));
    return { catalog: catalog.plugins, candidates: await this.db.getRepository(PluginReleaseEntity).find({ order: { createdAt: 'DESC' }, take: 100 }) };
  }
  async upload(actor: Actor, file?: { buffer: Buffer; originalname: string }): Promise<PluginReleaseEntity> {
    this.authorize(actor);
    if (!file?.buffer?.length || file.buffer.length > 64 * 1024 * 1024 || !file.originalname.endsWith('.tgz')) throw new BadRequestException('Select a .tgz package up to 64 MiB.');
    const digest = createHash('sha256').update(file.buffer).digest('hex');
    const existing = await this.db.getRepository(PluginReleaseEntity).findOneBy({ sha256: digest });
    if (existing) return existing;
    const directory = await mkdtemp(path.join(os.tmpdir(), 'haven-plugin-validation-'));
    let validation: { manifest: Record<string, unknown>; fileCount: number; unpackedBytes: number };
    try {
      const archive = path.join(directory, 'candidate.tgz');
      await writeFile(archive, file.buffer, { flag: 'wx' });
      const script = path.resolve(__dirname, '../../runtime/haven-plugin.mjs');
      const { stdout } = await exec(process.execPath, ['--max-old-space-size=256', script, 'inspect', archive], { timeout: 30_000, maxBuffer: 1024 * 1024, windowsHide: true });
      validation = JSON.parse(stdout);
    } catch {
      throw new BadRequestException({ errorCode: 'PLUGIN_PACKAGE_INVALID', message: 'Package validation failed: archive, compatibility, modules or integrity is invalid.' });
    } finally { await rm(directory, { recursive: true, force: true }); }
    const catalogBytes = await readFile(path.resolve(__dirname, '../../generated/plugin-packages.registry.json'));
    const catalog = JSON.parse(catalogBytes.toString()) as { plugins: Array<{ id: string; modules: Array<{ id: string }> }> };
    const modules = validation.manifest.modules as Array<{ id: string }>;
    const occupied = new Set(catalog.plugins.filter(plugin => plugin.id !== validation.manifest.id).flatMap(plugin => plugin.modules.map(module => module.id)));
    if (modules.some(module => occupied.has(module.id))) throw new BadRequestException('Plugin module ID conflicts with the installed catalog.');
    const storageKey = `plugin-releases/${digest}.tgz`;
    await this.storage.scheduleObjectCleanup('processed', storageKey, 'plugin-candidate-compensation', undefined, 24 * 60 * 60_000);
    // Content-addressed object: upload never imports or executes package code.
    await this.storage.putProcessedObject(storageKey, file.buffer, 'application/gzip');
    return this.db.transaction(async manager => {
      const repo = manager.getRepository(PluginReleaseEntity);
      const record = repo.create({ pluginId: String(validation.manifest.id), version: String(validation.manifest.version), sha256: digest, storageKey, uploadedBy: actor.id, status: 'VALIDATED', manifest: validation.manifest, validation: { fileCount: validation.fileCount, unpackedBytes: validation.unpackedBytes, integrityVerified: true, publisherTrust: 'REVIEW_REQUIRED', dryRun: true, catalogCollisionChecked: true, sourceCatalogSha256: createHash('sha256').update(catalogBytes).digest('hex') }, reviewedBy: null, review: null });
      await repo.createQueryBuilder().insert().values({ ...record, manifest: () => ':manifest', validation: () => ':validation' }).setParameters({ manifest: JSON.stringify(record.manifest), validation: JSON.stringify(record.validation) }).orIgnore().execute();
      const saved = await repo.findOneByOrFail({ sha256: digest });
      await this.audit.log({ workspaceId: null, userId: actor.id, action: 'plugin.release.upload', resourceType: 'plugin_release', resourceId: saved.id, details: { sha256: digest, pluginId: saved.pluginId, version: saved.version } }, manager);
      return saved;
    });
  }
  async reviewCandidate(actor: Actor, id: string, approved: boolean, note: string): Promise<PluginReleaseEntity> {
    this.authorize(actor);
    if (typeof note !== 'string' || !note.trim() || note.length > 2000) throw new BadRequestException('A publisher/integrity review note is required.');
    return this.db.transaction(async manager => {
      const repo = manager.getRepository(PluginReleaseEntity);
      const candidate = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!candidate) throw new NotFoundException('Release candidate not found.');
      if (candidate.status !== 'VALIDATED') throw new BadRequestException('This candidate has already been reviewed.');
      candidate.status = approved ? 'APPROVED' : 'REJECTED';
      candidate.review = note.trim(); candidate.reviewedBy = actor.id;
      await repo.save(candidate);
      await this.audit.log({ workspaceId: null, userId: actor.id, action: 'plugin.release.review', resourceType: 'plugin_release', resourceId: id, details: { status: candidate.status, sha256: candidate.sha256 } }, manager);
      return candidate;
    });
  }
  async download(actor: Actor, id: string): Promise<Buffer> {
    this.authorize(actor);
    const candidate = await this.db.getRepository(PluginReleaseEntity).findOneBy({ id });
    if (!candidate || candidate.status !== 'APPROVED') throw new NotFoundException('Approved release candidate not found.');
    const bytes = await this.storage.readProcessedObject(candidate.storageKey);
    if (createHash('sha256').update(bytes).digest('hex') !== candidate.sha256) throw new BadRequestException('Release package integrity changed.');
    await this.audit.log({ workspaceId: null, userId: actor.id, action: 'plugin.release.download', resourceType: 'plugin_release', resourceId: id, details: { sha256: candidate.sha256 } });
    return bytes;
  }
}
