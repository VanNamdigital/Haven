import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { PluginReleaseEntity } from '@entities/plugin-release.entity';
import { StorageService } from '@modules/storage/storage.service';
import { AuditService } from '@modules/audit/audit.service';
type Actor = { id: string; roles: string[] };
@Injectable()
export class PluginBuildsService {
  constructor(private readonly db: DataSource, private readonly storage: StorageService, private readonly audit: AuditService) {}
  private authorize(actor: Actor): void { if (!actor.roles.includes('super_admin')) throw new ForbiddenException('Super Admin is required.'); }
  async list(actor: Actor): Promise<unknown> { this.authorize(actor); return this.db.query('SELECT id,candidate_id,revision,status,evidence,error,created_at,completed_at FROM plugin_release_builds ORDER BY created_at DESC LIMIT 100'); }
  async request(actor: Actor, candidateId: string, revision: string): Promise<unknown> {
    this.authorize(actor);
    if (typeof revision !== 'string' || !/^[a-f0-9]{40}$/.test(revision)) throw new BadRequestException('An immutable Git revision is required.');
    return this.db.transaction(async manager => {
      const candidate = await manager.getRepository(PluginReleaseEntity).findOne({ where: { id: candidateId }, lock: { mode: 'pessimistic_write' } });
      if (candidate?.status !== 'APPROVED') throw new BadRequestException('Approve the candidate before requesting a build.');
      const [existing] = await manager.query("SELECT id,status FROM plugin_release_builds WHERE candidate_id=$1 AND revision=$2 AND status IN ('QUEUED','BUILDING','BUILT') ORDER BY created_at DESC LIMIT 1", [candidateId, revision]);
      if (existing) return existing;
      const [build] = await manager.query('INSERT INTO plugin_release_builds(candidate_id,revision,requested_by) VALUES($1,$2,$3) RETURNING id,status', [candidateId, revision, actor.id]);
      await this.audit.log({ workspaceId: null, userId: actor.id, action: 'plugin.build.request', resourceType: 'plugin_build', resourceId: build.id, details: { candidateId, revision } }, manager);
      return build;
    });
  }
  async claim(actor: Actor): Promise<unknown> {
    this.authorize(actor);
    return this.db.transaction(async manager => {
      await manager.query("UPDATE plugin_release_builds SET status='FAILED',error='Build runner lease expired.',completed_at=now() WHERE status='BUILDING' AND lease_until<now()");
      const [build] = await manager.query("SELECT b.*,p.sha256,p.plugin_id,p.version FROM plugin_release_builds b JOIN plugin_releases p ON p.id=b.candidate_id WHERE b.status='QUEUED' AND p.status='APPROVED' ORDER BY b.created_at FOR UPDATE OF b SKIP LOCKED LIMIT 1");
      if (!build) return null;
      const token = randomUUID();
      await manager.query("UPDATE plugin_release_builds SET status='BUILDING',claimed_by=$2,lease_token=$3,lease_until=now()+interval '30 minutes' WHERE id=$1", [build.id, actor.id, token]);
      await this.audit.log({ workspaceId: null, userId: actor.id, action: 'plugin.build.claim', resourceType: 'plugin_build', resourceId: build.id, details: { revision: build.revision } }, manager);
      return { id: build.id, candidateId: build.candidate_id, revision: build.revision, candidateSha256: build.sha256, pluginId: build.plugin_id, version: build.version, leaseToken: token };
    });
  }
  async finish(actor: Actor, id: string, token: string, file: { buffer: Buffer } | undefined, metadata: string): Promise<unknown> {
    this.authorize(actor);
    if (!file?.buffer?.length || file.buffer.length > 64 * 1024 * 1024 || metadata.length > 8192) throw new BadRequestException('Bounded build artifact and metadata are required.');
    let evidence: Record<string, unknown>;
    try { evidence = JSON.parse(metadata); } catch { throw new BadRequestException('Invalid build evidence.'); }
    if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence) || !/^[a-f0-9]{64}$/.test(String(evidence.catalogSha256)) || !/^.+@sha256:[a-f0-9]{64}$/.test(String(evidence.builderImage))) throw new BadRequestException('Catalog hash and immutable builder image are required.');
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    const [lease] = await this.db.query('SELECT * FROM plugin_release_builds WHERE id=$1 AND claimed_by=$2 AND lease_token=$3', [id, actor.id, token]);
    if (!lease || !['BUILDING', 'BUILT'].includes(lease.status) || (lease.status === 'BUILDING' && new Date(lease.lease_until).getTime() < Date.now())) throw new ForbiddenException('Build lease is unavailable.');
    const directory = await mkdtemp(path.join(os.tmpdir(), 'haven-build-inspection-'));
    try {
      const archive = path.join(directory, 'artifact.tgz'); await writeFile(archive, file.buffer);
      const { stdout } = await promisify(execFile)(process.execPath, ['--max-old-space-size=256', path.resolve(__dirname, '../../runtime/haven-plugin.mjs'), 'inspect-build', archive], { timeout: 30_000, maxBuffer: 8192, windowsHide: true });
      const inspected = JSON.parse(stdout);
      for (const key of ['revision', 'candidateSha256', 'catalogSha256', 'builderImage']) if (inspected[key] !== evidence[key]) throw new BadRequestException('Archive evidence does not match upload metadata.');
    } catch { throw new BadRequestException('Release artifact inspection failed.'); }
    finally { await rm(directory, { recursive: true, force: true }); }
    // Persist the artifact before marking the build successful. The row owns
    // its content address even if acknowledgement is lost.
    const storageKey = `plugin-builds/${id}/${sha256}.tgz`;
    await this.storage.scheduleObjectCleanup('processed', storageKey, 'plugin-build-compensation', undefined, 24 * 60 * 60_000);
    await this.storage.putProcessedObject(storageKey, file.buffer, 'application/gzip');
    return this.db.transaction(async manager => {
      const [build] = await manager.query('SELECT * FROM plugin_release_builds WHERE id=$1 FOR UPDATE', [id]);
      if (!build || build.claimed_by !== actor.id || build.lease_token !== token) throw new ForbiddenException('Build lease mismatch.');
      if (build.status === 'BUILT' && build.evidence?.sha256 === sha256) return { id, status: 'BUILT' };
      const candidate = await manager.getRepository(PluginReleaseEntity).findOneBy({ id: build.candidate_id });
      if (!candidate || build.status !== 'BUILDING' || new Date(build.lease_until).getTime() < Date.now() || evidence.revision !== build.revision || evidence.candidateSha256 !== candidate.sha256) throw new BadRequestException('Build lease or source evidence is invalid.');
      const safeEvidence = { revision: build.revision, candidateSha256: candidate.sha256, catalogSha256: evidence.catalogSha256, builderImage: evidence.builderImage, storageKey, sha256, sizeBytes: file.buffer.length };
      await manager.query("UPDATE plugin_release_builds SET status='BUILT',evidence=$2::jsonb,completed_at=now(),error=NULL WHERE id=$1", [id, JSON.stringify(safeEvidence)]);
      await this.audit.log({ workspaceId: null, userId: actor.id, action: 'plugin.build.complete', resourceType: 'plugin_build', resourceId: id, details: safeEvidence }, manager);
      return { id, status: 'BUILT', evidence: safeEvidence };
    });
  }
  async fail(actor: Actor, id: string, token: string): Promise<void> {
    this.authorize(actor);
    const result = await this.db.query("WITH changed AS (UPDATE plugin_release_builds SET status='FAILED',completed_at=now(),error='Isolated build failed; inspect runner logs.' WHERE id=$1 AND claimed_by=$2 AND lease_token=$3 AND status='BUILDING' RETURNING id) SELECT id FROM changed", [id, actor.id, token]);
    if (!result.length) throw new BadRequestException('Build lease is not active.');
    await this.audit.log({ workspaceId: null, userId: actor.id, action: 'plugin.build.fail', resourceType: 'plugin_build', resourceId: id });
  }
  async download(actor: Actor, id: string): Promise<Buffer> {
    this.authorize(actor);
    const [build] = await this.db.query("SELECT evidence FROM plugin_release_builds WHERE id=$1 AND status='BUILT'", [id]);
    if (!build) throw new NotFoundException('Completed build not found.');
    const bytes = await this.storage.readProcessedObject(build.evidence.storageKey);
    if (createHash('sha256').update(bytes).digest('hex') !== build.evidence.sha256) throw new BadRequestException('Artifact integrity mismatch.');
    await this.audit.log({ workspaceId: null, userId: actor.id, action: 'plugin.build.download', resourceType: 'plugin_build', resourceId: id });
    return bytes;
  }
}
