import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { HeadObjectCommand } from '@aws-sdk/client-s3';

export async function checkTrashMinio(db, root, storage) {
  const require = createRequire(import.meta.url), load = file => require(path.join(root, 'backend/dist', file));
  const E = load('entities');
  const { FileRetentionService } = load('modules/files/services/file-retention.service');
  const { AuditService } = load('modules/audit/audit.service');
  const { StoragePoolsService } = load('modules/storage-pools/storage-pools.service');
  const { chargedVersionBytes } = load('modules/files/version-storage-accounting');
  const repo = entity => db.getRepository(entity);
  const audit = new AuditService(repo(E.AuditLogEntity), db);
  const pools = new StoragePoolsService(repo(E.StoragePoolEntity), repo(E.UserEntity), repo(E.StorageReservationEntity), repo(E.WorkspaceEntity));
  const user = await repo(E.UserEntity).save({ keycloakId: randomUUID(), email: 'trash-minio@example.test', name: 'Trash MinIO' });
  const ws = await repo(E.WorkspaceEntity).save({ name: 'Trash MinIO', type: 'project', createdBy: user.id, storageUsedBytes: '9007199254741093' });
  const folder = await repo(E.FolderEntity).save({ workspaceId: ws.id, name: 'Root', path: '/', createdBy: user.id, updatedBy: user.id });
  const pool = await pools.getOrCreatePersonalPool(user.id);
  await repo(E.StoragePoolEntity).update(pool.id, { usedBytes: ws.storageUsedBytes });
  await repo(E.UserEntity).update(user.id, { storageUsedBytes: ws.storageUsedBytes });
  const original = `${ws.id}/original.txt`, temp = `staging/${ws.id}/candidate.txt`, quarantined = `${ws.id}/quarantined.txt`;
  await storage.putObject(original, Buffer.from('original'), 'text/plain');
  await storage.putTempObject(temp, Buffer.from('candidate'), 'text/plain');
  await storage.putTempObject(`${ws.id}/reject.txt`, Buffer.from('reject'), 'text/plain');
  await storage.moveTempObjectToQuarantine(`${ws.id}/reject.txt`, quarantined);
  const file = await repo(E.FileEntity).save({ workspaceId: ws.id, folderId: folder.id, name: 'trash.txt', extension: 'txt', mimeType: 'text/plain', sizeBytes: '9', createdBy: user.id, updatedBy: user.id, isDeleted: true, deletedAt: new Date(0), antivirusScanStatus: E.AntivirusScanStatus.INFECTED, quarantineStorageKey: quarantined });
  await repo(E.FileVersionEntity).save({ fileId: file.id, versionNumber: 1, storageKey: original, sizeBytes: '9007199254741003', mimeType: file.mimeType, createdBy: user.id });
  const candidate = await repo(E.FileVersionEntity).save({ fileId: file.id, versionNumber: 2, storageKey: temp, sizeBytes: '9', mimeType: file.mimeType, createdBy: user.id, isCurrent: true });
  await repo(E.FileEntity).update(file.id, { currentVersionId: candidate.id });
  const reservation = { decreaseStorageUsageForPoolOwner: async (owner, versions, manager) => pools.decreasePersonalUsage(owner, chargedVersionBytes(versions), manager) };
  const retention = (database = db, adapter = storage, sink = audit) => new FileRetentionService(
    { getWorkspace: () => repo(E.WorkspaceEntity).findOneByOrFail({ id: ws.id }) }, repo(E.FileEntity), sink,
    repo(E.FileVersionEntity), adapter, repo(E.WorkspaceEntity), reservation, database, repo(E.TrashObjectCleanupEntity),
  );
  const queue = repo(E.TrashObjectCleanupEntity), actor = { id: user.id };
  await assert.rejects(() => retention(db, storage, { log: async () => { throw new Error('Injected audit failure'); } }).emptyTrash(actor, ws.id, true), /audit failure/);
  assert.equal((await repo(E.FileEntity).findOneByOrFail({ id: file.id })).purgeRequestedAt, null);
  assert.equal(await queue.countBy({ fileId: file.id }), 0);
  const lostResponse = new Proxy(storage, { get(target, key) {
    if (key === 'deleteTempObject') return async objectKey => { await target.deleteTempObject(objectKey); throw new Error('Injected lost response after actual temp DELETE'); };
    const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value;
  } });
  const result = await retention(db, lostResponse).emptyTrash(actor, ws.id, true);
  assert.equal(result.deletedCount, 0); assert.equal(result.pendingCleanupCount, 1);
  assert.equal(await repo(E.FileVersionEntity).countBy({ fileId: file.id }), 2);
  assert.equal((await repo(E.WorkspaceEntity).findOneByOrFail({ id: ws.id })).storageUsedBytes, ws.storageUsedBytes);
  await assert.rejects(() => storage.headTempObject(temp));
  const intent = (await queue.find()).find(task => task.fileId === file.id && task.objectKey === null);
  await repo(E.FileEntity).update(file.id, { legalHoldUntil: new Date('2099-01-01') });
  await queue.update(intent.id, { nextAttemptAt: new Date(0) });
  await retention().processTrashObjectCleanups();
  assert.match((await queue.findOneByOrFail({ id: intent.id })).lastError, /LEGAL_HOLD_ACTIVE/);
  await storage.client.send(new HeadObjectCommand({ Bucket: storage.quarantineBucket, Key: quarantined }));
  await repo(E.FileEntity).update(file.id, { legalHoldUntil: null });
  await db.query('CREATE TABLE trash_commit_fixture(user_id uuid REFERENCES users(id) DEFERRABLE INITIALLY DEFERRED)');
  const commitFailure = new Proxy(db, { get(target, key) {
    if (key === 'transaction') return callback => db.transaction(async manager => {
      const value = await callback(manager);
      await manager.query('SET CONSTRAINTS ALL DEFERRED');
      await manager.query('INSERT INTO trash_commit_fixture VALUES($1)', [randomUUID()]);
      return value;
    });
    const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value;
  } });
  await queue.update(intent.id, { nextAttemptAt: new Date(0) });
  await retention(commitFailure).processTrashObjectCleanups();
  await db.query('DROP TABLE trash_commit_fixture');
  assert.ok(await repo(E.FileEntity).findOneBy({ id: file.id }));
  assert.equal((await repo(E.WorkspaceEntity).findOneByOrFail({ id: ws.id })).storageUsedBytes, ws.storageUsedBytes);
  await assert.rejects(() => storage.client.send(new HeadObjectCommand({ Bucket: storage.quarantineBucket, Key: quarantined })));
  await queue.update(intent.id, { nextAttemptAt: new Date(0) });
  await Promise.all([retention().processTrashObjectCleanups(), retention().processTrashObjectCleanups()]);
  assert.equal(await queue.countBy({ fileId: file.id }), 0);
  assert.equal(await repo(E.FileEntity).findOneBy({ id: file.id }), null);
  for (const [entity, id, column] of [[E.WorkspaceEntity, ws.id, 'storageUsedBytes'], [E.StoragePoolEntity, pool.id, 'usedBytes'], [E.UserEntity, user.id, 'storageUsedBytes']]) assert.equal((await repo(entity).findOneByOrFail({ id }))[column], '90');
  await assert.rejects(() => storage.headObject(original));
  const historicalKey = `${ws.id}/historical.txt`;
  await storage.putObject(historicalKey, Buffer.from('historical'), 'text/plain');
  const historical = await repo(E.FileEntity).save({ workspaceId: ws.id, folderId: folder.id, name: 'historical.txt', extension: 'txt', mimeType: 'text/plain', sizeBytes: '10', createdBy: user.id, updatedBy: user.id, isDeleted: true, deletedAt: new Date(0), antivirusScanStatus: E.AntivirusScanStatus.INFECTED });
  const historicalVersion = await repo(E.FileVersionEntity).save({ fileId: historical.id, versionNumber: 1, storageKey: historicalKey, sizeBytes: '10', mimeType: historical.mimeType, createdBy: user.id, isCurrent: true });
  await repo(E.FileEntity).update(historical.id, { currentVersionId: historicalVersion.id });
  await assert.rejects(() => retention().emptyTrash(actor, ws.id, true), error => error.getResponse?.()?.errorCode === 'TRASH_ACCOUNTING_UNVERIFIED');
  await storage.headObject(historicalKey);
  assert.equal((await repo(E.FileEntity).findOneByOrFail({ id: historical.id })).purgeRequestedAt, null);
  assert.equal(await queue.countBy({ fileId: historical.id }), 0);
  const missingFileIntent = await queue.save({ workspaceId: ws.id, poolOwnerUserId: user.id, fileId: randomUUID(), objectKey: null, sizeBytes: '0', status: 'pending', nextAttemptAt: new Date(0) });
  await retention().processTrashObjectCleanups();
  assert.match((await queue.findOneByOrFail({ id: missingFileIntent.id })).lastError, /TRASH_STATE_CHANGED/);
  assert.equal((await audit.verifyChain()).valid, true);
  console.log('Trash MinIO integration passed: audit rollback, real area DELETE/lost response, late hold, real commit failure, concurrent restart retries, bigint quota exactly once, ambiguous accounting blocked and missing-state intent retained.');
}
