import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import crypto from 'k6/crypto';
import { SharedArray } from 'k6/data';
import { Trend } from 'k6/metrics';
const api=(__ENV.HAVEN_LOAD_API??'').replace(/\/$/,'');
const accounts=new SharedArray('staging accounts',()=>JSON.parse(open(__ENV.HAVEN_LOAD_ACCOUNTS??'load-accounts.json')));
const payload=open(__ENV.HAVEN_LOAD_FILE??'load-fixture.bin','b');
const mode=__ENV.HAVEN_LOAD_MODE??'mixed';
if(!['mixed','search','upload','seed'].includes(mode))throw new Error('Unknown load mode.');
const vus=Number(__ENV.HAVEN_LOAD_VUS??1000);
if(!api||__ENV.HAVEN_ENVIRONMENT!=='staging'||__ENV.HAVEN_ALLOW_MUTATIONS!=='true'||!Number.isInteger(vus)||vus<1||vus>10000||accounts.length<vus)throw new Error('Explicit staging mutation scope and one authenticated account per VU are required.');
const apiLatency=new Trend('haven_api_latency',true);const searchLatency=new Trend('haven_search_latency',true);const uploadLatency=new Trend('haven_upload_latency',true);
export const options={scenarios:{workload:mode==='seed'?{executor:'shared-iterations',vus,iterations:Number(__ENV.HAVEN_LOAD_FILES??1000000),maxDuration:__ENV.HAVEN_LOAD_DURATION??'24h'}:{executor:'constant-vus',vus,duration:__ENV.HAVEN_LOAD_DURATION??'10m'}},thresholds:{checks:['rate>0.99'],http_req_failed:['rate<0.01'],...(mode!=='search'?{haven_api_latency:['p(95)<500']}:{}),...(['search','mixed'].includes(mode)?{haven_search_latency:['p(95)<2000']}: {})},summaryTrendStats:['min','avg','p(50)','p(95)','p(99)','max']};
const unwrap=response=>{const json=response.json();return json?.data??json;};
export function setup(){
  if(['search','mixed'].includes(mode)){
    if(accounts.some(account=>account.workspaceId!==accounts[0].workspaceId))throw new Error('Measured accounts must share the verified one-million-file workspace.');
    const account=accounts[0];const result=http.get(`${api}/search?workspaceId=${account.workspaceId}&size=1`,{headers:{Authorization:`Bearer ${account.token}`},tags:{operation:'corpus-check'}});const data=unwrap(result);
    if(result.status!==200||Number(data.total??data.totalCount??0)<1000000)throw new Error('Search workload requires at least 1,000,000 accessible, clean, indexed fixture files in the measured workspace.');
  }
}
export default function(){
  const account=accounts[__VU-1];const headers={Authorization:`Bearer ${account.token}`,'Content-Type':'application/json'};
  if(mode==='search'||(mode==='mixed'&&__ITER%2===1)){
    const started=Date.now();const response=http.get(`${api}/search?workspaceId=${encodeURIComponent(account.workspaceId)}&q=${encodeURIComponent(__ENV.HAVEN_LOAD_QUERY??'haven-load')}&size=50`,{headers,tags:{operation:'search'}});searchLatency.add(Date.now()-started);check(response,{'search succeeded':r=>r.status===200});sleep(0.1);return;
  }
  const fileName=`haven-load-${__VU}-${__ITER}-${Date.now()}.bin`;const body={workspaceId:account.workspaceId,folderId:account.folderId,fileName,mimeType:'application/octet-stream',sizeBytes:payload.byteLength};
  let started=Date.now();const grant=http.post(`${api}/files/upload/url`,JSON.stringify(body),{headers,tags:{operation:'upload-grant'}});apiLatency.add(Date.now()-started);
  if(!check(grant,{'upload grant accepted':r=>r.status===200||r.status===201}))fail('Upload grant rejected.');
  const config=unwrap(grant);const transferStarted=Date.now();const uploaded=http.put(config.uploadUrl,payload,{headers:config.uploadHeaders??{'Content-Type':body.mimeType},tags:{operation:'object-upload'}});
  if(!check(uploaded,{'object upload succeeded':r=>r.status>=200&&r.status<300}))fail('Object upload failed.');
  started=Date.now();const completed=http.post(`${api}/files/upload/complete`,JSON.stringify({...body,objectKey:config.objectKey,checksum:crypto.sha256(payload,'hex')}),{headers,tags:{operation:'upload-complete'}});apiLatency.add(Date.now()-started);uploadLatency.add(Date.now()-transferStarted);check(completed,{'upload completion queued for scan':r=>r.status===200||r.status===201||r.status===202});sleep(0.1);
}
export function handleSummary(data){return{[__ENV.HAVEN_LOAD_REPORT??'output/load-production-summary.json']:JSON.stringify({formatVersion:1,scope:'staging',mode,vus,generatedAt:new Date().toISOString(),...data},null,2)};}
