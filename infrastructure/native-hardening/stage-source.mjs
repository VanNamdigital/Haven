import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const sources = JSON.parse(readFileSync(new URL('./sources.json', import.meta.url), 'utf8'));
function verifiedSource(name) {
  const source = sources[name];
  assert.ok(source, 'Unknown native source');
  assert.match(source.archive, /^[a-z0-9.-]+\.tar\.(gz|xz)$/);
  const bytes = readFileSync(new URL(`./archives/${source.archive}`, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256, `Native archive checksum mismatch: ${name}`);
  return bytes;
}
const [name, destination] = process.argv.slice(2);
if (name === '--verify') {
  for (const packageName of Object.keys(sources)) verifiedSource(packageName);
  console.log('All three bundled native source archives match their pinned upstream checksums.');
} else {
  assert.ok(destination, 'Usage: node stage-source.mjs PACKAGE DESTINATION | --verify');
  writeFileSync(destination, verifiedSource(name));
  console.log(`Verified native source: ${name}`);
}
