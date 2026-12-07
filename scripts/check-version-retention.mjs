import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export async function checkVersionRetention(db, root, audit) {
  const require = createRequire(import.meta.url);
  const load = (file) => require(path.join(root, 'backend/dist', file));
  const E = load('entities');
  const { FileRetentionService } = load('modules/files/services/file-retention.service');
  const { FileReservationService } = load('modules/files/services/file-reservation.service');
  const { StoragePoolsService } = load('modules/storage-pools/storage-pools.service');
  const { FileSecurityService } = load('modules/files/services/file-security.service');
  const user = await db.getRepository(E.UserEntity).save({ keycloakId: randomUUID(), email: 'version-retention@example.test', name: 'Version retention fixture' });
  const workspace = await db.getRepository(E.WorkspaceEntity).save({ name: 'Version retention fixture', type: 'project', createdBy: user.id,
    versionRetentionMode: E.VersionRetentionMode.KEEP_LAST_N, versionRetentionValue: 1, retentionPolicy: { legalHoldEnabled: true, trashRetentionDays: 30 } });
  const folder = await db.getRepository(E.FolderEntity).save({ workspaceId: workspace.id, name: 'Root', path: '/', createdBy: user.id, updatedBy: user.id });
  const files = db.getRepository(E.FileEntity);
  const versions = db.getRepository(E.FileVersionEntity);
  const cleanup = db.getRepository(E.VersionRetentionCleanupEntity);
  const objects = new Set();
  let storageFailure = false;
  let deletionCalls = 0;
  const storage = { deleteObject: async (key) => {
    deletionCalls++;
    if (storageFailure) throw new Error('Injected object storage failure');
    objects.delete(key); // S3 deletion is idempotent even if a previous attempt succeeded.
  } };
  const pools = new StoragePoolsService(db.getRepository(E.StoragePoolEntity), db.getRepository(E.UserEntity), db.getRepository(E.StorageReservationEntity), db.getRepository(E.WorkspaceEntity));
  const reservation = new FileReservationService(db.getRepository(E.StorageReservationEntity), db.getRepository(E.UserEntity), pools, storage, audit);
  const service = (database = db) => new FileRetentionService(
    { getWorkspace: async () => db.getRepository(E.WorkspaceEntity).findOneByOrFail({ id: workspace.id }) },
    files, audit, versions, storage, db.getRepository(E.WorkspaceEntity), reservation, database, db.getRepository(E.TrashObjectCleanupEntity),
  );
  const fixture = async (name, oldBytes = '10') => {
    const file = await files.save({ workspaceId: workspace.id, folderId: folder.id, name, extension: 'txt', mimeType: 'text/plain', sizeBytes: '7', createdBy: user.id, updatedBy: user.id });
    const old = await versions.save({ fileId: file.id, versionNumber: 1, storageKey: `${workspace.id}/${randomUUID()}.txt`, sizeBytes: oldBytes, mimeType: 'text/plain', isCurrent: false, createdBy: user.id });
    const current = await versions.save({ fileId: file.id, versionNumber: 2, storageKey: `${workspace.id}/${randomUUID()}.txt`, sizeBytes: '7', mimeType: 'text/plain', isCurrent: true, createdBy: user.id });
    await files.update(file.id, { currentVersionId: current.id });
    objects.add(old.storageKey); objects.add(current.storageKey);
    return { file, old, current };
  };
  const held = await fixture('held-history.txt');
  await service().updateLegalHold({ id: user.id }, workspace.id, held.file.id, { until: '2099-01-01T00:00:00Z' });
  assert.equal(await service().deleteRetainedVersions(workspace, [held.old]), 0);
  assert.equal(deletionCalls, 0);
  assert.equal(await cleanup.count(), 0);
  assert.ok(objects.has(held.old.storageKey));

  // A real FK prevents business-pinned versions from being scheduled/deleted.
  await db.query('CREATE TABLE retention_reference_fixture(version_id uuid PRIMARY KEY REFERENCES file_versions(id) ON DELETE RESTRICT)');
  const pinned = await fixture('pinned-history.txt');
  await db.query('INSERT INTO retention_reference_fixture VALUES($1)', [pinned.old.id]);
  assert.equal(await service().deleteRetainedVersions(workspace, [pinned.old]), 0);
  assert.equal((await versions.findOneByOrFail({ id: pinned.old.id })).retentionRequestedAt, null);
  assert.ok(objects.has(pinned.old.storageKey));
  assert.equal(deletionCalls, 0);

  const target = await fixture('retry-history.txt', '9007199254740993');
  const beforeBytes = '9007199254741993';
  await db.getRepository(E.WorkspaceEntity).update(workspace.id, { storageUsedBytes: beforeBytes });
  const pool = await pools.getOrCreatePersonalPool(user.id);
  await db.getRepository(E.StoragePoolEntity).update(pool.id, { usedBytes: beforeBytes });
  await db.getRepository(E.UserEntity).update(user.id, { storageUsedBytes: beforeBytes });
  storageFailure = true;
  assert.equal(await service().deleteRetainedVersions(workspace, [target.old, target.current]), 0);
  assert.equal(await cleanup.count(), 1);
  let intent = await cleanup.findOneByOrFail({ versionId: target.old.id });
  assert.match(intent.lastError, /Injected object storage failure/);
  assert.ok(objects.has(target.old.storageKey));
  const queuedVersion = await versions.findOneByOrFail({ id: target.old.id });
  assert.ok(queuedVersion.retentionRequestedAt);
  assert.equal((await db.getRepository(E.WorkspaceEntity).findOneByOrFail({ id: workspace.id })).storageUsedBytes, beforeBytes);
  assert.equal((await db.getRepository(E.StoragePoolEntity).findOneByOrFail({ id: pool.id })).usedBytes, beforeBytes);
  const security = new FileSecurityService(null, null, audit);
  assert.throws(() => security.assertVersionPromoted(queuedVersion, 'downloaded'), (error) => error.getResponse().errorCode === 'VERSION_PURGE_PENDING');
  await assert.rejects(() => service().updateLegalHold({ id: user.id }, workspace.id, target.file.id, { until: '2099-01-01T00:00:00Z' }), (error) => error.getResponse().errorCode === 'VERSION_PURGE_PENDING');

  // This deferred FK fails at actual COMMIT, after the external deletion.
  // It must preserve the intent/pending marker and leave quota unchanged.
  await db.query('CREATE TABLE retention_commit_failure_fixture(user_id uuid REFERENCES users(id) DEFERRABLE INITIALLY DEFERRED)');
  storageFailure = false;
  await cleanup.update(intent.id, { nextAttemptAt: new Date(0) });
  const failCommit = new Proxy(db, { get(targetDb, property) {
    if (property === 'transaction') return (callback) => db.transaction(async (manager) => {
      const result = await callback(manager);
      if (result === true) await manager.query('INSERT INTO retention_commit_failure_fixture VALUES($1)', [randomUUID()]);
      return result;
    });
    const value = Reflect.get(targetDb, property);
    return typeof value === 'function' ? value.bind(targetDb) : value;
  } });
  assert.equal(await service(failCommit).processVersionObjectCleanups(), 0);
  assert.equal(objects.has(target.old.storageKey), false);
  assert.ok((await versions.findOneByOrFail({ id: target.old.id })).retentionRequestedAt);
  assert.equal(await cleanup.count(), 1);
  assert.equal((await db.getRepository(E.WorkspaceEntity).findOneByOrFail({ id: workspace.id })).storageUsedBytes, beforeBytes);
  assert.equal((await db.getRepository(E.StoragePoolEntity).findOneByOrFail({ id: pool.id })).usedBytes, beforeBytes);

  // Two restarted/concurrent workers retry idempotently and release quota once.
  intent = await cleanup.findOneByOrFail({ versionId: target.old.id });
  await cleanup.update(intent.id, { nextAttemptAt: new Date(0) });
  const results = await Promise.all([service().processVersionObjectCleanups(), service().processVersionObjectCleanups()]);
  assert.equal(results.reduce((sum, value) => sum + value, 0), 1, JSON.stringify(await cleanup.find({ select: { lastError: true, attempts: true } })));
  assert.equal(await cleanup.count(), 0);
  assert.equal(await versions.findOneBy({ id: target.old.id }), null);
  assert.ok(await versions.findOneBy({ id: target.current.id }));
  assert.ok(objects.has(target.current.storageKey));
  for (const [entity, id, column] of [[E.WorkspaceEntity, workspace.id, 'storageUsedBytes'], [E.StoragePoolEntity, pool.id, 'usedBytes'], [E.UserEntity, user.id, 'storageUsedBytes']]) {
    assert.equal((await db.getRepository(entity).findOneByOrFail({ id }))[column], '1000');
  }
  assert.equal((await audit.verifyChain()).valid, true);
  return ['retention respects hold/current version and FK references', 'storage failure keeps metadata, intent and quota', 'actual DB commit failure after object deletion preserves retry tracking', 'concurrent restarted workers release bigint quota exactly once'];
}
