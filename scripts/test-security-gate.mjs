import assert from 'node:assert/strict';
import { evaluateAuditResult } from './verify-audit-advisories.mjs';
import { validateImageScan } from './validate-image-scan.mjs';
import { assertNativeManifest, assertScanImageIdentity } from './verify-native-hardening.mjs';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { sqliteCliAdvisory } from './verify-sqlite-cli-scope.mjs';
import { busyboxOpenrcAdvisory, busyboxScopePackages } from './verify-busybox-openrc-scope.mjs';
const clean = { auditReportVersion: 2, vulnerabilities: {}, metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 } } };
const result = (report, status = 0) => ({ status, stdout: JSON.stringify(report) });
assert.equal(evaluateAuditResult(result(clean)).passed, true);
for (const failure of [
  { status: null, stdout: '', error: new Error('network') },
  { status: 2, stdout: JSON.stringify(clean) },
  { status: 0, signal: 'SIGTERM', stdout: JSON.stringify(clean) },
  { status: 0, stdout: 'not JSON' }, result({}), result({ ...clean, error: { code: 'ENOAUDIT' } }),
  result({ ...clean, metadata: { vulnerabilities: { ...clean.metadata.vulnerabilities, high: 1, total: 1 } } }), result(clean, 1),
]) assert.throws(() => evaluateAuditResult(failure));
const finding = { auditReportVersion: 2, vulnerabilities: { example: {
  severity: 'high', via: [{ url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc' }], nodes: ['node_modules/example'],
} }, metadata: { vulnerabilities: { ...clean.metadata.vulnerabilities, high: 1, total: 1 } } };
assert.equal(evaluateAuditResult(result(finding, 1)).passed, false);
assert.deepEqual(evaluateAuditResult(result(finding, 1)).findings[0].via, ['GHSA-aaaa-bbbb-cccc']);
assert.throws(() => evaluateAuditResult(result({ ...finding, vulnerabilities: { example: { severity: 'high', via: [{}], nodes: [] } } }, 1)));
console.log('Security gate rejects failed scans, malformed/incomplete reports, mismatched counts and unidentified advisories.');

const image = { matches: [], descriptor: { name: 'grype', db: { status: { valid: true } } }, source: { target: 'fixture-image' }, distro: { name: 'debian' } };
const sbom = { bomFormat: 'CycloneDX', components: [{ name: 'fixture-package' }] };
assert.deepEqual(validateImageScan(image, sbom), { matches: 0, components: 1 });
for (const broken of [
  {}, { ...image, matches: undefined },
  { ...image, descriptor: { name: 'grype', db: { status: { valid: false } } } },
  { ...image, descriptor: { name: 'grype', db: { status: { valid: true }, error: 'DB failure' } } },
  { ...image, source: {} }, { ...image, distro: {} },
  { ...image, ignoredMatches: [{}] }, { ...image, ignoredMatches: {} },
  ...['High', 'Critical', 'Unknown', undefined].map(severity => ({ ...image, matches: [{ vulnerability: { id: 'CVE-fixture', severity }, artifact: { name: 'fixture-package' } }] })),
]) assert.throws(() => validateImageScan(broken, sbom));
assert.throws(() => validateImageScan(image, { ...sbom, components: [] }));
assert.throws(() => validateImageScan(image, { ...sbom, bomFormat: 'invalid' }));
console.log('Image gate rejects invalid databases, missing image identity/SBOM, unknown severity and high/critical findings.');

const nativeSources = JSON.parse(readFileSync(new URL('../infrastructure/native-hardening/sources.json', import.meta.url), 'utf8'));
const nativeProof = { schemaVersion: 1, packages: [{ name: 'zlib', ...nativeSources.zlib, binaries: [{ path: '/lib/libz.so.1.3.2', sha256: 'a'.repeat(64) }] }] };
assertNativeManifest(nativeProof, ['zlib']);
for (const mutate of [
  proof => { proof.schemaVersion = 2; },
  proof => { proof.packages[0].revision = 'unreviewed'; },
  proof => { proof.packages[0].sha256 = 'b'.repeat(64); },
  proof => { proof.packages[0].fixes.push('CVE-unreviewed'); },
  proof => { proof.packages[0].binaries = []; },
  proof => { proof.packages[0].binaries[0].path = '/lib/../../secret'; },
  proof => { proof.packages[0].binaries[0].sha256 = 'invalid'; },
]) {
  const changed = structuredClone(nativeProof);
  mutate(changed);
  assert.throws(() => assertNativeManifest(changed, ['zlib']));
}
assert.throws(() => assertNativeManifest(nativeProof, ['zlib', 'tiff', 'tesseract-ocr']));
const nativeFinding = { vulnerability: { id: 'CVE-2026-85091', severity: 'High' }, artifact: { name: 'zlib', purl: 'pkg:apk/alpine/zlib@fixture' } };
const nativeImage = { ...image, source: { target: { imageID: `sha256:${'a'.repeat(64)}` } } };
const verification = { imageId: nativeImage.source.target.imageID, fixedFindings: [{ id: nativeFinding.vulnerability.id, package: 'zlib', purl: nativeFinding.artifact.purl }] };
validateImageScan({ ...nativeImage, matches: [nativeFinding] }, sbom, verification);
assert.throws(() => validateImageScan({ ...nativeImage, matches: [nativeFinding] }, sbom, { ...verification, imageId: `sha256:${'b'.repeat(64)}` }));
for (const changed of [
  { ...nativeFinding, vulnerability: { ...nativeFinding.vulnerability, id: 'CVE-unreviewed' } },
  { ...nativeFinding, artifact: { ...nativeFinding.artifact, name: 'other' } },
  { ...nativeFinding, artifact: { ...nativeFinding.artifact, purl: 'pkg:apk/alpine/zlib@other' } },
]) assert.throws(() => validateImageScan({ ...nativeImage, matches: [changed] }, sbom, verification));
console.log('Native gate rejects unreviewed sources/advisories, missing binaries, unsafe paths and unrelated findings.');

const digest = value => `sha256:${createHash('sha256').update(value).digest('hex')}`;
const configBytes = Buffer.from(JSON.stringify({ config: {}, rootfs: { diff_ids: [] } }));
const configDigest = digest(configBytes);
const manifestBytes = Buffer.from(JSON.stringify({ schemaVersion: 2, config: { digest: configDigest } }));
const boundImage = { source: { target: { config: configBytes.toString('base64'), imageID: configDigest, manifest: manifestBytes.toString('base64'), manifestDigest: digest(manifestBytes) } } };
const boundSbom = { metadata: { component: { version: boundImage.source.target.manifestDigest } } };
assertScanImageIdentity(boundImage, boundSbom);
assertScanImageIdentity(boundImage, { metadata: { component: { version: configDigest } } });
assertScanImageIdentity(boundImage, { metadata: { component: { name: 'sha256', version: configDigest.slice(7) } } });
const indexDigest = `sha256:${'c'.repeat(64)}`;
const indexSbom = { metadata: { component: { name: 'sha256', version: indexDigest.slice(7) } } };
assert.throws(() => assertScanImageIdentity(boundImage, indexSbom));
assertScanImageIdentity(boundImage, indexSbom, indexDigest);
assert.throws(() => assertScanImageIdentity(boundImage, indexSbom, `sha256:${'d'.repeat(64)}`));
assert.throws(() => assertScanImageIdentity(boundImage, { metadata: { component: { name: 'tag', version: configDigest.slice(7) } } }));
assert.throws(() => assertScanImageIdentity(boundImage, { metadata: { component: { version: 'wrong-image' } } }));
for (const mutate of [
  target => { target.config = Buffer.from('{}').toString('base64'); },
  target => { target.manifestDigest = 'wrong-digest'; },
  target => {
    const changed = Buffer.from(JSON.stringify({ config: { digest: 'other-config' } }));
    target.manifest = changed.toString('base64'); target.manifestDigest = digest(changed);
  },
]) {
  const changed = structuredClone(boundImage);
  mutate(changed.source.target);
  assert.throws(() => assertScanImageIdentity(changed, boundSbom));
}
console.log('Image identity gate rejects tampered config/manifest, mismatched SBOM and cross-image backport evidence.');

const sqliteFinding = { vulnerability: { id: 'CVE-2026-119586', severity: 'High' }, artifact: { name: 'sqlite-libs', version: '3.54.1-r0', purl: 'pkg:apk/alpine/sqlite-libs@3.54.1-r0' } };
const sqliteEvidence = { advisory: sqliteCliAdvisory, justification: 'vulnerable_code_not_present', completeFilesystemWalk: true,
  cliPaths: [], apkDatabaseSha256: 'e'.repeat(64), packages: [{ name: 'sqlite-libs', version: sqliteFinding.artifact.version, files: ['/usr/lib/libsqlite3.so.0', '/usr/lib/libsqlite3.so.3.54.1'] }] };
const sqliteVerification = { imageId: nativeImage.source.target.imageID, runtimeImageId: indexDigest, fixedFindings: [], notAffectedFindings: [
  { id: sqliteFinding.vulnerability.id, package: sqliteFinding.artifact.name, version: sqliteFinding.artifact.version, purl: sqliteFinding.artifact.purl, runtimeImageId: indexDigest, evidence: sqliteEvidence },
] };
const sqliteImage = { ...nativeImage, matches: [sqliteFinding] };
validateImageScan(sqliteImage, sbom, sqliteVerification);
for (const mutate of [
  item => { item.id = 'CVE-unreviewed'; },
  item => { item.package = 'sqlite'; },
  item => { item.purl = 'pkg:apk/alpine/sqlite-libs@other'; },
  item => { item.version = 'other'; },
  item => { item.runtimeImageId = configDigest; },
  item => { item.evidence.advisory = 'unreviewed'; },
  item => { item.evidence.completeFilesystemWalk = false; },
  item => { item.evidence.cliPaths.push('/usr/bin/sqlite3'); },
  item => { item.evidence.packages.push({ name: 'sqlite', version: '3.54.1-r0', files: ['/usr/bin/sqlite3'] }); },
  item => { item.evidence.packages[0].files.push('/usr/bin/renamed-sqlite-cli'); },
  item => { item.evidence.apkDatabaseSha256 = 'invalid'; },
]) {
  const changed = structuredClone(sqliteVerification);
  mutate(changed.notAffectedFindings[0]);
  assert.throws(() => validateImageScan(sqliteImage, sbom, changed));
}
assert.throws(() => validateImageScan(sqliteImage, sbom, { ...sqliteVerification, notAffectedFindings: [] }));
console.log('SQLite CLI scope gate rejects installed shells, incomplete inventories, unrelated advisories/packages/versions and cross-image evidence.');

const httpdFinding = { vulnerability: { id: 'CVE-2026-140044', severity: 'High' }, artifact: { name: 'busybox', version: '1.37.0-r32', purl: 'pkg:apk/alpine/busybox@1.37.0-r32' } };
const httpdEvidence = { advisory: busyboxOpenrcAdvisory, justification: 'vulnerable_code_not_present', completeFilesystemWalk: true,
  httpdPaths: [], applets: ['ash', 'awk'], apkDatabaseSha256: 'f'.repeat(64), packages: busyboxScopePackages.map(name => ({ name, version: '1.37.0-r32' })) };
const httpdVerification = { imageId: nativeImage.source.target.imageID, runtimeImageId: indexDigest, fixedFindings: [], notAffectedFindings: [
  { id: httpdFinding.vulnerability.id, package: httpdFinding.artifact.name, version: httpdFinding.artifact.version, purl: httpdFinding.artifact.purl, runtimeImageId: indexDigest, evidence: httpdEvidence },
] };
const httpdImage = { ...nativeImage, matches: [httpdFinding] };
validateImageScan(httpdImage, sbom, httpdVerification);
for (const mutate of [
  item => { item.id = 'CVE-unreviewed'; },
  item => { item.package = 'busybox-extras-openrc'; },
  item => { item.version = '1.38.0-r9'; },
  item => { item.runtimeImageId = configDigest; },
  item => { item.evidence.httpdPaths.push('/etc/init.d/httpd'); },
  item => { item.evidence.applets.push('httpd'); },
  item => { item.evidence.packages.push({ name: 'openrc', version: '1' }); },
  item => { item.evidence.packages[0].version = '1.37.0-r31'; },
  item => { item.evidence.completeFilesystemWalk = false; },
]) {
  const changed = structuredClone(httpdVerification);
  mutate(changed.notAffectedFindings[0]);
  assert.throws(() => validateImageScan(httpdImage, sbom, changed));
}
console.log('BusyBox scope gate rejects OpenRC/httpd packages, service files, httpd applets, unreviewed versions and mismatched images.');
