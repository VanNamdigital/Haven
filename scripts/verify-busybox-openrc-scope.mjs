import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

export const busyboxOpenrcAdvisory = 'https://security-tracker.debian.org/tracker/CVE-2026-140044';
export const busyboxScopePackages = ['busybox', 'busybox-binsh', 'ssl_client'];

// Alpine 3.25's source-package advisory also matches the signed 3.24 BusyBox
// packages in this worker. The vulnerable component is the extras OpenRC httpd
// service. Require its package, service file AND httpd applet to be absent.
export function assertBusyboxOpenrcScope(evidence, version) {
  assert.equal(evidence.advisory, busyboxOpenrcAdvisory);
  assert.equal(evidence.justification, 'vulnerable_code_not_present');
  assert.equal(version, '1.37.0-r32', 'BusyBox scope version has not been reviewed');
  assert.equal(evidence.completeFilesystemWalk, true);
  assert.deepEqual(evidence.httpdPaths, [], 'OpenRC httpd service/file exists in the runtime image');
  assert.deepEqual(evidence.packages.map(item => item.name), busyboxScopePackages);
  for (const item of evidence.packages) assert.equal(item.version, version);
  assert.ok(evidence.applets.includes('ash') && evidence.applets.includes('awk'));
  assert.ok(!evidence.applets.includes('httpd'), 'BusyBox httpd applet is installed');
  assert.match(evidence.apkDatabaseSha256, /^[a-f0-9]{64}$/);
}

export function verifyBusyboxOpenrcScope(image, version) {
  const script = String.raw`
    const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
    const { execFileSync } = require('node:child_process');
    const database = fs.readFileSync('/lib/apk/db/installed', 'utf8');
    const packages = database.trim().split(/\n\n+/).filter(entry => /^P:(?:busybox(?:-[\w-]+)?|ssl_client|openrc)$/m.test(entry)).map(entry => ({
      name: /^P:(.+)$/m.exec(entry)?.[1], version: /^V:(.+)$/m.exec(entry)?.[1],
    })).sort((a, b) => a.name.localeCompare(b.name));
    const httpdPaths = [];
    function walk(directory) {
      for (const name of fs.readdirSync(directory)) {
        const file = path.join(directory, name);
        if (['/dev', '/proc', '/sys'].includes(file)) continue;
        const stat = fs.lstatSync(file);
        if (stat.isDirectory()) walk(file);
        else if (/^(?:busybox[-_])?httpd(?:\.initd)?$/i.test(name)) httpdPaths.push(file);
      }
    }
    walk('/');
    const applets = execFileSync('/bin/busybox', ['--list'], { encoding: 'utf8' }).trim().split(/\r?\n/).sort();
    console.log(JSON.stringify({ packages, applets, httpdPaths: httpdPaths.sort(), completeFilesystemWalk: true,
      apkDatabaseSha256: crypto.createHash('sha256').update(database).digest('hex') }));
  `;
  const result = JSON.parse(execFileSync('docker', [
    'run', '--rm', '--user', '0:0', '--network', 'none', '--read-only', '--cap-drop=ALL',
    '--entrypoint', 'node', image, '-e', script,
  ], { encoding: 'utf8', timeout: 120000, maxBuffer: 1024 * 1024 }));
  const evidence = { ...result, advisory: busyboxOpenrcAdvisory, justification: 'vulnerable_code_not_present' };
  assertBusyboxOpenrcScope(evidence, version);
  return evidence;
}
