import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'backend/package.json'));
const { JobsService } = require(path.join(root, 'backend/dist/modules/jobs/jobs.service'));
const directory = path.join(root, 'output/production-signoff/2026-10-03-hardening/ifc-compatibility');
await mkdir(directory, { recursive: true });
const fixture = path.join(root, 'test-fixtures/ndk-str.ifc');
const target = path.join(directory, 'model.xkt');
const script = path.join(directory, 'convert-ifc.mjs');
const wasmDirectory = path.dirname(require.resolve('web-ifc/web-ifc.wasm'));
// Exercise the exact worker converter script, including its WASM path/patches.
await writeFile(script, JobsService.prototype.getIfcConversionScript(wasmDirectory));
const log = execFileSync(process.execPath, ['--max-old-space-size=2048', script, fixture, target, JSON.stringify({ skipPropertySets: true, excludeTypes: ['IFCSPACE'] })], {
  timeout: 180000, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8', cwd: root,
  env: { ...process.env, SCARF_ANALYTICS: 'false', DO_NOT_TRACK: '1' },
});
await writeFile(path.join(directory, 'converter.log'), log);
const bytes = await readFile(target);
assert.ok(bytes.length > 1000, 'Expected a nonempty XKT artifact');
assert.match(log, /Converted geometries: [1-9]\d*/);
assert.match(log, /Converted triangles: [1-9]\d*/);
await writeFile(path.join(directory, 'report.json'), JSON.stringify({
  checkedAt: new Date().toISOString(), fixture: 'test-fixtures/ndk-str.ifc',
  sourceSha256: createHash('sha256').update(await readFile(fixture)).digest('hex'),
  outputSha256: createHash('sha256').update(bytes).digest('hex'), outputBytes: bytes.length,
  scope: 'Actual worker converter compatibility; browser rendering/large-file capacity remain separate gates',
}, null, 2));
console.log(`Worker IFC conversion compatibility passed: ${bytes.length} XKT bytes.`);
