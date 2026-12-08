import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isUtf8 } from 'node:buffer';
import path from 'node:path';

const destination = process.argv[2];
const baseline = process.argv[3] ? path.resolve(process.argv[3]) : null;
if (!destination) throw new Error('Usage: node scripts/export-public.mjs NEW_EMPTY_DIRECTORY');
const root = process.cwd();
const target = path.resolve(destination);
if (existsSync(target)) throw new Error('Destination must not exist; never overwrite a checkout.');
const roots = new Set(['backend', 'frontend', 'infrastructure', 'plugin-sdk', 'plugins', 'scripts', 'vendor', 'test-fixtures', 'docs', 'licenses', '.github']);
const files = new Set(['.dockerignore', '.env.example', '.gitattributes', '.gitignore', '.npmrc', 'package.json', 'package-lock.json', 'tsconfig.base.json', 'LICENSE', 'NOTICE', 'TRADEMARK.md', 'THIRD_PARTY_NOTICES.md', 'README.md', 'CONTRIBUTING.md', 'SECURITY.md']);
const paths = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\0');
const manifest = [];
for (const relative of [...new Set(paths)].sort()) {
  if (!relative || !(roots.has(relative.split('/')[0]) || files.has(relative))) continue;
  if (/(^|\/)(node_modules|dist|output|coverage|\.git)(\/|$)/.test(relative)) throw new Error(`Local artifact in source list: ${relative}`);
  if (/(^|\/)\.env(?:\.|$)/.test(relative) && !['.env.example', 'infrastructure/.env.prod.example', 'infrastructure/release/.env.example'].includes(relative)) throw new Error(`Local environment in source list: ${relative}`);
  const source = path.resolve(root, relative);
  if (!source.startsWith(root + path.sep) || !statSync(source).isFile()) continue;
  const output = path.resolve(target, relative);
  if (!output.startsWith(target + path.sep)) throw new Error('Unsafe export path');
  let bytes = readFileSync(source);
  // Preserve the reviewed public release's line endings and legal bytes when
  // Windows checkout conversion is the only difference. Never replace changed text.
  const previous = baseline ? path.resolve(baseline, relative) : null;
  if (previous && previous.startsWith(baseline + path.sep) && existsSync(previous) && isUtf8(bytes) && !bytes.includes(0)) {
    const original = readFileSync(previous);
    if (isUtf8(original) && !original.includes(0)) {
      const normalized = bytes.toString('utf8').replaceAll('\r\n', '\n');
      const originalText = original.toString('utf8');
      bytes = normalized === originalText.replaceAll('\r\n', '\n')
        ? original : Buffer.from(originalText.includes('\r\n') ? normalized.replaceAll('\n', '\r\n') : normalized);
    }
  }
  if (relative.endsWith('.sh') || /^infrastructure\/clamav\/.*\.conf$/.test(relative) || /\/generated\/[^/]+\.(ts|json)$/.test(relative)) bytes = Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n'));
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bghp_[A-Za-z0-9]{30,}\b|\bAKIA[A-Z0-9]{16}\b/.test(bytes.toString('utf8'))) throw new Error(`Possible secret; review without printing its value: ${relative}`);
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, bytes);
  manifest.push({ path: relative, sha256: createHash('sha256').update(bytes).digest('hex') });
}
let manifestText = JSON.stringify({
  product: 'Haven CE', license: 'AGPL-3.0-only',
  scope: 'Reviewed public source snapshot with selected promotional screenshots of a synthetic demo project. No private development history, internal research/wiki, local credentials, customer project data, dependencies or build output.',
  files: manifest,
}, null, 2) + '\n';
if (baseline && existsSync(path.join(baseline, 'PUBLIC_RELEASE.json')) && readFileSync(path.join(baseline, 'PUBLIC_RELEASE.json'), 'utf8').includes('\r\n')) manifestText = manifestText.replaceAll('\n', '\r\n');
writeFileSync(path.join(target, 'PUBLIC_RELEASE.json'), manifestText);
console.log(`Exported ${manifest.length} reviewed source files to ${target}. No Git history was copied.`);
