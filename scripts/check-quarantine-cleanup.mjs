import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export async function checkQuarantineCleanup(db, root, audit) {
  const require = createRequire(import.meta.url);
  const load = file => require(path.join(root, 'backend/dist', file));
  const E = load('entities');
  const { QuarantineCleanupService } = load('modules/files/services/quarantine-cleanup.service');
  const { AdminAntivirusService } = load('modules/admin/admin-antivirus.service');
  const { AdminGovernanceService } = load('modules/admin/admin-governance.service');
  const { StoragePoolsService } = load('modules/storage-pools/storage-pools.service');
  const { JobsService } = load('modules/jobs/jobs.service');
  const { ScanStorageTransferService } = load('modules/jobs/scan-storage-transfer.service');
  const { ConfigService } = require('@nestjs/config');
  const { FileSecurityService } = load('modules/files/services/file-security.service');
  const user = await db.getRepository(E.UserEntity).save({ keycloakId: randomUUID(), email: 'quarantine-cleanup@example.test', name: 'Quarantine cleanup fixture' });
  const ws = await db.getRepository(E.WorkspaceEntity).save({ name: 'Quarantine cleanup fixture', type: 'project', createdBy: user.id });
  const folder = await db.getRepository(E.FolderEntity).save({ workspaceId: ws.id, name: 'Root', path: '/', createdBy: user.id, updatedBy: user.id });
  const files = db.getRepository(E.FileEntity), versions = db.getRepository(E.FileVersionEntity), queue = db.getRepository(E.QuarantineCleanupEntity);
  const pools = new StoragePoolsService(db.getRepository(E.StoragePoolEntity), db.getRepository(E.UserEntity), db.getRepository(E.StorageReservationEntity), db.getRepository(E.WorkspaceEntity));
  const pool = await pools.getOrCreatePersonalPool(user.id);
  const objects = new Set(), deleted = [];
  let failArea;
  const remove = async (area, key) => { if (area === failArea) throw new Error('Injected storage failure: '+area); objects.delete(`${area}:${key}`); deleted.push(`${area}:${key}`); };
  const storage = { deleteObject: key => remove('original',key), deleteTempObject: key => remove('temp',key), deleteQuarantineObject: key => remove('quarantine',key) };
  const service = (database = db, sink = audit) => new QuarantineCleanupService(database, storage, sink, pools);
  const fixture = async (name, staging = false, bytes = '10') => {
    const file = await files.save({ workspaceId: ws.id, folderId: folder.id, name, extension: 'txt', mimeType: 'text/plain', sizeBytes: '7', antivirusScanStatus: E.AntivirusScanStatus.INFECTED, quarantineStorageKey: `${ws.id}/${randomUUID()}`, createdBy: user.id, updatedBy: user.id });
    const old = await versions.save({ fileId: file.id, versionNumber: 1, storageKey: `${ws.id}/${randomUUID()}`, sizeBytes: bytes, mimeType: 'text/plain', isCurrent: false, createdBy: user.id });
    const current = await versions.save({ fileId: file.id, versionNumber: 2, storageKey: `${staging?'staging/':ws.id+'/'}${randomUUID()}`, sizeBytes: '7', mimeType: 'text/plain', isCurrent: true, quotaReleasedAt: staging ? null : new Date(), createdBy: user.id });
    await files.update(file.id, { currentVersionId: current.id });
    for (const [area,key] of [['original',old.storageKey],[staging?'temp':'original',current.storageKey],['quarantine',file.quarantineStorageKey]]) objects.add(`${area}:${key}`);
    return { file, old, current };
  };
  const held = await fixture('held');
  await files.update(held.file.id, { legalHoldUntil: new Date('2099-01-01') });
  await assert.rejects(()=>service().request(user.id,held.file.id), error=>error.getResponse().errorCode==='LEGAL_HOLD_ACTIVE');
  const historical = await fixture('ambiguous');
  await versions.update(historical.current.id, { quotaReleasedAt: null });
  await assert.rejects(()=>service().request(user.id,historical.file.id), error=>error.getResponse().errorCode==='QUARANTINE_ACCOUNTING_UNVERIFIED');
  const referenced = await fixture('reference');
  await db.query('CREATE TABLE quarantine_reference_fixture(version_id uuid REFERENCES file_versions(id) DEFERRABLE INITIALLY DEFERRED)');
  await db.query('INSERT INTO quarantine_reference_fixture VALUES($1)', [referenced.old.id]);
  await assert.rejects(()=>service().request(user.id,referenced.file.id), error=>error.getResponse().errorCode==='QUARANTINE_REFERENCE_BLOCKED');
  await db.query('DROP TABLE quarantine_reference_fixture');
  assert.equal(await queue.count(),0); assert.equal(deleted.length,0);
  const auditFailed=await fixture('audit-failure');
  const failingAudit={log:async()=>{throw new Error('Injected audit failure');}};
  await assert.rejects(()=>service(db,failingAudit).request(user.id,auditFailed.file.id),/Injected audit failure/);
  assert.equal(await queue.countBy({fileId:auditFailed.file.id}),0);
  assert.equal((await files.findOneByOrFail({id:auditFailed.file.id})).purgeRequestedAt,null);
  assert.equal(deleted.length,0);
  const target = await fixture('partial-failure', true, '9007199254740993');
  const before = (9007199254740993n+1000n).toString();
  await db.getRepository(E.WorkspaceEntity).update(ws.id,{storageUsedBytes:before});
  await db.getRepository(E.StoragePoolEntity).update(pool.id,{usedBytes:before});
  await db.getRepository(E.UserEntity).update(user.id,{storageUsedBytes:before});
  failArea='quarantine';
  const admin = new AdminAntivirusService(files, {}, service(), audit, new AdminGovernanceService());
  await assert.rejects(()=>admin.deleteQuarantinedFile({id:user.id,roles:['user']},target.file.id));
  const result=await admin.deleteQuarantinedFile({id:user.id,roles:['super_admin']},target.file.id);
  assert.equal(result.pending,true); assert.equal(result.deleted,false);
  await assert.rejects(()=>JobsService.prototype.requestManualRescan.call({fileRepository:files},target.file.id),/purge is already pending/);
  let intent=await queue.findOneByOrFail({fileId:target.file.id});
  assert.equal(intent.releaseBytes,'9007199254740993'); assert.match(intent.lastError,/Injected storage failure/);
  assert.equal(objects.has(`original:${target.old.storageKey}`),false);
  assert.equal(objects.has(`temp:${target.current.storageKey}`),false);
  assert.equal(objects.has(`quarantine:${target.file.quarantineStorageKey}`),true);
  assert.ok((await files.findOneByOrFail({id:target.file.id})).purgeRequestedAt);
  assert.equal(await versions.countBy({fileId:target.file.id}),2);
  assert.equal((await db.getRepository(E.WorkspaceEntity).findOneByOrFail({id:ws.id})).storageUsedBytes,before);
  // Legal Hold introduced by an owner/recovery process also pauses the worker.
  await files.update(target.file.id,{legalHoldUntil:new Date('2099-01-01')});
  await queue.update(intent.id,{nextAttemptAt:new Date(0)});
  failArea=undefined;assert.equal(await service().process(),0);
  intent=await queue.findOneByOrFail({id:intent.id});assert.match(intent.lastError,/LEGAL_HOLD_ACTIVE/);
  assert.ok(objects.has(`quarantine:${target.file.quarantineStorageKey}`));
  await files.update(target.file.id,{legalHoldUntil:null});
  // Fail actual COMMIT after successful external deletion. Preserve all retry
  // tracking and quota; do not falsely report completion or erase the intent.
  await db.query('CREATE TABLE quarantine_commit_failure_fixture(user_id uuid REFERENCES users(id) DEFERRABLE INITIALLY DEFERRED)');
  const badCommit=new Proxy(db,{get(targetDb,property){
    if(property==='transaction')return callback=>db.transaction(async manager=>{const value=await callback(manager);if(value===true){await manager.query('SET CONSTRAINTS ALL DEFERRED');await manager.query('INSERT INTO quarantine_commit_failure_fixture VALUES($1)',[randomUUID()]);}return value;});
    const value=Reflect.get(targetDb,property);return typeof value==='function'?value.bind(targetDb):value;
  }});
  await queue.update(intent.id,{nextAttemptAt:new Date(0)});assert.equal(await service(badCommit).process(),0);
  await db.query('DROP TABLE quarantine_commit_failure_fixture');
  assert.ok(await files.findOneBy({id:target.file.id}));assert.equal(await queue.countBy({id:intent.id}),1);
  assert.equal((await db.getRepository(E.WorkspaceEntity).findOneByOrFail({id:ws.id})).storageUsedBytes,before);
  await queue.update(intent.id,{nextAttemptAt:new Date(0)});
  assert.equal((await Promise.all([service().process(),service().process()])).reduce((a,b)=>a+b,0),1);
  assert.equal(await queue.countBy({id:intent.id}),0);assert.equal(await files.findOneBy({id:target.file.id}),null);
  for(const [entity,id,column] of [[E.WorkspaceEntity,ws.id,'storageUsedBytes'],[E.StoragePoolEntity,pool.id,'usedBytes'],[E.UserEntity,user.id,'storageUsedBytes']])assert.equal((await db.getRepository(entity).findOneByOrFail({id}))[column],'1000');
  // Deferred infected current bytes have already been released: release only
  // charged history, never the current bytes again.
  const released=await fixture('already-released');
  assert.equal((await service().request(user.id,released.file.id)).deleted,true);
  assert.equal((await db.getRepository(E.WorkspaceEntity).findOneByOrFail({id:ws.id})).storageUsedBytes,'990');
  // Exercise the actual deferred final rejection method and its accounting
  // evidence, instead of seeding only a marker assumed by the cleanup service.
  const deferred=await fixture('deferred-final');
  await versions.update(deferred.current.id,{quotaReleasedAt:null});
  await files.update(deferred.file.id,{antivirusScanStatus:E.AntivirusScanStatus.CLEAN,quarantineStorageKey:null});
  for(const [entity,id,column] of [[E.WorkspaceEntity,ws.id,'storageUsedBytes'],[E.StoragePoolEntity,pool.id,'usedBytes'],[E.UserEntity,user.id,'storageUsedBytes']])await db.getRepository(entity).update(id,{[column]:'1007'});
  const transferStorage = {
    copyObjectToQuarantine: async (source, key) => {
      assert.ok(objects.has(`original:${source}`));
      objects.add(`quarantine:${key}`);
    },
    headQuarantineObject: async key => {
      assert.ok(objects.has(`quarantine:${key}`));
      return { size: Number(deferred.current.sizeBytes) };
    },
    deleteObject: storage.deleteObject,
  };
  const transfers = new ScanStorageTransferService(db, transferStorage, new ConfigService({ app: { jobWorkerEnabled: true } }));
  const jobs = db.getRepository(E.JobEntity);
  const dbJob = await jobs.save({ workspaceId: ws.id, fileId: deferred.file.id, type: E.JobType.ANTIVIRUS_SCAN });
  const jobContext={fileRepository:files,storagePoolsService:pools,jobRepository:jobs,auditService:audit,transfers};
  const params={job:{data:{previousVersionId:null},updateProgress:async()=>{}},dbJob,file:deferred.file,version:deferred.current,workspaceId:ws.id,versionId:deferred.current.id,finalStorageKey:deferred.current.storageKey,userId:user.id,result:{engine:'clamav',result:'Fixture FOUND',clean:false}};
  await JobsService.prototype.rejectDeferredFinalScan.call(jobContext,params);
  assert.ok((await versions.findOneByOrFail({id:deferred.current.id})).quotaReleasedAt);
  const rejectedVersion=await versions.findOneByOrFail({id:deferred.current.id});
  assert.throws(()=>new FileSecurityService(null,null,audit).assertVersionPromoted(rejectedVersion,'downloaded'), error=>error.getResponse().errorCode==='VERSION_QUARANTINED');
  await JobsService.prototype.rejectDeferredFinalScan.call(jobContext,params);
  assert.equal((await db.getRepository(E.WorkspaceEntity).findOneByOrFail({id:ws.id})).storageUsedBytes,'1000');
  await assert.rejects(()=>JobsService.prototype.requestManualRescan.call({fileRepository:files},deferred.file.id),/unavailable for rescan/);
  await assert.rejects(()=>service().request(user.id,deferred.file.id), error=>error.getResponse().errorCode==='SCAN_TRANSFER_PENDING');
  await transfers.cleanSources();
  assert.equal((await db.getRepository(E.ScanStorageTransferEntity).findOneByOrFail({id:dbJob.id})).status,'CLEANED');
  assert.equal((await service().request(user.id,deferred.file.id)).deleted,true);
  assert.equal((await db.getRepository(E.WorkspaceEntity).findOneByOrFail({id:ws.id})).storageUsedBytes,'990');
  assert.equal((await audit.verifyChain()).valid,true);
  return ['quarantine holds/unknown accounting/FK references block before object deletion', 'admin permission and audit failure prevent unauthorized/partial enqueue', 'partial area deletion and late hold preserve intent and metadata', 'quarantine actual commit failure and duplicate worker retry preserve bigint quota exactly once', 'previously released infected current and uncharged staging bytes are not released again', 'actual deferred final rejection records released quota and retry/rescan cannot release it twice'];
}
