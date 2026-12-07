import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import path from 'node:path';
import pg from 'pg';
import { runtimeDatabaseSsl } from './runtime-database-ssl.mjs';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
const [mode, filename] = process.argv.slice(2);
if (!['capture','verify'].includes(mode) || !filename || (mode==='verify' && process.env.HAVEN_ENVIRONMENT!=='recovery')) throw new Error('Usage: dr-object-inventory <capture|verify> <inventory.ndjson>; verification requires isolated recovery scope.');
for (const key of ['DATABASE_URL','MINIO_ENDPOINT','MINIO_ACCESS_KEY','MINIO_SECRET_KEY','MINIO_BUCKET_FILES','MINIO_BUCKET_TEMP','MINIO_BUCKET_QUARANTINE','MINIO_BUCKET_PROCESSED']) if(!process.env[key])throw new Error(`Missing recovery/inventory setting ${key}`);
const started=Date.now(); const client=new pg.Client({connectionString:process.env.DATABASE_URL,ssl:runtimeDatabaseSsl(process.env.DATABASE_URL)});
const endpoint=process.env.MINIO_ENDPOINT.includes('://')?process.env.MINIO_ENDPOINT:`${process.env.MINIO_USE_SSL==='true'?'https':'http'}://${process.env.MINIO_ENDPOINT}`;
const s3=new S3Client({endpoint,region:process.env.MINIO_REGION??'us-east-1',forcePathStyle:true,credentials:{accessKeyId:process.env.MINIO_ACCESS_KEY,secretAccessKey:process.env.MINIO_SECRET_KEY},maxAttempts:3});
const buckets={original:process.env.MINIO_BUCKET_FILES,temp:process.env.MINIO_BUCKET_TEMP,quarantine:process.env.MINIO_BUCKET_QUARANTINE,processed:process.env.MINIO_BUCKET_PROCESSED};
const inventory=new Map(); const failures=[]; let count=0; let stream; let streamError; let footer; const visited=new Set();
const writeInventory=async item=>{
  if(streamError)throw streamError;
  await new Promise((resolve,reject)=>stream.write(JSON.stringify(item)+'\n',error=>error?reject(error):resolve()));
};
const fileHash=async filename=>{const hash=createHash('sha256');for await(const chunk of createReadStream(filename))hash.update(chunk);return hash.digest('hex');};
const readHash=async record=>{
  const response=await s3.send(new GetObjectCommand({Bucket:buckets[record.area],Key:record.object_key}),{abortSignal:AbortSignal.timeout(300000)});
  if(!response.Body)throw new Error('Missing object body.');const hash=createHash('sha256');let bytes=0n;
  for await(const chunk of response.Body){hash.update(chunk);bytes+=BigInt(chunk.length);}
  const sha256=hash.digest('hex');if(record.expected_sha256&&sha256!==record.expected_sha256.toLowerCase())throw new Error('Database/object checksum mismatch.');
  if(record.size_bytes!==null&&record.size_bytes!==undefined&&bytes!==BigInt(record.size_bytes))throw new Error('Database/object size mismatch.');
  return {area:record.area,objectKey:record.object_key,sha256,sizeBytes:String(bytes)};
};
try{
  if(mode==='verify'){
    if(!/^[a-f0-9]{64}$/.test(process.env.HAVEN_DR_INVENTORY_SHA256??'')||await fileHash(path.resolve(filename))!==process.env.HAVEN_DR_INVENTORY_SHA256)throw new Error('Independent inventory digest is required and must match.');
    for await(const line of createInterface({input:createReadStream(path.resolve(filename)),crlfDelay:Infinity})){
      const item=JSON.parse(line);if(item.formatVersion===1&&item.kind==='header')continue;
      if(item.kind==='footer'){footer=item;continue;}
      if(!buckets[item.area]||typeof item.objectKey!=='string'||!/^[a-f0-9]{64}$/.test(item.sha256)||!/^\d+$/.test(item.sizeBytes)||inventory.size>=2000000)throw new Error('Invalid or oversized trusted recovery inventory.');
      const key=JSON.stringify([item.area,item.objectKey]);if(inventory.has(key))throw new Error('Duplicate inventory reference.');inventory.set(key,item);
    }
    if(!inventory.size||footer?.status!=='PASSED'||footer.checkedReferences!==inventory.size)throw new Error('Recovery inventory is empty, incomplete or failed.');
  }else{
    if(process.env.HAVEN_WRITES_QUIESCED!=='true')throw new Error('Quiesce writes and drain active transfers before capturing a consistent object inventory.');
    await mkdir(path.dirname(path.resolve(filename)),{recursive:true});stream=createWriteStream(path.resolve(filename),{flags:'wx',mode:0o600});stream.on('error',error=>{streamError=error;});await once(stream,'open');
    await writeInventory({formatVersion:1,kind:'header',capturedAt:new Date().toISOString(),scope:'database-required-objects',quiesced:process.env.HAVEN_WRITES_QUIESCED==='true'});
  }
  await client.connect();await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await client.query(`DECLARE recovery_refs NO SCROLL CURSOR FOR WITH refs AS (
    SELECT CASE WHEN storage_key LIKE 'staging/%' THEN 'temp' ELSE 'original' END AS area,storage_key AS object_key,size_bytes::text,checksum AS expected_sha256 FROM file_versions WHERE quota_released_at IS NULL
    UNION ALL SELECT 'quarantine',quarantine_storage_key,NULL,NULL FROM files WHERE quarantine_storage_key IS NOT NULL
    UNION ALL SELECT 'processed',provider_payload->'signedArtifact'->>'storageKey',provider_payload->'signedArtifact'->>'sizeBytes',provider_payload->'signedArtifact'->>'sha256' FROM esign_envelopes WHERE provider_payload->'signedArtifact'->>'storageKey' IS NOT NULL
    UNION ALL SELECT source_area,source_key,size_bytes::text,source_version->>'checksum' FROM scan_storage_transfers WHERE status IN ('PREPARED','COMMITTED')
    UNION ALL SELECT target_area,target_key,size_bytes::text,source_version->>'checksum' FROM scan_storage_transfers WHERE status IN ('COMMITTED','CLEANED') AND target_purged_at IS NULL
    UNION ALL SELECT 'processed',storage_key,NULL,sha256 FROM plugin_releases
    UNION ALL SELECT 'processed',evidence->>'storageKey',evidence->>'sizeBytes',evidence->>'sha256' FROM plugin_release_builds WHERE status='BUILT'
    ) SELECT DISTINCT ON(area,object_key) * FROM refs WHERE object_key IS NOT NULL ORDER BY area,object_key,expected_sha256 NULLS LAST`);
  while(true){const {rows}=await client.query('FETCH FORWARD 100 FROM recovery_refs');if(!rows.length)break;
    for(const row of rows){count++;try{
      const key=JSON.stringify([row.area,row.object_key]);const expected=mode==='verify'?inventory.get(key):null;
      visited.add(key);
      if(mode==='verify'&&!expected)throw new Error('Restored database reference is absent from independent inventory.');
      const observed=await readHash(row);
      if(expected&&(expected.sha256!==observed.sha256||expected.sizeBytes!==observed.sizeBytes))throw new Error('Restored object differs from independent backup evidence.');
      if(stream)await writeInventory(observed);
    }catch{if(streamError)throw streamError;if(failures.length<100)failures.push({area:row.area,keySha256:createHash('sha256').update(row.object_key).digest('hex'),status:'HASH_SIZE_OR_REFERENCE_FAILED'});}}
  }
  await client.query('COMMIT');
  if(mode==='verify'&&visited.size!==inventory.size)failures.push({status:'DATABASE_INVENTORY_REFERENCE_COUNT_MISMATCH'});
  if(stream){await writeInventory({kind:'footer',status:failures.length?'FAILED':'PASSED',checkedReferences:count});const finished=once(stream,'finish');stream.end();await finished;await writeFile(`${path.resolve(filename)}.sha256`,`${await fileHash(path.resolve(filename))}  ${path.basename(filename)}\n`,{flag:'wx',mode:0o600});}
  const report={formatVersion:1,mode,status:failures.length?'FAILED':'PASSED',checkedReferences:count,verificationSeconds:(Date.now()-started)/1000,observedAt:new Date().toISOString(),failures,rpoSeconds:null,rtoSeconds:null};
  const target=path.resolve(process.env.HAVEN_DR_REPORT??'output/dr-reports/object-inventory.json');await mkdir(path.dirname(target),{recursive:true});await writeFile(target,JSON.stringify(report,null,2));if(failures.length)process.exitCode=1;
  process.stdout.write(`Object inventory ${report.status}: ${count} database references checked.\n`);
}finally{stream?.destroy();await client.end().catch(()=>undefined);s3.destroy();}
