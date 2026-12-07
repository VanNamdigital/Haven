import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { DataSource } from 'typeorm';
import { checkRetentionRaces } from './check-retention-races.mjs';
import { checkVersionRetention } from './check-version-retention.mjs';
import { checkQuarantineCleanup } from './check-quarantine-cleanup.mjs';
import { checkCleanScanBoundaries } from './check-clean-scan-boundaries.mjs';
import { checkFolderGovernance } from './check-folder-governance.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const load = (file) => require(path.join(root, 'backend/dist', file));
const { entities } = load('modules/database/entities.registry');
const { MIGRATIONS } = load('migrations');
const { AuditService } = load('modules/audit/audit.service');
const { auditHash } = load('modules/audit/audit-hash');
const { assertRuntimeDatabaseRole } = load('modules/database/runtime-role.guard');
const { AuditLogEntity, UserEntity, WorkspaceEntity } = load('entities');
const container = `haven-audit-check-${process.pid}-${randomUUID().slice(0, 8)}`;
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const checks = [];
let db;
let started = false;
try {
  docker('run', '-d', '--rm', '--name', container, '-p', '127.0.0.1::5432',
    '-e', 'POSTGRES_PASSWORD=audit-test', '-e', 'POSTGRES_DB=audit_test', 'postgres:16-alpine');
  started = true;
  const port = docker('port', container, '5432/tcp').split(':').at(-1);
  db = new DataSource({ type: 'postgres', url: `postgres://postgres:audit-test@127.0.0.1:${port}/audit_test`, entities, migrations: MIGRATIONS, synchronize: false });
  for (let attempt = 0; ; attempt++) {
    try { await db.initialize(); break; } catch (error) {
      if (attempt >= 100) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  // A real legacy row is inserted before migration to prove hashes are retained.
  const integrityMigration = MIGRATIONS.find((migration) => migration.name.startsWith('AuditChainIntegrity'));
  assert.ok(integrityMigration);
  const legacyMigrations = MIGRATIONS.slice(0, MIGRATIONS.indexOf(integrityMigration));
  db.setOptions({ migrations: legacyMigrations });
  await db.runMigrations();
  const legacyPayload = { prevHash: null, workspaceId: null, userId: null, action: 'legacy', resourceType: 'test', resourceId: 'legacy', details: {}, timestamp: '2026-01-01T00:00:00.000Z' };
  const legacyHash = auditHash(legacyPayload, 1);
  await db.query('INSERT INTO audit_logs(action,resource_type,resource_id,curr_hash,created_at) VALUES($1,$2,$3,$4,$5)', ['legacy', 'test', 'legacy', legacyHash, legacyPayload.timestamp]);
  db.setOptions({ migrations: MIGRATIONS });
  await db.runMigrations();
  assert.equal((await db.query("SELECT curr_hash,hash_version FROM audit_logs WHERE action='legacy'"))[0].curr_hash, legacyHash);
  checks.push('migration preserves historical payload/hash and accepts v1');
  const service = new AuditService(db.getRepository(AuditLogEntity), db);
  const user = await db.getRepository(UserEntity).save({ keycloakId: randomUUID(), email: 'audit@example.test', name: 'Audit test' });
  const workspace = await db.getRepository(WorkspaceEntity).save({ name: 'Audit test', type: 'project', createdBy: user.id });
  const otherWorkspace = await db.getRepository(WorkspaceEntity).save({ name: 'Other audit chain', type: 'project', createdBy: user.id });
  const event = (workspaceId = null, action = 'audit.test') => ({ workspaceId, userId: user.id, action, resourceType: 'test', resourceId: 'test', details: { z: 1, a: { longKey: 'long', b: 2 }, array: [{ z: 1, a: 2 }] } });
  await service.log(event(workspace.id));
  await service.log(event(otherWorkspace.id));
  await service.log(event());
  assert.equal((await service.verifyChain()).valid, true);
  checks.push('global/workspace isolation and nested JSONB key order');
  await Promise.all(Array.from({ length: 48 }, (_, index) => service.log(event([workspace.id, otherWorkspace.id, null][index % 3], `concurrent.${index}`))));
  assert.equal((await service.verifyChain()).valid, true);
  checks.push('48 concurrent writers across independent chains');
  // Two writes in one transaction can share a millisecond; sequence orders them.
  const fixed = '2026-10-03T00:00:00.000Z';
  await db.transaction(async (manager) => {
    const repo = manager.getRepository(AuditLogEntity);
    const previous = await repo.findOne({ where: { workspaceId: workspace.id }, order: { chainSequence: 'DESC' } });
    let prevHash = previous.currHash;
    for (let index = 0; index < 3; index++) {
      const payload = { ...event(workspace.id, `same-time.${index}`), prevHash, timestamp: fixed };
      const currHash = auditHash(payload, 2);
      await repo.save(repo.create({ ...payload, hashVersion: 2, currHash, createdAt: new Date(fixed) }));
      prevHash = currHash;
    }
  });
  assert.equal((await service.verifyChain()).valid, true);
  checks.push('equal and backwards timestamps do not reorder new chains');
  const before = await db.getRepository(AuditLogEntity).count();
  await assert.rejects(() => db.transaction(async (manager) => { await service.log(event(null, 'rolled-back'), manager); throw new Error('rollback fixture'); }));
  assert.equal(await db.getRepository(AuditLogEntity).count(), before);
  checks.push('audit rolls back with owning transaction');
  execFileSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'audit_test', '-v', 'runtime_role=audit_runtime'], {
    input: readFileSync(path.join(root, 'infrastructure/database/runtime-role.sql')), stdio: ['pipe', 'pipe', 'pipe'],
  });
  await db.query("ALTER ROLE audit_runtime LOGIN PASSWORD 'audit-runtime-test'");
  const runtime = new DataSource({ type: 'postgres', url: `postgres://audit_runtime:audit-runtime-test@127.0.0.1:${port}/audit_test`, entities, synchronize: false });
  await runtime.initialize();
  try {
    await assertRuntimeDatabaseRole(runtime);
    await assert.rejects(() => assertRuntimeDatabaseRole(db), /non-owner/);
    const runtimeAudit = new AuditService(runtime.getRepository(AuditLogEntity), runtime);
    await runtimeAudit.log(event(null, 'runtime-insert'));
    for (const mutation of ['UPDATE audit_logs SET action=action', 'DELETE FROM audit_logs', 'TRUNCATE audit_logs']) {
      await assert.rejects(() => runtime.query(mutation));
      // Triggers also catch accidental writes by a table owner using normal SQL.
      await assert.rejects(() => db.query(mutation), /append-only/);
    }
    await assert.rejects(() => runtime.query('ALTER TABLE audit_logs DISABLE TRIGGER ALL'));
  } finally { await runtime.destroy(); }
  checks.push('non-owner runtime can append/read; cannot mutate or disable triggers');
  await service.log({ ...event(workspace.id), userId: null });
  await db.getRepository(WorkspaceEntity).delete(workspace.id);
  await db.getRepository(WorkspaceEntity).delete(otherWorkspace.id);
  await db.getRepository(UserEntity).delete(user.id);
  assert.equal((await service.verifyChain()).valid, true);
  checks.push('workspace/user deletion preserves hashed historical identities');
  await db.transaction(async (manager) => {
    const previous = (await manager.query('SELECT curr_hash FROM audit_logs WHERE workspace_id IS NULL ORDER BY chain_sequence DESC LIMIT 1'))[0].curr_hash;
    await manager.query('INSERT INTO audit_logs(action,resource_type,resource_id,prev_hash,curr_hash,hash_version) VALUES($1,$2,$3,$4,$5,2)', ['tampered', 'test', 'test', previous, 'invalid']);
    assert.equal((await new AuditService(manager.getRepository(AuditLogEntity), db).verifyChain()).valid, false);
    // Remove this corrupt fixture by rolling back; never mutate existing audit.
    throw new Error('rollback tampered fixture');
  }).catch((error) => { assert.equal(error.message, 'rollback tampered fixture'); });
  assert.equal((await service.verifyChain()).valid, true);
  checks.push('corrupt hash detected without rewriting historical evidence');
  await db.transaction(async (manager) => {
    for (let index = 0; index < 1005; index++) await service.log({ ...event(null, 'export.fixture'), userId: null }, manager);
  });
  const exported = await service.exportEntries({ action: 'export.fixture' });
  assert.equal(exported.items.length, 1005);
  assert.equal(new Set(exported.items.map((row) => row.id)).size, 1005);
  assert.equal((await service.query({ action: 'export.fixture', limit: 9999 })).items.length, 1000);
  assert.equal((await service.exportEntries({ action: 'export.fixture', limit: 17, offset: 5 })).items.length, 17);
  assert.equal((await service.query({ to: '2000-01-01T00:00:00.000Z' })).total, 0);
  assert.equal((await service.verifyChain()).valid, true);
  checks.push('export >1000 without duplicates; list cap, explicit export limit/offset, upper date bound');
  checks.push(...await checkRetentionRaces(db, root, service));
  checks.push(...await checkVersionRetention(db, root, service));
  checks.push(...await checkQuarantineCleanup(db, root, service));
  checks.push(...await checkCleanScanBoundaries(db, root));
  checks.push(...await checkFolderGovernance(db, root, service));
  const report = { checkedAt: new Date().toISOString(), container, checks, verification: await service.verifyChain(), productionModified: false };
  const output = path.join(root, 'output/production-signoff/2026-10-03-hardening');
  mkdirSync(output, { recursive: true });
  writeFileSync(path.join(output, 'audit-integration.json'), JSON.stringify(report, null, 2));
  console.log(`Audit integrity integration passed (${checks.length} checks). Production was not modified.`);
} finally {
  if (db?.isInitialized) await db.destroy();
  if (started) docker('rm', '-f', container);
}
