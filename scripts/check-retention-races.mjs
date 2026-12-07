import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

// Invoked only with the disposable database created by test-audit-integrity.
export async function checkRetentionRaces(db, root, audit) {
  const require = createRequire(import.meta.url);
  const load = (file) => require(path.join(root, 'backend/dist', file));
  const { FileEntity, FileVersionEntity, TrashObjectCleanupEntity, WorkspaceEntity, UserEntity, FolderEntity, FileMetadataEntity } = load('entities');
  const { FileRetentionService } = load('modules/files/services/file-retention.service');
  const { FileLifecycleService } = load('modules/files/services/file-lifecycle.service');
  const user = await db.getRepository(UserEntity).save({ keycloakId: crypto.randomUUID(), email: 'retention@example.test', name: 'Retention fixture' });
  const workspace = await db.getRepository(WorkspaceEntity).save({ name: 'Retention fixture', type: 'project', createdBy: user.id, retentionPolicy: { legalHoldEnabled: true, trashRetentionDays: 30 } });
  const folder = await db.getRepository(FolderEntity).save({ workspaceId: workspace.id, name: 'Root', path: '/', createdBy: user.id, updatedBy: user.id });
  const files = db.getRepository(FileEntity);
  let objectDeletes = 0;
  const retention = (sink = audit) => new FileRetentionService(
    { getWorkspace: async () => db.getRepository(WorkspaceEntity).findOneByOrFail({ id: workspace.id }) },
    files, sink, db.getRepository(FileVersionEntity), { deleteObject: async () => { objectDeletes++; } },
    db.getRepository(WorkspaceEntity), { decreaseStorageUsageForPoolOwner: async () => undefined }, db, db.getRepository(TrashObjectCleanupEntity),
  );
  const lifecycle = (sink = audit) => new FileLifecycleService(
    null, { assertFileWritable: async () => undefined }, files, sink, db.getRepository(FileMetadataEntity), db.getRepository(FileVersionEntity),
    null, null, null, db.getRepository(WorkspaceEntity), null, db.getRepository(FolderEntity), null, null,
  );
  const fixture = (name) => files.save({
    workspaceId: workspace.id, folderId: folder.id, name, extension: 'txt', mimeType: 'text/plain', sizeBytes: '0',
    createdBy: user.id, updatedBy: user.id, isDeleted: true, deletedAt: new Date('2020-01-01T00:00:00Z'),
  });
  const hold = { until: '2099-01-01T00:00:00Z', reason: 'Race fixture' };
  const actor = { id: user.id };
  const pending = (error) => error?.getResponse?.()?.errorCode === 'FILE_PURGE_PENDING';
  const waitForBlockedWriter = async () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const [row] = await db.query("SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'");
      if (row.count > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('Expected a PostgreSQL writer waiting for the file row lock.');
  };
  // A purge has the lock first. Both consumers must wait and re-read its state.
  for (const operation of ['hold', 'restore']) {
    const file = await fixture(`purge-before-${operation}.txt`);
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    let completion;
    try {
      await runner.manager.getRepository(FileEntity).findOne({ where: { id: file.id }, lock: { mode: 'pessimistic_write' } });
      completion = operation === 'hold'
        ? retention().updateLegalHold(actor, workspace.id, file.id, hold)
        : lifecycle().restore(actor, workspace.id, file.id);
      // Attach rejection handling before releasing the competing transaction.
      const rejected = assert.rejects(completion, pending);
      await waitForBlockedWriter();
      await runner.manager.getRepository(FileEntity).update(file.id, { purgeRequestedAt: new Date() });
      await runner.commitTransaction();
      await rejected;
      const saved = await files.findOneByOrFail({ id: file.id });
      assert.equal(saved.isDeleted, true);
      assert.equal(saved.legalHoldUntil, null);
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
      await completion?.catch(() => undefined);
    }
  }
  // Hold wins first; real purge selection/enqueue must preserve the file.
  const held = await fixture('hold-before-purge.txt');
  await retention().updateLegalHold(actor, workspace.id, held.id, hold);
  assert.equal((await retention().emptyTrash(actor, workspace.id, true)).deletedCount, 0);
  assert.equal(objectDeletes, 0);
  assert.ok(await files.findOneBy({ id: held.id }));
  // Restore wins first; real purge selection/enqueue must ignore the live file.
  const restored = await fixture('restore-before-purge.txt');
  await lifecycle().restore(actor, workspace.id, restored.id);
  assert.equal((await retention().emptyTrash(actor, workspace.id, true)).deletedCount, 0);
  assert.equal((await files.findOneByOrFail({ id: restored.id })).isDeleted, false);
  assert.equal(objectDeletes, 0);
  // A failed audit must roll back each associated governance mutation.
  const failAudit = { log: async () => { throw new Error('Injected audit failure'); } };
  const atomic = await fixture('atomic-governance.txt');
  await assert.rejects(() => retention(failAudit).updateLegalHold(actor, workspace.id, atomic.id, hold), /Injected audit failure/);
  assert.equal((await files.findOneByOrFail({ id: atomic.id })).legalHoldUntil, null);
  await assert.rejects(() => lifecycle(failAudit).restore(actor, workspace.id, atomic.id), /Injected audit failure/);
  assert.equal((await files.findOneByOrFail({ id: atomic.id })).isDeleted, true);
  assert.equal((await audit.verifyChain()).valid, true);
  return ['purge-first locks prevent late hold and restore', 'hold-first and restore-first prevent trash purge', 'governance changes roll back with audit failure'];
}
