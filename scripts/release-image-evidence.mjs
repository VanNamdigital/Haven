import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const [directory,mode]=process.argv.slice(2);if(!directory||!['--local','--publish'].includes(mode))throw new Error('Explicit local/published image evidence directory required.');
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();const names=['api','worker','frontend'];const evidence=[];
if(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim())throw new Error('Release evidence requires the same clean source checkout as the image build.');
for(const [index,name]of names.entries()){
  const image=JSON.parse(await readFile(path.join(directory,`${index}-image.json`),'utf8'))[0];
  const verification=JSON.parse(await readFile(path.join(directory,'security',name==='api'?'api-image-verification.json':`${name}-verified-backports.json`),'utf8'));
  if(image.Config?.Labels?.['org.opencontainers.image.revision']!==revision||verification.runtimeImageId!==image.Id||verification.unresolvedHighCritical!==0)throw new Error('Image revision/security binding mismatch.');
  const tag=image.RepoTags?.find(value=>value.endsWith(`:${revision}`));if(!tag)throw new Error('Revision tag is missing.');const repository=tag.slice(0,-revision.length-1);
  const digest=image.RepoDigests?.find(value=>value.startsWith(`${repository}@sha256:`));
  if(mode==='--publish'&&!digest)throw new Error('Published registry manifest digest is unavailable; do not substitute the local image ID.');
  const bytes=await readFile(path.join(directory,'security',`${name}-sbom.cdx.json`));
  evidence.push({service:name,imageId:image.Id,registryReference:digest??null,revision,sbomSha256:createHash('sha256').update(bytes).digest('hex'),verification});
}
await writeFile(path.join(directory,'release-images.json'),JSON.stringify({formatVersion:1,status:mode==='--publish'?'PUBLISHED_AND_SCANNED':'LOCAL_BUILD_AND_SCAN_ONLY',revision,observedAt:new Date().toISOString(),images:evidence,deployed:false},null,2));
process.stdout.write('Image/security evidence recorded. Database and rollout remain separate operator steps.\n');
