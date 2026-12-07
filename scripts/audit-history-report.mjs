// Read-only examination of the deployed database. Never prints event payloads,
// database credentials or user identities, and never attempts hash repair.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const container = process.env.AUDIT_REPORT_CONTAINER ?? 'dms-api';
if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(container)) throw new Error('Invalid container name');
const probe = String.raw`
const {Client} = require('pg'); const {createHash} = require('node:crypto');
(async () => {
 const db=new Client({connectionString:process.env.DATABASE_URL}); await db.connect();
 try {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const rows=(await db.query("SELECT a.*,COALESCE((to_jsonb(a)->>'hash_version')::int,1) AS hash_version FROM audit_logs a ORDER BY COALESCE((to_jsonb(a)->>'chain_sequence')::bigint,0),created_at,id")).rows;
  const privileges=(await db.query("SELECT current_user,rolsuper AS superuser,rolbypassrls AS bypass_rls,has_table_privilege(current_user,'audit_logs','UPDATE') AS can_update,has_table_privilege(current_user,'audit_logs','DELETE') AS can_delete,has_table_privilege(current_user,'audit_logs','TRUNCATE') AS can_truncate FROM pg_roles WHERE rolname=current_user")).rows[0];
  const hashes=new Map(rows.map(r=>[r.curr_hash,r])); const links=new Map(); const issues=[];
  let payloadMismatches=0, crossChainLinks=0, missingParents=0, forks=0;
  const canonical=value=>{if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';if(value!==null&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';return JSON.stringify(value);};
  for(const row of rows){
   const payload={prevHash:row.prev_hash,workspaceId:row.workspace_id,userId:row.user_id,action:row.action,resourceType:row.resource_type,resourceId:row.resource_id,details:row.details??{},timestamp:row.created_at.toISOString()};
   const serialized=row.hash_version===1?JSON.stringify(payload):canonical({hashVersion:2,...payload,ipAddress:row.ip_address??null,userAgent:row.user_agent??null});
   const expected=createHash('sha256').update(serialized).digest('hex');
   if(![1,2].includes(row.hash_version)||expected!==row.curr_hash){payloadMismatches++;if(issues.length<20)issues.push({id:row.id,kind:row.hash_version===1?'legacy_payload_hash_mismatch':'canonical_payload_hash_mismatch',note:row.hash_version===1?'JSONB key-order loss or changed hashed values; cannot infer tampering from this alone':'canonical payload or metadata changed'});}
   if(row.prev_hash){
    const parent=hashes.get(row.prev_hash);
    if(!parent){missingParents++;if(issues.length<20)issues.push({id:row.id,kind:'missing_parent'});}
    else if(parent.workspace_id!==row.workspace_id){crossChainLinks++;if(issues.length<20)issues.push({id:row.id,kind:'cross_chain_link'});}
    const key=String(row.workspace_id)+':'+row.prev_hash; const count=(links.get(key)??0)+1; links.set(key,count); if(count===2)forks++;
   }
  }
  const migrations=(await db.query('SELECT name FROM migrations ORDER BY timestamp DESC LIMIT 5')).rows.map(r=>r.name);
  console.log(JSON.stringify({checkedAt:new Date().toISOString(),readOnly:true,rows:rows.length,globalRows:rows.filter(r=>r.workspace_id===null).length,privileges,migrations,legacy:{payloadMismatches,crossChainLinks,missingParents,forks,sampleIssues:issues},historyModified:false},null,2));
  await db.query('ROLLBACK');
 } finally {await db.end();}
})().catch(e=>{console.error('Read-only audit examination failed: '+e.message);process.exitCode=1;});`;
const result = execFileSync('docker', ['exec', '-i', container, 'node'], { input: probe, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
const report = JSON.parse(result);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'output/production-signoff/2026-10-03-hardening');
mkdirSync(output, { recursive: true });
writeFileSync(path.join(output, 'audit-history-readonly.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({rows:report.rows,legacy: {...report.legacy,sampleIssues:undefined},privileges:report.privileges,historyModified:false},null,2));
