import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
const config=JSON.parse(await readFile(process.argv[2]??'infrastructure/release/probes.example.json','utf8'));
if(!config.endpoints?.length||config.endpoints.some(item=>!item.url))throw new Error('Fill the public service probe targets before running.');
const results=await Promise.all(config.endpoints.map(async item=>{
  const url=new URL(item.url);if(url.protocol!=='https:'||url.username||url.password)throw new Error('Probe endpoints require HTTPS without embedded credentials.');
  const started=performance.now();
  try{const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:item.tokenEnv?{Authorization:`Bearer ${process.env[item.tokenEnv]??''}`}:{}});let valid=response.status===(item.expectedStatus??200);if(item.jsonStatus){const data=await response.json();valid=valid&&(data.data??data).status===item.jsonStatus;}else await response.body?.cancel();return{name:item.name,ok:valid,status:response.status,durationMs:performance.now()-started};}
  catch{return{name:item.name,ok:false,status:null,durationMs:performance.now()-started};}
}));
const target=path.resolve(config.report??'output/operations/probes.json');await mkdir(path.dirname(target),{recursive:true});await writeFile(target,JSON.stringify({formatVersion:1,observedAt:new Date().toISOString(),status:results.every(item=>item.ok)?'PASSED':'FAILED',results},null,2));
process.stdout.write(JSON.stringify(results,null,2)+'\n');if(results.some(item=>!item.ok))process.exitCode=1;
