import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// CVE-2026-119586 affects the SQLite command-line shell's .recover output,
// not libsqlite3. This single reviewed scope rule is deliberately separate
// from fixed-source backports. Never accept generic VEX/ignore declarations.
export const sqliteCliAdvisory = 'https://ubuntu.com/security/CVE-2026-119586';

export function assertSqliteCliScope(evidence, version) {
  assert.equal(evidence.advisory, sqliteCliAdvisory);
  assert.equal(evidence.justification, 'vulnerable_code_not_present');
  assert.equal(evidence.completeFilesystemWalk, true);
  assert.deepEqual(evidence.cliPaths, [], 'SQLite CLI exists in the runtime image');
  assert.deepEqual(evidence.packages.map(item => item.name), ['sqlite-libs'], 'SQLite shell package is installed');
  const library = evidence.packages[0];
  assert.equal(library.version, version);
  assert.ok(library.files.length > 0);
  for (const file of library.files) assert.match(file, /^\/usr\/lib\/libsqlite3\.so(?:\.[\d.]+)?$/);
  assert.match(evidence.apkDatabaseSha256, /^[a-f0-9]{64}$/);
}

export function verifySqliteCliScope(image, version) {
  const script = String.raw`
    const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
    const database = fs.readFileSync('/lib/apk/db/installed', 'utf8');
    const packages = database.trim().split(/\n\n+/).filter(entry => /^o:sqlite(?:3)?$/m.test(entry) || /^P:sqlite(?:3)?(?:-|$)/m.test(entry)).map(entry => {
      let directory = ''; const files = [];
      for (const line of entry.split('\n')) {
        if (line.startsWith('F:')) directory = line.slice(2);
        if (line.startsWith('R:')) files.push('/' + directory + '/' + line.slice(2));
      }
      return { name: /^P:(.+)$/m.exec(entry)?.[1], version: /^V:(.+)$/m.exec(entry)?.[1], files: files.sort() };
    }).sort((a, b) => a.name.localeCompare(b.name));
    const cliPaths = [];
    function walk(directory) {
      for (const name of fs.readdirSync(directory)) {
        const file = path.join(directory, name);
        if (['/dev', '/proc', '/sys'].includes(file)) continue;
        const stat = fs.lstatSync(file);
        if (stat.isDirectory()) walk(file);
        else if (/^sqlite(?:3)?(?:\.exe)?$/i.test(name)) cliPaths.push(file);
      }
    }
    walk('/');
    console.log(JSON.stringify({ packages, cliPaths: cliPaths.sort(), completeFilesystemWalk: true,
      apkDatabaseSha256: crypto.createHash('sha256').update(database).digest('hex') }));
  `;
  const result = JSON.parse(execFileSync('docker', [
    'run', '--rm', '--user', '0:0', '--network', 'none', '--read-only', '--cap-drop=ALL',
    '--entrypoint', 'node', image, '-e', script,
  ], { encoding: 'utf8', timeout: 120000, maxBuffer: 1024 * 1024 }));
  const evidence = { ...result, advisory: sqliteCliAdvisory, justification: 'vulnerable_code_not_present' };
  assertSqliteCliScope(evidence, version);
  return evidence;
}
