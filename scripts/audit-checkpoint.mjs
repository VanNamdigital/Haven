import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { runtimeDatabaseSsl } from './runtime-database-ssl.mjs';
const [mode, output] = process.argv.slice(2);
const secret = process.env.AUDIT_CHECKPOINT_HMAC_KEY ?? '';
const canonical = value => Array.isArray(value) ? `[${value.map(canonical).join(',')}]` : value!==null&&typeof value==='object' ? `{${Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')}}` : JSON.stringify(value);
if (!output || !['capture','verify'].includes(mode)) throw new Error('Usage: node scripts/audit-checkpoint.mjs <capture|verify> <checkpoint.json>');
if (!process.env.DATABASE_URL) throw new Error('An explicit read-only database URL is required.');
if (secret.length<32) throw new Error('Configure an independent audit checkpoint HMAC key (at least 32 characters).');
const target = path.resolve(output);
if (mode==='capture') {
  if (!process.env.DATABASE_URL) throw new Error('A read-only database URL is required.');
  const client=new pg.Client({connectionString:process.env.DATABASE_URL,ssl:runtimeDatabaseSsl(process.env.DATABASE_URL)});await client.connect();
  try {
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const {rows}=await client.query(`SELECT DISTINCT ON(workspace_id) workspace_id,chain_sequence::text,curr_hash FROM audit_logs ORDER BY workspace_id,chain_sequence DESC`);
    const count=await client.query('SELECT count(*)::text AS count FROM audit_logs');
    await client.query('COMMIT');
    const payload={formatVersion:1,capturedAt:new Date().toISOString(),rowCount:count.rows[0].count,heads:rows};
    const json=canonical(payload);const sha256=createHash('sha256').update(json).digest('hex');const signature=createHmac('sha256',secret).update(json).digest('hex');
    await mkdir(path.dirname(target),{recursive:true});await writeFile(target,JSON.stringify({payload,sha256,signature},null,2),{flag:'wx',mode:0o600});
    process.stdout.write('Signed checkpoint captured. Preserve it in an independent, access-controlled repository.\n');
  } finally {await client.end();}
} else {
  const record=JSON.parse(await readFile(target,'utf8'));const json=canonical(record.payload);const hash=createHash('sha256').update(json).digest('hex');const expected=createHmac('sha256',secret).update(json).digest();const supplied=Buffer.from(record.signature??'','hex');
  if (hash!==record.sha256 || supplied.length!==expected.length || !timingSafeEqual(supplied,expected)) throw new Error('Checkpoint authentication failed.');
  const client=new pg.Client({connectionString:process.env.DATABASE_URL,ssl:runtimeDatabaseSsl(process.env.DATABASE_URL)});await client.connect();
  try {
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    for (const head of record.payload.heads) {
      const {rows}=await client.query('SELECT curr_hash,workspace_id FROM audit_logs WHERE chain_sequence=$1',[head.chain_sequence]);
      if(rows.length!==1||rows[0].curr_hash!==head.curr_hash||rows[0].workspace_id!==head.workspace_id)throw new Error('Historical checkpoint head is missing or changed.');
    }
    await client.query('COMMIT');process.stdout.write('Checkpoint signature and historical heads verified. Run full chain verification separately.\n');
  }finally{await client.end();}
}
