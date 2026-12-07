import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
const filename=process.argv[2];
if(!filename||process.env.HAVEN_ENVIRONMENT!=='staging')throw new Error('An explicit staging acceptance manifest is required.');
const manifest=JSON.parse(await readFile(filename,'utf8'));
const api=new URL(manifest.api);if(!['https:','http:'].includes(api.protocol)||api.username||api.password)throw new Error('Invalid staging API.');
const groups=['identity','drive','collaboration','office','cde','presets','governance','interface'];
if(!Array.isArray(manifest.scenarios)||groups.some(group=>!manifest.scenarios.some(item=>item.group===group)))throw new Error('All G5 groups must be present.');
const variables={...manifest.variables};const results=[];const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const fixture=key=>{if(variables[key]===undefined||variables[key]===null||variables[key]==='')throw new Error(`Missing fixture ${key}`);return variables[key];};
const interpolate=value=>typeof value==='string'?(/^\{\{(\w+)\}\}$/.test(value)?fixture(value.slice(2,-2)):value.replace(/\{\{(\w+)\}\}/g,(_,key)=>String(fixture(key)))):Array.isArray(value)?value.map(interpolate):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,interpolate(item)])):value;
const field=(value,key)=>key==='$'?value:key.split('.').reduce((current,part)=>current?.[part],value);
const subset=(value,expected)=>expected&&typeof expected==='object'?value&&Object.entries(expected).every(([key,item])=>subset(value[key],item)):JSON.stringify(value)===JSON.stringify(expected);
const assertResponse=(data,assertions=[])=>{for(const assertion of assertions){const value=field(data,assertion.field);
  if('equals'in assertion&&JSON.stringify(value)!==JSON.stringify(assertion.equals))throw new Error('Response equality assertion failed.');
  if('notEquals'in assertion&&JSON.stringify(value)===JSON.stringify(assertion.notEquals))throw new Error('Response change assertion failed.');
  if(assertion.exists&&(value===undefined||value===null))throw new Error('Response field is missing.');
  if(assertion.minimum!==undefined&&(!Number.isFinite(Number(value))||Number(value)<Number(assertion.minimum)))throw new Error('Response minimum failed.');
  if(assertion.contains!==undefined&&(!Array.isArray(value)||!value.some(item=>subset(item,assertion.contains))))throw new Error('Response array membership failed.');
  if(assertion.excludes!==undefined&&(!Array.isArray(value)||value.some(item=>subset(item,assertion.excludes))))throw new Error('Response array exclusion failed.');
}};
// Entire suite/fixtures are validated before the first request. Captures may be
// referenced later; lanes cannot depend on captures from concurrent lanes.
const planned={...variables};
async function validate(steps,plan=planned){for(const step of steps){
  if(step.parallel){const additions={};for(const lane of step.parallel){const branch={...plan};await validate(lane,branch);for(const [key,value]of Object.entries(branch))if(!(key in plan)){if(key in additions)throw new Error('Concurrent capture collision.');additions[key]=value;}}Object.assign(plan,additions);continue;}
  for(const [,key]of JSON.stringify(step).matchAll(/\{\{(\w+)\}\}/g))if(plan[key]===undefined||plan[key]==='')throw new Error(`Missing fixture ${key}`);
  if(!process.env[`HAVEN_TOKEN_${step.actor}`])throw new Error(`Missing role token for ${step.actor}`);
  if(['upload','chunkUpload'].includes(step.action)){const file=path.resolve(interpolate(step.fixture));const size=(await stat(file)).size;if(size>32*1024*1024||step.action==='chunkUpload'&&size<=5*1024*1024)throw new Error('Fixture requires 1–32 MiB; chunk fixture must exceed 5 MiB.');}
  else if(!['GET','POST','PUT','PATCH','DELETE'].includes(step.method)||!step.expectedStatuses?.length)throw new Error('Method/expected statuses are required.');
  if(step.method!=='GET'&&process.env.HAVEN_ALLOW_MUTATIONS!=='true')throw new Error('Staging mutation authorization is missing.');
  if(step.poll&&(step.method!=='GET'||!Number.isInteger(step.poll.attempts)||step.poll.attempts<1||step.poll.attempts>120||!Number.isInteger(step.poll.intervalMs)||step.poll.intervalMs<100||step.poll.intervalMs>5000))throw new Error('Polling requires bounded GET retries.');
  for(const key of Object.keys(step.capture??{})){if(!/^\w+$/.test(key)||key in plan)throw new Error('Capture names must be unique.');plan[key]='captured-later';}
}}
for(const scenario of manifest.scenarios){if(!scenario.steps?.length)throw new Error('Empty scenario.');await validate(scenario.steps);}
async function bytesOf(response){const chunks=[];let size=0;for await(const chunk of response.body??[]){size+=chunk.length;if(size>64*1024*1024)throw new Error('Response exceeds bounds.');chunks.push(chunk);}return Buffer.concat(chunks);}
async function request(step,scenario){
  if(!step.path.startsWith('/')||step.path.startsWith('//'))throw new Error('Route must be relative.');
  const start=performance.now();const response=await fetch(new URL(step.path,api),{method:step.method,headers:{Authorization:`Bearer ${process.env[`HAVEN_TOKEN_${step.actor}`]}`,'Content-Type':'application/json'},body:step.body===undefined?undefined:JSON.stringify(step.body),redirect:'error',signal:AbortSignal.timeout(step.timeoutMs??30000)});
  const bytes=await bytesOf(response);results.push({scenario:scenario.id,group:scenario.group,method:step.method,status:response.status,durationMs:performance.now()-start,bodySha256:sha(bytes)});
  if(!step.expectedStatuses.includes(response.status))throw new Error('Unexpected response status.');
  if(step.sha256&&sha(bytes)!==step.sha256)throw new Error('Response checksum mismatch.');
  const data=bytes.length&&response.headers.get('content-type')?.includes('json')?JSON.parse(bytes.toString()):null;
  const unwrapped=data?.data??data;assertResponse(unwrapped,step.assertions);assertResponse(unwrapped,step.assertionsByStatus?.[response.status]);
  for(const [key,location]of Object.entries(step.capture??{})){const value=field(unwrapped,location);if(!['string','number','boolean'].includes(typeof value))throw new Error('Missing primitive response capture.');variables[key]=value;}
  return unwrapped;
}
async function runSteps(steps,scenario){for(const raw of steps){
  if(raw.parallel){const start=results.length;const lanes=await Promise.allSettled(raw.parallel.map(lane=>runSteps(lane,scenario)));const failed=lanes.find(result=>result.status==='rejected');if(failed)throw failed.reason;for(const [status,count]of Object.entries(raw.statusCounts??{})){const actual=results.slice(start).filter(item=>status==='2xx'?item.status>=200&&item.status<300:item.status===Number(status)).length;if(actual!==count)throw new Error('Concurrent response status count mismatch.');}continue;}
  const step=interpolate(raw);
  if(['upload','chunkUpload'].includes(step.action)){
    const bytes=await readFile(path.resolve(step.fixture));const body={workspaceId:step.workspaceId,folderId:step.folderId,fileName:step.fileName,mimeType:step.mimeType,sizeBytes:bytes.length};
    if(step.action==='chunkUpload'){
      const chunkSize=5*1024*1024;const totalChunks=Math.ceil(bytes.length/chunkSize);const grant=await request({actor:step.actor,method:'POST',path:'/files/upload/chunk/init',body:{...body,chunkSize,totalChunks},expectedStatuses:[200,201]},scenario);const partEtags=[];
      const target=new URL(grant.chunkUploadUrl,api);if(target.username||target.password||![api.origin,...(manifest.uploadOrigins??[])].includes(target.origin))throw new Error('Unapproved chunk endpoint.');
      for(let index=0;index<totalChunks;index++){
        target.searchParams.set('chunkIndex',String(index));target.searchParams.set('totalChunks',String(totalChunks));
        const transfer=async()=>{const response=await fetch(target,{method:'PUT',headers:{...grant.chunkUploadHeaders,'Content-Type':'application/octet-stream'},body:bytes.subarray(index*chunkSize,Math.min((index+1)*chunkSize,bytes.length)),redirect:'error',signal:AbortSignal.timeout(30000)});const body=await bytesOf(response);if(!response.ok)throw new Error('Chunk transfer failed.');const parsed=JSON.parse(body.toString());return parsed.data?.etag??parsed.etag;};
        // Replay the first committed chunk after deliberately discarding its
        // response; completion must still preserve the exact fixture checksum.
        if(index===0)await transfer();partEtags[index]=await transfer();if(!partEtags[index])throw new Error('Chunk ETag is missing.');
      }
      await request({actor:step.actor,method:'POST',path:'/files/upload/chunk/complete',body:{...body,objectKey:grant.objectKey,uploadId:grant.uploadId,totalChunks,partEtags,checksum:sha(bytes)},capture:step.capture,expectedStatuses:step.expectedStatuses??[200,201,202],assertions:step.assertions},scenario);continue;
    }
    const grant=await request({actor:step.actor,method:'POST',path:'/files/upload/url',body,expectedStatuses:[200,201]},scenario);
    const target=new URL(grant.uploadUrl,api);if(target.username||target.password||![api.origin,...(manifest.uploadOrigins??[])].includes(target.origin))throw new Error('Upload destination is outside approved fixture origins.');
    const uploaded=await fetch(target,{method:'PUT',headers:grant.uploadHeaders??{'Content-Type':body.mimeType},body:bytes,redirect:'error',signal:AbortSignal.timeout(30000)});await bytesOf(uploaded);if(!uploaded.ok)throw new Error('Fixture object upload failed.');
    await request({actor:step.actor,method:'POST',path:'/files/upload/complete',body:{...body,objectKey:grant.objectKey,checksum:sha(bytes)},capture:step.capture,expectedStatuses:step.expectedStatuses??[200,201,202],assertions:step.assertions},scenario);continue;
  }
  for(let attempt=0;;attempt++){try{await request(step,scenario);break;}catch(error){if(!step.poll||attempt+1>=step.poll.attempts)throw error;await new Promise(resolve=>setTimeout(resolve,step.poll.intervalMs));}}
}}
let failure;
try{for(const scenario of manifest.scenarios)await runSteps(scenario.steps,scenario);}catch(error){failure=error;}
const target=path.resolve(manifest.report??'output/acceptance/real-api.json');await mkdir(path.dirname(target),{recursive:true});await writeFile(target,JSON.stringify({formatVersion:2,status:failure?'FAILED':'API_SCENARIOS_PASSED',revision:manifest.revision,observedAt:new Date().toISOString(),results,...(failure?{error:failure.message}:{})},null,2));
if(failure)throw failure;
process.stdout.write('Configured staging API business scenarios passed. Browser/provider/failover evidence remains separate.\n');
