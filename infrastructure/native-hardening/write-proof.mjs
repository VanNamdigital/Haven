import { readFileSync, readdirSync, lstatSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
const [root, ...names] = process.argv.slice(2);
const sources=JSON.parse(readFileSync('/hardening/sources.json','utf8'));
const walk=dir=>readdirSync(dir).flatMap(name=>{const file=path.join(dir,name),stat=lstatSync(file);return stat.isDirectory()?walk(file):stat.isFile()?[file]:[];});
const files=walk(root);
const packages=names.map(name=>{
  const matches=files.filter(file=> name==='zlib'?/\/libz\.so\./.test(file):name==='tiff'?/\/libtiff(xx)?\.so\./.test(file):/\/(libtesseract\.so\.|bin\/tesseract$)/.test(file));
  if(!matches.length)throw new Error('Missing native output: '+name);
  return {name,...sources[name],binaries:matches.map(file=>({path:'/'+path.relative(root,file),sha256:createHash('sha256').update(readFileSync(file)).digest('hex')}))};
});
mkdirSync(path.join(root,'usr/share/haven-hardening'),{recursive:true});
writeFileSync(path.join(root,'usr/share/haven-hardening/native-proof.json'),JSON.stringify({schemaVersion:1,packages},null,2));
