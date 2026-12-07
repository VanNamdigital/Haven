import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const destination = process.argv[2];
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
  if (relative.endsWith('.sh') || /^infrastructure\/clamav\/.*\.conf$/.test(relative)) bytes = Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n'));
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bghp_[A-Za-z0-9]{30,}\b|\bAKIA[A-Z0-9]{16}\b/.test(bytes.toString('utf8'))) throw new Error(`Possible secret; review without printing its value: ${relative}`);
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, bytes);
  manifest.push({ path: relative, sha256: createHash('sha256').update(bytes).digest('hex') });
}
writeFileSync(path.join(target, 'PUBLIC_RELEASE.json'), JSON.stringify({
  product: 'Haven CE', license: 'AGPL-3.0-only',
  scope: 'Reviewed public source snapshot. No private development history, internal research/wiki, local credentials, project data, dependencies or build output.',
  files: manifest,
}, null, 2) + '\n');
console.log(`Exported ${manifest.length} reviewed source files to ${target}. No Git history was copied.`);
