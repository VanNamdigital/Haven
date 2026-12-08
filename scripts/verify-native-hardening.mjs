import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { verifySqliteCliScope } from './verify-sqlite-cli-scope.mjs';
import { busyboxScopePackages, verifyBusyboxOpenrcScope } from './verify-busybox-openrc-scope.mjs';

const sources = JSON.parse(readFileSync(new URL('../infrastructure/native-hardening/sources.json', import.meta.url), 'utf8'));
const hash = value => createHash('sha256').update(value).digest('hex');
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const allowedPath = (name, value) => ({
  zlib: /^\/lib\/libz\.so\.[\w.-]+$/,
  tiff: /^\/usr\/lib\/libtiff(xx)?\.so\.[\d.]+$/,
  'tesseract-ocr': /^\/usr\/(lib\/libtesseract\.so\.[\d.]+|bin\/tesseract)$/,
}[name]?.test(value));

export function assertNativeManifest(proof, names) {
  assert.equal(proof.schemaVersion, 1);
  assert.deepEqual(proof.packages.map(item => item.name).sort(), [...names].sort(), 'Unexpected native package coverage');
  for (const item of proof.packages) {
    const { name, binaries, ...source } = item;
    assert.deepEqual(source, sources[name], 'Native source is not pinned to the reviewed revision/checksum');
    assert.ok(Array.isArray(binaries) && binaries.length > 0, 'Missing native binary');
    assert.equal(new Set(binaries.map(binary => binary.path)).size, binaries.length);
    for (const binary of binaries) {
      assert.ok(allowedPath(name, binary.path), 'Unsafe/unexpected native binary path');
      assert.match(binary.sha256, /^[a-f0-9]{64}$/);
    }
  }
}

// Compare runtime binaries with an independently built native stage from this
// checkout. A self-declared manifest or a version string alone is insufficient.
export function assertScanImageIdentity(report, sbom, runtimeImageId) {
  const target = report.source?.target;
  assert.ok(target?.config && target.imageID, 'Scan must retain the immutable image config');
  const configBytes = Buffer.from(target.config, 'base64');
  assert.equal(`sha256:${hash(configBytes)}`, target.imageID, 'Scan config digest mismatch');
  const imageDigests = new Set([target.imageID]);
  if (target.manifest) {
    const manifestBytes = Buffer.from(target.manifest, 'base64');
    assert.equal(`sha256:${hash(manifestBytes)}`, target.manifestDigest, 'Scan manifest digest mismatch');
    assert.equal(JSON.parse(manifestBytes).config.digest, target.imageID, 'Manifest points to a different image config');
    imageDigests.add(target.manifestDigest);
  }
  // Containerd image stores expose an OCI index ID while Grype retains the
  // platform config/manifest IDs. The caller separately compares the runtime
  // config and complete filesystem layers before accepting that index ID.
  if (runtimeImageId !== undefined) {
    assert.match(runtimeImageId, /^sha256:[a-f0-9]{64}$/);
    imageDigests.add(runtimeImageId);
  }
  const component = sbom.metadata?.component;
  const sbomDigest = component?.name === 'sha256' && /^[a-f0-9]{64}$/.test(component.version)
    ? `sha256:${component.version}` : component?.version;
  assert.ok(imageDigests.has(sbomDigest), 'SBOM was generated from a different image');
  const scannedConfig = JSON.parse(configBytes);
  return { target, scannedConfig };
}

export function verifyImageBinding(report, sbom, image) {
  const inspection = JSON.parse(docker('image', 'inspect', image))[0];
  const { target, scannedConfig } = assertScanImageIdentity(report, sbom, inspection.Id);
  assert.deepEqual(inspection.RootFS.Layers, scannedConfig.rootfs.diff_ids, 'Scanned image differs from runtime filesystem');
  assert.deepEqual(inspection.Config, scannedConfig.config, 'Scanned image differs from runtime configuration');
  return { target, inspection };
}

export function verifyNativeHardening(report, sbom, image, referenceImage, kind) {
  const names = kind === 'frontend' ? ['zlib'] : kind === 'worker' ? ['zlib', 'tiff', 'tesseract-ocr'] : [];
  assert.ok(names.length, 'Native verification only applies to worker/frontend');
  const { target, inspection } = verifyImageBinding(report, sbom, image);
  const temporary = mkdtempSync(path.join(os.tmpdir(), 'haven-native-proof-'));
  const containers = [];
  try {
    const runtime = docker('create', '--entrypoint', '/bin/sh', image);
    containers.push(runtime);
    const reference = docker('create', '--entrypoint', '/bin/sh', referenceImage);
    containers.push(reference);
    const copy = (container, source, label) => {
      const destination = path.join(temporary, label);
      docker('cp', '-L', `${container}:${source}`, destination);
      return readFileSync(destination);
    };
    const proof = JSON.parse(copy(runtime, '/usr/share/haven-hardening/native-proof.json', 'runtime.json'));
    const referenceProof = JSON.parse(copy(reference, '/native/usr/share/haven-hardening/native-proof.json', 'reference.json'));
    assertNativeManifest(proof, names);
    assertNativeManifest(referenceProof, names);
    assert.deepEqual(proof, referenceProof, 'Runtime does not match the freshly built reference');
    const testEvidence = [];
    const testLogs = [
      ['zlib-tests.log', /zlib shared test OK/],
      ...(kind === 'worker' ? [['tiff-tests.log', /100% tests passed, 0 tests failed out of 18/], ['tesseract-tests.log', /100% tests passed, 0 tests failed out of 4/]] : []),
    ];
    for (const [file, passed] of testLogs) {
      const runtimeLog = copy(runtime, `/usr/share/haven-hardening/${file}`, `runtime-${file}`);
      const referenceLog = copy(reference, `/native/usr/share/haven-hardening/${file}`, `reference-${file}`);
      assert.match(runtimeLog.toString(), passed, 'Native runtime test evidence incomplete');
      assert.match(referenceLog.toString(), passed, 'Reference source tests did not pass');
      testEvidence.push({ file, runtimeSha256: hash(runtimeLog), referenceSha256: hash(referenceLog) });
    }
    const binaries = [];
    for (const item of proof.packages) {
      for (const [index, binary] of item.binaries.entries()) {
        const actual = hash(copy(runtime, binary.path, `${item.name}-${index}-runtime`));
        const expected = hash(copy(reference, `/native${binary.path}`, `${item.name}-${index}-reference`));
        assert.equal(actual, binary.sha256, 'Runtime binary was modified');
        assert.equal(actual, expected, 'Runtime binary is not the reviewed native build');
        binaries.push({ ...binary, package: item.name });
      }
      const loaderPath = { zlib: '/lib/libz.so.1', tiff: '/usr/lib/libtiff.so.6', 'tesseract-ocr': '/usr/lib/libtesseract.so.5.5' }[item.name];
      // Docker cp -L can incorrectly resolve musl-image relative links on the
      // Windows engine. Resolve the loader path inside the immutable image.
      const loaderHash = docker('run', '--rm', '--network', 'none', '--read-only', '--cap-drop=ALL', '--entrypoint', 'sha256sum', inspection.Id, loaderPath).split(/\s+/)[0];
      assert.match(loaderHash, /^[a-f0-9]{64}$/);
      assert.ok(item.binaries.some(binary => binary.sha256 === loaderHash), 'Loader still resolves an unpatched library');
    }
    const fixedFindings = report.matches.filter(match => {
      const item = proof.packages.find(candidate => candidate.name === match.artifact?.name);
      return item?.fixes.includes(match.vulnerability?.id);
    }).map(match => {
      assert.ok(match.artifact.purl && sbom.components.some(component => component.purl === match.artifact.purl), 'Fixed package absent from SBOM');
      return { id: match.vulnerability.id, package: match.artifact.name, purl: match.artifact.purl, source: sources[match.artifact.name] };
    });
    const notAffectedFindings = [];
    if (kind === 'worker') {
      for (const match of report.matches.filter(item => item.artifact?.name === 'sqlite-libs' && item.vulnerability?.id === 'CVE-2026-119586')) {
        assert.ok(match.artifact.purl && sbom.components.some(component => component.purl === match.artifact.purl), 'Scoped package absent from SBOM');
        notAffectedFindings.push({ id: match.vulnerability.id, package: match.artifact.name, version: match.artifact.version,
          purl: match.artifact.purl, runtimeImageId: inspection.Id, evidence: verifySqliteCliScope(inspection.Id, match.artifact.version) });
      }
      for (const match of report.matches.filter(item => busyboxScopePackages.includes(item.artifact?.name) && item.vulnerability?.id === 'CVE-2026-140044')) {
        assert.ok(match.artifact.purl && sbom.components.some(component => component.purl === match.artifact.purl), 'Scoped package absent from SBOM');
        notAffectedFindings.push({ id: match.vulnerability.id, package: match.artifact.name, version: match.artifact.version,
          purl: match.artifact.purl, runtimeImageId: inspection.Id, evidence: verifyBusyboxOpenrcScope(inspection.Id, match.artifact.version) });
      }
    }
    return { imageId: target.imageID, runtimeImageId: inspection.Id, referenceImageId: JSON.parse(docker('image', 'inspect', referenceImage))[0].Id, testEvidence, binaries, fixedFindings, notAffectedFindings };
  } finally {
    for (const container of containers) docker('rm', container);
    assert.ok(path.resolve(temporary).startsWith(`${path.resolve(os.tmpdir())}${path.sep}haven-native-proof-`), 'Refusing cleanup outside the verifier temporary directory');
    rmSync(temporary, { recursive: true, force: true });
  }
}
