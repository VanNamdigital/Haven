import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export async function checkFolderGovernance(db, root, audit) {
  const require = createRequire(import.meta.url), load = file => require(path.join(root, 'backend/dist', file));
  const E = load('entities');
  const { FoldersService } = load('modules/folders/folders.service');
  const repo = entity => db.getRepository(entity);
  const user = await repo(E.UserEntity).save({ keycloakId: randomUUID(), email: 'folder-governance@example.test', name: 'Folder governance' });
  const ws = await repo(E.WorkspaceEntity).save({ name: 'Folder governance', type: 'project', createdBy: user.id });
  const folder = (name, folderPath, isDeleted = false) => repo(E.FolderEntity).save({ workspaceId: ws.id, name, path: folderPath, createdBy: user.id, updatedBy: user.id, isDeleted });
  const parent = await folder('Scope_100%', '/scope_100%');
  const child = await folder('Child', '/scope_100%/child');
  const neighbor = await folder('Neighbor', '/scopeX100Y/neighbor');
  const file = async (folderId, name) => repo(E.FileEntity).save({ workspaceId: ws.id, folderId, name, extension: 'txt', mimeType: 'text/plain', sizeBytes: '0', createdBy: user.id, updatedBy: user.id, antivirusScanStatus: E.AntivirusScanStatus.CLEAN });
  const selected = await file(child.id, 'selected.txt'), unselected = await file(neighbor.id, 'unselected.txt');
  const service = (sink = audit) => new FoldersService(repo(E.FolderEntity), repo(E.FileEntity), repo(E.FileVersionEntity), repo(E.FileMetadataEntity), repo(E.WorkspaceEntity), null, sink, null, db);
  const actor = { id: user.id };
  const failure = { log: async () => { throw new Error('Injected folder audit failure'); } };
  await assert.rejects(() => service(failure).softDelete(actor, ws.id, parent.id), /folder audit failure/);
  assert.equal((await repo(E.FolderEntity).findOneByOrFail({ id: parent.id })).isDeleted, false);
  assert.equal((await repo(E.FileEntity).findOneByOrFail({ id: selected.id })).isDeleted, false);
  await service().softDelete(actor, ws.id, parent.id);
  assert.equal((await repo(E.FileEntity).findOneByOrFail({ id: selected.id })).isDeleted, true);
  assert.equal((await repo(E.FileEntity).findOneByOrFail({ id: unselected.id })).isDeleted, false);
  assert.equal((await repo(E.FolderEntity).findOneByOrFail({ id: neighbor.id })).isDeleted, false);
  await assert.rejects(() => service(failure).restore(actor, ws.id, parent.id), /folder audit failure/);
  assert.equal((await repo(E.FileEntity).findOneByOrFail({ id: selected.id })).isDeleted, true);
  const runner = db.createQueryRunner();
  await runner.connect(); await runner.startTransaction();
  let operation;
  try {
    await runner.manager.getRepository(E.FileEntity).findOne({ where: { id: selected.id }, lock: { mode: 'pessimistic_write' } });
    operation = service().restore(actor, ws.id, parent.id);
    const rejected = assert.rejects(operation, error => error.getResponse?.()?.errorCode === 'FILE_PURGE_PENDING');
    for (let attempt = 0; ; attempt++) {
      const [waiting] = await db.query("SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'");
      if (waiting.count) break;
      assert.ok(attempt < 100, 'Folder restore must wait on the file lock');
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    await runner.manager.getRepository(E.FileEntity).update(selected.id, { purgeRequestedAt: new Date() });
    await runner.commitTransaction(); await rejected;
  } finally {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.release(); await operation?.catch(() => undefined);
  }
  assert.equal((await repo(E.FolderEntity).findOneByOrFail({ id: parent.id })).isDeleted, true);
  assert.equal((await repo(E.FileEntity).findOneByOrFail({ id: selected.id })).isDeleted, true);
  await repo(E.FileEntity).update(selected.id, { purgeRequestedAt: null });
  await service().restore(actor, ws.id, parent.id);
  assert.equal((await repo(E.FileEntity).findOneByOrFail({ id: selected.id })).isDeleted, false);
  assert.equal((await audit.verifyChain()).valid, true);
  return ['folder subtree delete/restore and audit are atomic; wildcard paths cannot change neighbors', 'folder restore waits for purge lock and rejects pending child without partially restoring folders'];
}
