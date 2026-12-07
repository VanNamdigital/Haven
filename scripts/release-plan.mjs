import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
const config=JSON.parse(await readFile(process.argv[2]??'infrastructure/release/deployment.example.json','utf8'));
const digest=value=>typeof value==='string'&&/^.+@sha256:[a-f0-9]{64}$/.test(value);
const required=['api','worker','frontend'];
if(!/^[a-f0-9]{40}$/.test(config.revision??'')||!/^[a-f0-9]{64}$/.test(config.catalogSha256??'')||required.some(service=>!digest(config.images?.[service])||!digest(config.previousImages?.[service])))throw new Error('Fill revision, catalog digest, and all current/previous immutable image references.');
const manifest=JSON.parse(await readFile(path.resolve(config.sourceManifest),'utf8'));
if(manifest.revision!==config.revision||manifest.workingTreeDirty!==false||manifest.catalogSha256!==config.catalogSha256)throw new Error('Deployment source must be a matching clean, committed build.');
const report={formatVersion:1,status:'PLAN_ONLY',revision:config.revision,catalogSha256:config.catalogSha256,images:config.images,previousImages:config.previousImages,migrations:manifest.migrations,deployed:false,
  rollout:['Verify signed image/SBOM/security reports and independent DB/object backup.', 'Pause new upload grants and drain scan/derivative/email queues.', 'Apply forward migrations once using the migration role; runtime role remains restricted.', 'Roll API, worker and frontend to the same revision/catalog.', 'Verify readiness, catalog hashes and actual delivery/scan/signature/Office probes.', 'Observe alerts and latency before reopening uploads.'],
  rollback:['Pause writes and stop new workers.', 'Confirm the previous code understands the forward schema. Never undo a migration automatically.', 'Restore API, worker and frontend together to previous immutable images.', 'Recheck readiness/catalog/delivery, resume retained cleanup/outbox records.', 'Use isolated DB/object recovery only under the documented DR procedure.']};
const target=path.resolve(config.report??'output/release/deployment-plan.json');await mkdir(path.dirname(target),{recursive:true});await writeFile(target,JSON.stringify(report,null,2));process.stdout.write(`Saved deployment and rollback plan: ${target}\n`);
