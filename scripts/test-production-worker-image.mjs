import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
const [image, evidencePath] = process.argv.slice(2);
assert.ok(image, 'An explicitly selected test image is required');
const task = String.raw`
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');
const localRequire = createRequire('/app/backend/dist/worker.js');
const { JobsService } = localRequire('/app/backend/dist/modules/jobs/jobs.service.js');
const run = (command, args) => execFileSync(command, args, { encoding: 'utf8', timeout: 180000, maxBuffer: 4 * 1024 * 1024 });
const directory = fs.mkdtempSync('/tmp/haven-worker-smoke-');
const languages = ['eng', 'vie', 'rus', 'chi_sim', 'chi_tra'];
const packs = run('tesseract', ['--list-langs']);
for (const language of languages) assert.ok(packs.split(/\r?\n/).includes(language), 'Missing OCR pack: ' + language);
run('pdftoppm', ['-png', '-r', '150', '-f', '1', '-l', '1', '/fixtures/original.pdf', path.join(directory, 'page')]);
const page = fs.readdirSync(directory).find(name => /^page-\d+\.png$/.test(name));
assert.ok(page, 'Poppler did not render the fixture');
for (const language of languages) {
  const text = run('tesseract', [path.join(directory, page), 'stdout', '-l', language, '--psm', '6']);
  assert.ok(text.trim().length, 'OCR returned no text: ' + language);
  if (language === 'eng') assert.match(text, /Original document.*page 1/i);
}
const converter = path.join(directory, 'convert.mjs'), output = path.join(directory, 'model.xkt');
fs.writeFileSync(converter, JobsService.prototype.getIfcConversionScript(path.dirname(localRequire.resolve('web-ifc/web-ifc.wasm'))));
const conversionLog = run(process.execPath, [converter, '/ifc-fixtures/ndk-str.ifc', output, JSON.stringify({ skipPropertySets: true, excludeTypes: ['IFCSPACE'] })]);
assert.match(conversionLog, /Converted geometries: [1-9]\d*/);
assert.match(conversionLog, /Converted triangles: [1-9]\d*/);
const outputBytes = fs.statSync(output).size;
assert.ok(outputBytes > 1000);
console.log(JSON.stringify({ languages, pdfRendered: true, englishOcrFixture: true, ifcConverted: true, xktBytes: outputBytes, scope: 'Native runtime compatibility; language quality and production capacity remain separate gates' }));
`;
const stdout = execFileSync('docker', [
  'run', '--rm', '--network', 'none', '--read-only', '--cap-drop=ALL', '--tmpfs', '/tmp:rw,size=512m',
  '--mount', `type=bind,source=${path.resolve('output/watermark')},target=/fixtures,readonly`,
  '--mount', `type=bind,source=${path.resolve('test-fixtures')},target=/ifc-fixtures,readonly`,
  '--entrypoint', 'node', image, '-e', task,
], { encoding: 'utf8', timeout: 240000, maxBuffer: 5 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const result = { image, checkedAt: new Date().toISOString(), ...JSON.parse(stdout.trim()), productionModified: false };
if (evidencePath) writeFileSync(evidencePath, JSON.stringify(result, null, 2));
console.log(`Worker image smoke passed: five OCR packs, rendered PDF OCR and actual IFC converter (${result.xktBytes} XKT bytes).`);
