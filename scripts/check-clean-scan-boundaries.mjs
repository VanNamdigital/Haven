import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export async function checkCleanScanBoundaries(db, root) {
  const require = createRequire(import.meta.url);
  const load = file => require(path.join(root, 'backend/dist', file));
  const E = load('entities');
  const { SearchService } = load('modules/platform/search/search.service');
  const { SearchIndexerService } = load('modules/platform/search/search-indexer.service');
  const { JobsService } = load('modules/jobs/jobs.service');
  const repo = entity => db.getRepository(entity);
  const user = await repo(E.UserEntity).save({ keycloakId: randomUUID(), email: 'clean-boundaries@example.test', name: 'Clean boundaries' });
  const ws = await repo(E.WorkspaceEntity).save({ name: 'Clean boundaries', type: 'project', createdBy: user.id });
  const folder = await repo(E.FolderEntity).save({ workspaceId: ws.id, name: 'Clean boundaries', path: '/', createdBy: user.id, updatedBy: user.id });
  const file = await repo(E.FileEntity).save({ workspaceId: ws.id, folderId: folder.id, name: 'boundary.pdf', extension: 'pdf', mimeType: 'application/pdf', sizeBytes: '42', createdBy: user.id, updatedBy: user.id, antivirusScanStatus: E.AntivirusScanStatus.CLEAN });
  const version = await repo(E.FileVersionEntity).save({ fileId: file.id, versionNumber: 1, storageKey: `files/${file.id}/source.pdf`, sizeBytes: '42', mimeType: file.mimeType, isCurrent: true, createdBy: user.id });
  await repo(E.FileEntity).update(file.id, { currentVersionId: version.id });
  const search = new SearchService(db);
  // Exercise the migration on actual duplicate derived-index rows, rolling the
  // fixture transaction back so subsequent production-path checks use its index.
  const { SearchDocumentUniqueness2060000000000 } = load('migrations/2060000000000-SearchDocumentUniqueness');
  const migrationFixture = db.createQueryRunner();
  await migrationFixture.connect(); await migrationFixture.startTransaction();
  try {
    await migrationFixture.query('DROP INDEX uq_search_documents_file');
    for (const [name, updated] of [['old', '2020-01-01'], ['latest', '2026-10-04']]) {
      await migrationFixture.query('INSERT INTO search_documents(file_id,workspace_id,file_name,updated_at) VALUES($1,$2,$3,$4)', [file.id, ws.id, name, updated]);
    }
    await new SearchDocumentUniqueness2060000000000().up(migrationFixture);
    const rows = await migrationFixture.query('SELECT file_name FROM search_documents WHERE file_id=$1', [file.id]);
    assert.deepEqual(rows, [{ file_name: 'latest' }]);
    await assert.rejects(() => migrationFixture.query('INSERT INTO search_documents(file_id,workspace_id,file_name) VALUES($1,$2,$3)', [file.id, ws.id, 'duplicate']), /duplicate key/);
  } finally { await migrationFixture.rollbackTransaction(); await migrationFixture.release(); }
  const indexer = new SearchIndexerService(repo(E.FileEntity));
  const jobs = Object.create(JobsService.prototype);
  Object.assign(jobs, { fileRepository: repo(E.FileEntity), versionRepository: repo(E.FileVersionEntity), jobRepository: repo(E.JobEntity) });
  const processingJobs = await Promise.all([E.JobType.METADATA, E.JobType.OCR, E.JobType.MODEL_CONVERSION].map(type => repo(E.JobEntity).save({ workspaceId: ws.id, fileId: file.id, type, status: E.JobStatus.PENDING })));
  const input = { fileId: file.id, workspaceId: ws.id, versionId: version.id, storageKey: version.storageKey, fileName: file.name, mimeType: file.mimeType };
  const seedIndex = () => db.query(`INSERT INTO search_documents(file_id,workspace_id,file_name,metadata_json)
    VALUES($1,$2,$3,'{"boundary":"private"}') ON CONFLICT(file_id) DO UPDATE SET metadata_json=EXCLUDED.metadata_json`, [file.id, ws.id, file.name]);
  const assertHidden = async () => {
    // Leave stale index data in place to exercise live filtering of all aggregates.
    await seedIndex();
    assert.deepEqual(await search.search({ q: '', workspaceId: ws.id }), { total: 0, hits: [], facets: {} });
    await assert.rejects(() => jobs.enqueueFileProcessingJobs(input), /Processing source/);
    for (const queued of processingJobs) {
      await assert.rejects(() => jobs.processQueueJob({ name: queued.type, data: { ...input, internalJobId: queued.id }, attemptsMade: 0 }), /Processing source/);
    }
    await indexer.indexFile(file.id);
    assert.equal((await db.query('SELECT count(*)::int AS count FROM search_documents WHERE file_id=$1', [file.id]))[0].count, 0);
  };
  for (const status of Object.values(E.AntivirusScanStatus)) {
    await repo(E.FileEntity).update(file.id, { antivirusScanStatus: status });
    if (status !== E.AntivirusScanStatus.CLEAN) await assertHidden();
    else {
      await seedIndex();
      const result = await search.search({ q: '', workspaceId: ws.id });
      assert.equal(result.total, 1);
      assert.equal(result.hits[0].fileId, file.id);
      assert.deepEqual(result.facets.boundary, [{ value: 'private', count: 1 }]);
      await jobs.assertProcessingSource(input);
    }
  }
  await repo(E.FileEntity).update(file.id, { antivirusScanStatus: E.AntivirusScanStatus.CLEAN });
  for (const change of [{ isDeleted: true }, { purgeRequestedAt: new Date() }]) {
    await repo(E.FileEntity).update(file.id, change);
    await assertHidden();
    await repo(E.FileEntity).update(file.id, { isDeleted: false, purgeRequestedAt: null });
  }
  for (const change of [{ retentionRequestedAt: new Date() }, { quotaReleasedAt: new Date() }, { storageKey: 'staging/rejected.pdf' }]) {
    await repo(E.FileVersionEntity).update(version.id, change);
    await seedIndex();
    assert.deepEqual(await search.search({ q: '', workspaceId: ws.id }), { total: 0, hits: [], facets: {} });
    await assert.rejects(() => jobs.enqueueFileProcessingJobs(input), /Processing source/);
    await indexer.indexFile(file.id);
    assert.equal((await db.query('SELECT count(*)::int AS count FROM search_documents WHERE file_id=$1', [file.id]))[0].count, 0);
    await repo(E.FileVersionEntity).update(version.id, { retentionRequestedAt: null, quotaReleasedAt: null, storageKey: version.storageKey });
  }
  await assert.rejects(() => jobs.assertProcessingSource({ ...input, workspaceId: randomUUID() }), /Processing source/);
  await assert.rejects(() => jobs.assertProcessingSource({ ...input, storageKey: 'files/wrong-source.pdf' }), /Processing source/);
  await seedIndex();
  assert.deepEqual(await search.search({ q: '' }), { total: 0, hits: [], facets: {} });
  assert.deepEqual(await search.search({ q: '', workspaceId: ws.id, actorWorkspaceIds: [] }), { total: 0, hits: [], facets: {} });
  return ['all scan statuses: only CLEAN searchable/indexable/processable; stale hits/counts/facets hidden', 'processing/search deny deletion, rejected/pending/staging versions, wrong workspace/key and empty scope'];
}
