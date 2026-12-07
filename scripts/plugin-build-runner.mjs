import { mkdtemp, mkdir, readFile, rm, writeFile, cp, chmod, readdir, lstat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const exec = promisify(execFile);
const api = process.env.HAVEN_RELEASE_API ?? '';
const token = process.env.HAVEN_RELEASE_TOKEN ?? '';
const repo = process.env.HAVEN_RELEASE_REPO ?? '';
const image = process.env.HAVEN_BUILDER_IMAGE ?? '';
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'haven-plugin.mjs');
if (!/^https:\/\//.test(api) || !token || !repo || !/^.+@sha256:[a-f0-9]{64}$/.test(image)) throw new Error('Configure HTTPS release API, credentials, source repository and digest-pinned offline builder image.');
const request = async (route, method = 'GET', body, lease) => {
  const response = await fetch(`${api.replace(/\/$/,'')}${route}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body instanceof FormData ? {} : { 'Content-Type':'application/json' }), ...(lease ? { 'x-build-lease':lease } : {}) }, body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`Release API failed (${response.status}).`); return response;
};
const payload = await (await request('/admin/plugin-builds/claim','POST')).json();
const job = payload?.data ?? payload;
if (!job) { process.stdout.write('No queued plugin build.\n'); process.exit(0); }
if (!/^[a-f0-9]{40}$/.test(job.revision) || !/^[a-f0-9]{64}$/.test(job.candidateSha256) || !/^[0-9a-f-]{36}$/i.test(job.id)) throw new Error('Invalid build job identity.');
const root = await mkdtemp(path.join(os.tmpdir(),'haven-isolated-build-'));
try {
  const checkout = path.join(root,'source'); await mkdir(checkout);
  // Checkout is detached and contains only the requested committed revision.
  await exec('git',['clone','--no-hardlinks','--no-checkout','--',path.resolve(repo),checkout],{timeout:120000,maxBuffer:8192,windowsHide:true});
  await exec('git',['-c','core.hooksPath=/dev/null','checkout','--detach',job.revision],{cwd:checkout,timeout:60000,maxBuffer:8192,windowsHide:true});
  const bytes = Buffer.from(await (await request(`/admin/plugin-releases/${job.candidateId}/package`)).arrayBuffer());
  if (bytes.length>64*1024*1024 || createHash('sha256').update(bytes).digest('hex')!==job.candidateSha256) throw new Error('Candidate package hash mismatch.');
  await writeFile(path.join(root,'candidate.tgz'),bytes);
  await cp(script,path.join(root,'haven-plugin.mjs'));
  await chmod(root,0o755);
  const writable = async directory => { await chmod(directory,0o777); for (const entry of await readdir(directory)) { const target=path.join(directory,entry); const info=await lstat(target); if (info.isDirectory()) await writable(target); else if (info.isFile()) await chmod(target,0o666); } };
  await writable(checkout);
  // No network, host credentials, docker socket, privilege or production paths.
  // The builder image contains Node/npm and the lockfile's offline npm cache.
  const buildCode = `const fs=require('fs'),cp=require('child_process'); fs.cpSync('/opt/haven/npm-cache','/tmp/npm-cache',{recursive:true}); const run=(a)=>cp.execFileSync('node',['/input/haven-plugin.mjs',...a],{stdio:'inherit',env:{...process.env,HAVEN_PLUGIN_ROOT:'/work'}}); const catalog=JSON.parse(fs.readFileSync('/work/backend/src/generated/plugin-packages.registry.json')); run([catalog.plugins.some(p=>p.id===${JSON.stringify(job.pluginId)})?'upgrade':'install','/input/candidate.tgz']); cp.execFileSync('npm',['ci','--offline','--ignore-scripts','--cache','/tmp/npm-cache'],{stdio:'inherit'}); cp.execFileSync('npm',['run','postinstall'],{stdio:'inherit'}); cp.execFileSync('npm',['run','build'],{stdio:'inherit'}); fs.copyFileSync('/work/backend/dist/generated/plugin-packages.registry.json','/work/frontend/dist/plugin-catalog.json');`;
  await writeFile(path.join(root,'build.cjs'),buildCode);
  await exec('docker',['run','--rm','--network','none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--pids-limit','256','--memory','3g','--cpus','2','--user','1000:1000','--tmpfs','/tmp:rw,nosuid,nodev,size=1g','--mount',`type=bind,source=${checkout},target=/work`,'--mount',`type=bind,source=${root},target=/input,readonly`,'--workdir','/work',image,'node','/input/build.cjs'],{timeout:20*60_000,maxBuffer:256*1024,windowsHide:true});
  const archive = path.join(root,'artifact.tgz');
  const { stdout } = await exec(process.execPath,[script,'pack-build',checkout,archive,job.revision,job.candidateSha256,image],{timeout:60000,maxBuffer:8192,windowsHide:true});
  const evidence=JSON.parse(stdout); const form=new FormData(); form.append('evidence',JSON.stringify(evidence)); form.append('artifact',new Blob([await readFile(archive)],{type:'application/gzip'}),'artifact.tgz');
  await request(`/admin/plugin-builds/${job.id}/artifact`,'POST',form,job.leaseToken);
  process.stdout.write(`Build ${job.id} completed; artifact awaits deployment.\n`);
} catch {
  await request(`/admin/plugin-builds/${job.id}/fail`,'POST',undefined,job.leaseToken).catch(()=>undefined);
  throw new Error('Isolated plugin build failed. No deployment was performed.');
} finally { await rm(root,{recursive:true,force:true}); }
