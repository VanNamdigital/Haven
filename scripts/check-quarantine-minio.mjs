import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { HeadObjectCommand } from '@aws-sdk/client-s3';

export async function checkQuarantineMinio(db, root, storage) {
  const require=createRequire(import.meta.url), load=file=>require(path.join(root,'backend/dist',file));
  const E=load('entities');
  const {AuditService}=load('modules/audit/audit.service');
  const {QuarantineCleanupService}=load('modules/files/services/quarantine-cleanup.service');
  const {StoragePoolsService}=load('modules/storage-pools/storage-pools.service');
  const repo=entity=>db.getRepository(entity);
  const audit=new AuditService(repo(E.AuditLogEntity),db);
  const pools=new StoragePoolsService(repo(E.StoragePoolEntity),repo(E.UserEntity),repo(E.StorageReservationEntity),repo(E.WorkspaceEntity));
  const user=await repo(E.UserEntity).save({keycloakId:randomUUID(),email:'quarantine-minio@example.test',name:'MinIO fault fixture'});
  const ws=await repo(E.WorkspaceEntity).save({name:'MinIO quarantine fixture',type:'project',createdBy:user.id,storageUsedBytes:'100'});
  const folder=await repo(E.FolderEntity).save({workspaceId:ws.id,name:'Root',path:'/',createdBy:user.id,updatedBy:user.id});
  const pool=await pools.getOrCreatePersonalPool(user.id);await repo(E.StoragePoolEntity).update(pool.id,{usedBytes:'100'});await repo(E.UserEntity).update(user.id,{storageUsedBytes:'100'});
  const originalKey=ws.id+'/old.txt',tempKey='staging/'+ws.id+'/infected.txt',quarantineKey=ws.id+'/quarantined.txt';
  await storage.putObject(originalKey,Buffer.from('0123456789'),'text/plain');
  await storage.putTempObject(tempKey,Buffer.from('infected'),'text/plain');
  await storage.putTempObject(ws.id+'/scan.txt',Buffer.from('infected'),'text/plain');
  await storage.moveTempObjectToQuarantine(ws.id+'/scan.txt',quarantineKey);
  const file=await repo(E.FileEntity).save({workspaceId:ws.id,folderId:folder.id,name:'infected.txt',extension:'txt',mimeType:'text/plain',sizeBytes:'8',antivirusScanStatus:E.AntivirusScanStatus.INFECTED,quarantineStorageKey:quarantineKey,createdBy:user.id,updatedBy:user.id});
  await repo(E.FileVersionEntity).save({fileId:file.id,versionNumber:1,storageKey:originalKey,sizeBytes:'10',mimeType:'text/plain',createdBy:user.id});
  const current=await repo(E.FileVersionEntity).save({fileId:file.id,versionNumber:2,storageKey:tempKey,sizeBytes:'8',mimeType:'text/plain',isCurrent:true,createdBy:user.id});await repo(E.FileEntity).update(file.id,{currentVersionId:current.id});
  // Actual MinIO DELETE succeeds, then the adapter loses the response. This is
  // the ambiguous transport failure that must be safe to retry after restart.
  const ambiguous=new Proxy(storage,{get(target,property){if(property==='deleteQuarantineObject')return async key=>{await target.deleteQuarantineObject(key);throw new Error('Injected lost response after actual MinIO DELETE');};const value=Reflect.get(target,property);return typeof value==='function'?value.bind(target):value;}});
  const failed=new QuarantineCleanupService(db,ambiguous,audit,pools);
  assert.equal((await failed.request(user.id,file.id)).pending,true);
  await assert.rejects(()=>storage.headObject(originalKey));await assert.rejects(()=>storage.headTempObject(tempKey));
  await assert.rejects(()=>storage.client.send(new HeadObjectCommand({Bucket:storage.quarantineBucket,Key:quarantineKey})));
  const queue=repo(E.QuarantineCleanupEntity);const intent=await queue.findOneByOrFail({fileId:file.id});
  assert.match(intent.lastError,/lost response/);assert.equal(await repo(E.FileVersionEntity).countBy({fileId:file.id}),2);assert.equal((await repo(E.WorkspaceEntity).findOneByOrFail({id:ws.id})).storageUsedBytes,'100');
  // A real COMMIT failure also leaves the queue and metadata after DELETE.
  await db.query('CREATE TABLE quarantine_minio_commit_fixture(user_id uuid REFERENCES users(id) DEFERRABLE INITIALLY DEFERRED)');
  const badCommit=new Proxy(db,{get(target,property){if(property==='transaction')return callback=>db.transaction(async manager=>{const value=await callback(manager);if(value===true){await manager.query('SET CONSTRAINTS ALL DEFERRED');await manager.query('INSERT INTO quarantine_minio_commit_fixture VALUES($1)',[randomUUID()]);}return value;});const value=Reflect.get(target,property);return typeof value==='function'?value.bind(target):value;}});
  await queue.update(intent.id,{nextAttemptAt:new Date(0)});assert.equal(await new QuarantineCleanupService(badCommit,storage,audit,pools).process(),0);await db.query('DROP TABLE quarantine_minio_commit_fixture');
  assert.ok(await repo(E.FileEntity).findOneBy({id:file.id}));assert.equal(await queue.countBy({id:intent.id}),1);
  await queue.update(intent.id,{nextAttemptAt:new Date(0)});
  assert.equal((await Promise.all([new QuarantineCleanupService(db,storage,audit,pools).process(),new QuarantineCleanupService(db,storage,audit,pools).process()])).reduce((a,b)=>a+b,0),1);
  assert.equal(await repo(E.FileEntity).findOneBy({id:file.id}),null);assert.equal(await queue.countBy({id:intent.id}),0);
  for(const [entity,id,column] of [[E.WorkspaceEntity,ws.id,'storageUsedBytes'],[E.StoragePoolEntity,pool.id,'usedBytes'],[E.UserEntity,user.id,'storageUsedBytes']])assert.equal((await repo(entity).findOneByOrFail({id}))[column],'90');
  assert.equal((await audit.verifyChain()).valid,true);
  console.log('Quarantine MinIO integration passed: actual area DELETE/lost response, actual DB commit failure, restarted duplicate retries and quota exactly once.');
}
