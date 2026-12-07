import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import path from 'node:path';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
const c=JSON.parse(await readFile(process.argv[2]??'infrastructure/release/failover-drill.example.json','utf8'));
if(process.env.HAVEN_ENVIRONMENT!=='staging'||process.env.HAVEN_ALLOW_MUTATIONS!=='true'||process.env.HAVEN_ALLOW_DISRUPTION!=='true'||process.env.HAVEN_KUBE_CONTEXT!==c.context)throw new Error('Explicit isolated staging, mutations, disruption and matching Kubernetes context required.');
const api=new URL(c.api);if(api.protocol!=='https:'||api.username||api.password||api.search||api.hash)throw new Error('Configure HTTPS staging API.');
if(!/^[a-z][a-z0-9-]{0,62}$/.test(c.namespace)||!c.context||!c.folderItemsField||!Number.isInteger(Number(c.maximumRecoverySeconds))||Number(c.maximumRecoverySeconds)<30||Number(c.maximumRecoverySeconds)>900)throw new Error('Fill isolated namespace, folder response field and recovery deadline.');
for(const key of ['workspaceId','folderId','fileId','versionId'])if(!/^[a-f0-9-]{36}$/.test(c[key]??''))throw new Error(`Fill ${key}.`);
if(!/^[a-f0-9]{64}$/.test(c.objectSha256??'')||!/^\d+$/.test(c.objectSizeBytes??'')||!c.objectKey)throw new Error('Fill trusted fixture object hash/key/size.');
for(const key of ['HAVEN_TOKEN_ADMIN','REDIS_URL','MINIO_ENDPOINT','MINIO_ACCESS_KEY','MINIO_SECRET_KEY','MINIO_BUCKET_FILES'])if(!process.env[key])throw new Error(`Missing drill credential setting ${key}`);
const execute=promisify(execFile);const kubectl=(...args)=>execute('kubectl',['--context',c.context,'--namespace',c.namespace,...args],{timeout:30000,maxBuffer:2*1024*1024});
const require=createRequire(import.meta.url);const {createRedisConnection}=require('../backend/dist/common/redis-connection.js');
const redis=createRedisConnection(process.env.REDIS_URL,{maxRetriesPerRequest:1,connectTimeout:5000,commandTimeout:5000});redis.on('error',()=>undefined);
const s3=new S3Client({endpoint:process.env.MINIO_ENDPOINT.includes('://')?process.env.MINIO_ENDPOINT:`https://${process.env.MINIO_ENDPOINT}`,region:process.env.MINIO_REGION??'us-east-1',forcePathStyle:true,credentials:{accessKeyId:process.env.MINIO_ACCESS_KEY,secretAccessKey:process.env.MINIO_SECRET_KEY},maxAttempts:1});
const field=(value,key)=>key==='$'?value:key.split('.').reduce((current,part)=>current?.[part],value);
async function request(route,method='GET',body){const response=await fetch(new URL(route,api),{method,headers:{Authorization:`Bearer ${process.env.HAVEN_TOKEN_ADMIN}`,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(5000)});if(!response.ok)throw new Error(`Probe status ${response.status}.`);const chunks=[];let size=0;for await(const chunk of response.body??[]){size+=chunk.length;if(size>8*1024*1024)throw new Error('Probe response exceeds bounds.');chunks.push(chunk);}const parsed=JSON.parse(Buffer.concat(chunks).toString());return parsed.data??parsed;}
const folder=()=>request(`/files/workspace/${c.workspaceId}/folder/${c.folderId}`);
async function objectHash(){const object=await s3.send(new GetObjectCommand({Bucket:process.env.MINIO_BUCKET_FILES,Key:c.objectKey}),{abortSignal:AbortSignal.timeout(30000)});if(!object.Body)throw new Error('Fixture object missing.');const hash=createHash('sha256');let bytes=0n;for await(const chunk of object.Body){bytes+=BigInt(chunk.length);if(bytes>BigInt(c.objectSizeBytes))throw new Error('Fixture object size changed.');hash.update(chunk);}if(hash.digest('hex')!==c.objectSha256||bytes!==BigInt(c.objectSizeBytes))throw new Error('Fixture object evidence changed.');}
const marker=randomUUID();const redisKey=`haven:drill:${marker}`;const faults=[];let originalName;let markerName;let failure;let restoreFailure=false;
async function probe(){const healthy=await request('/health/ready');if(healthy.status!=='ok')throw new Error('Readiness failed.');const files=field(await folder(),c.folderItemsField);if(!Array.isArray(files)||!files.some(item=>item.id===c.fileId&&item.name===markerName))throw new Error('Committed database marker missing.');const versions=await request(`/files/${c.fileId}/versions?workspaceId=${c.workspaceId}`);if(!Array.isArray(versions)||!versions.some(item=>item.id===c.versionId&&item.checksum===c.objectSha256))throw new Error('Version evidence changed.');if(await redis.get(redisKey)!==marker)throw new Error('Committed Redis marker missing.');await objectHash();}
try{
  if(!Array.isArray(c.faults)||!c.faults.length)throw new Error('Fault targets required.');
  // Resolve every selector before changing any data/pod. A typo cannot turn a
  // namespace-wide delete into an implicit fallback.
  for(const fault of c.faults){if(!/^(?:app=haven-[a-z-]+|cnpg\.io\/cluster=haven-[a-z-]+|app\.kubernetes\.io\/instance=haven-[a-z-]+|v1\.min\.io\/tenant=haven-[a-z-]+)(?:,cnpg\.io\/instanceRole=primary)?$/.test(fault.selector))throw new Error('Fault selector is outside reviewed Haven workloads.');const {stdout}=await kubectl('get','pods','-l',fault.selector,'-o','json');if(!JSON.parse(stdout).items?.length)throw new Error('Fault selector matched no pods.');}
  await objectHash();const files=field(await folder(),c.folderItemsField);const file=Array.isArray(files)&&files.find(item=>item.id===c.fileId);if(!file)throw new Error('Disposable staging fixture is missing.');originalName=file.name;const extension=originalName.includes('.')?originalName.slice(originalName.lastIndexOf('.')):'';markerName=`haven-drill-${marker}${extension}`;
  await request(`/files/${c.fileId}/rename?workspaceId=${c.workspaceId}`,'PATCH',{name:markerName});await redis.set(redisKey,marker,'PX',3600000);await probe();
  for(const fault of c.faults){const {stdout}=await kubectl('get','pods','-l',fault.selector,'-o','json');const ready=JSON.parse(stdout).items.filter(item=>item.status?.conditions?.some(condition=>condition.type==='Ready'&&condition.status==='True'));const address=redis.stream?.remoteAddress?.replace(/^::ffff:/,'');const pod=fault.component==='redis'?ready.find(item=>item.status.podIP===address):ready[0];if(!pod)throw new Error('No ready fault target; Redis primary must resolve directly to a selected pod.');const started=Date.now();const entry={component:fault.component,pod:pod.metadata.name,uid:pod.metadata.uid,faultAt:new Date(started).toISOString(),status:'RECOVERING',probes:[]};faults.push(entry);
    await kubectl('delete','pod',pod.metadata.name,'--wait=false');
    while(Date.now()-started<Number(c.maximumRecoverySeconds)*1000){try{const all=JSON.parse((await kubectl('get','pods','-o','json')).stdout).items;if(all.some(item=>item.metadata.uid===pod.metadata.uid))throw new Error('Fault target has not terminated yet.');await probe();entry.status='PASSED';entry.recoveredAt=new Date().toISOString();entry.recoverySeconds=(Date.now()-started)/1000;break;}catch{entry.probes.push({at:new Date().toISOString(),status:'UNAVAILABLE_OR_EVIDENCE_MISMATCH'});await new Promise(resolve=>setTimeout(resolve,2000));}}
    if(entry.status!=='PASSED')throw new Error('Failover exceeded deadline or lost committed fixture evidence.');
  }
}catch(error){failure=error;}finally{
  if(originalName){try{await request(`/files/${c.fileId}/rename?workspaceId=${c.workspaceId}`,'PATCH',{name:originalName});}catch{restoreFailure=true;}}
  try{await redis.del(redisKey);}catch{restoreFailure=true;}redis.disconnect();s3.destroy();
  const target=path.resolve(c.report);await mkdir(path.dirname(target),{recursive:true});await writeFile(target,JSON.stringify({formatVersion:1,status:failure||restoreFailure?'FAILED':'FAILOVER_SCENARIOS_PASSED',scope:'staging',faults,baselineSha256:c.objectSha256,cleanupComplete:!restoreFailure,rpoSeconds:null,rtoSeconds:null,measurementScope:'Per-fault service recovery plus committed fixture preservation; production DR/SLO requires independent measured evidence.',...(failure?{error:failure.message}:{})},null,2));
}
if(failure)throw failure;if(restoreFailure)throw new Error('Drill fixture cleanup needs operator reconciliation.');
process.stdout.write('Configured isolated staging failover probes passed; production DR and SLO remain separate measurements.\n');
