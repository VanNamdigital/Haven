import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { verifyNativeHardening, verifyImageBinding } from './verify-native-hardening.mjs';
import { assertSqliteCliScope } from './verify-sqlite-cli-scope.mjs';
import { assertBusyboxOpenrcScope, busyboxScopePackages } from './verify-busybox-openrc-scope.mjs';

export function validateImageScan(report, sbom, nativeVerification) {
  assert.ok(Array.isArray(report.matches) && report.descriptor?.name === 'grype', 'Incomplete Grype report');
  assert.ok(report.ignoredMatches === undefined || Array.isArray(report.ignoredMatches), 'Malformed suppressed findings');
  assert.ok(!report.ignoredMatches?.length, 'Suppressed findings are not accepted by this gate');
  assert.ok(report.descriptor.db?.status?.valid === true && !report.descriptor.db.error, 'Vulnerability database must load successfully');
  assert.ok(report.source?.target && report.distro?.name, 'Image source and OS identification must be present');
  assert.equal(sbom.bomFormat, 'CycloneDX');
  assert.ok(Array.isArray(sbom.components) && sbom.components.length > 0, 'Empty image SBOM');
  if (nativeVerification) {
    assert.ok(nativeVerification.imageId && nativeVerification.imageId === report.source?.target?.imageID, 'Backport evidence belongs to a different image');
    for (const item of nativeVerification.notAffectedFindings ?? []) {
      assert.match(item.runtimeImageId, /^sha256:[a-f0-9]{64}$/);
      assert.equal(item.runtimeImageId, nativeVerification.runtimeImageId, 'Scope evidence belongs to a different runtime');
      if (item.id === 'CVE-2026-119586') {
        assert.equal(item.package, 'sqlite-libs');
        assertSqliteCliScope(item.evidence, item.version);
      } else {
        assert.equal(item.id, 'CVE-2026-140044', 'Unreviewed applicability rule');
        assert.ok(busyboxScopePackages.includes(item.package));
        assertBusyboxOpenrcScope(item.evidence, item.version);
      }
    }
  }
  for (const match of report.matches) {
    assert.ok(match.vulnerability?.id && match.artifact?.name, 'Malformed image finding');
    assert.ok(['negligible', 'low', 'medium', 'high', 'critical'].includes(String(match.vulnerability.severity).toLowerCase()), 'Unknown image finding severity');
    const fixed = nativeVerification?.fixedFindings.some(item => item.id === match.vulnerability.id && item.package === match.artifact.name && item.purl === match.artifact.purl);
    const notAffected = nativeVerification?.notAffectedFindings?.some(item => item.id === match.vulnerability.id && item.package === match.artifact.name && item.version === match.artifact.version && item.purl === match.artifact.purl);
    assert.ok(fixed || notAffected || !['high', 'critical'].includes(String(match.vulnerability.severity).toLowerCase()), `Unresolved ${match.vulnerability.severity}: ${match.vulnerability.id}`);
  }
  return { matches: report.matches.length, components: sbom.components.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [reportPath, sbomPath, image, referenceImage, kind, evidencePath] = process.argv.slice(2);
  assert.ok(reportPath && sbomPath, 'Scan report and SBOM are required');
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  const sbom = JSON.parse(readFileSync(sbomPath, 'utf8'));
  assert.ok(!report.ignoredMatches?.length, 'Suppressed findings are not accepted by this gate');
  let nativeVerification;
  if (image && kind === 'api') {
    const { target, inspection } = verifyImageBinding(report, sbom, image);
    nativeVerification = { imageId: target.imageID, runtimeImageId: inspection.Id, fixedFindings: [] };
  } else if (image) nativeVerification = verifyNativeHardening(report, sbom, image, referenceImage, kind);
  const result = validateImageScan(report, sbom, nativeVerification);
  if (nativeVerification) {
    assert.ok(evidencePath, 'Verified backport evidence must be retained');
    writeFileSync(evidencePath, JSON.stringify({ ...result, ...nativeVerification, checkedAt: new Date().toISOString(), unresolvedHighCritical: 0 }, null, 2));
  }
  console.log(`Validated image scan and SBOM (${result.matches} raw matches, ${nativeVerification?.fixedFindings.length ?? 0} verified fixed backports, ${nativeVerification?.notAffectedFindings?.length ?? 0} verified absent-component findings, ${result.components} components).`);
}
