import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const severities = ['info', 'low', 'moderate', 'high', 'critical'];
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Historical TypeORM/uuid exceptions do not cover new advisories.
export function evaluateAuditResult(result) {
  if (result.error || result.signal || ![0, 1].includes(result.status)) throw new Error('npm audit did not complete successfully.');
  let report;
  try { report = JSON.parse(result.stdout); } catch { throw new Error('npm audit returned invalid JSON.'); }
  if (!object(report) || report.error || report.auditReportVersion !== 2 || !object(report.vulnerabilities) || !object(report.metadata?.vulnerabilities)) {
    throw new Error('npm audit returned an error or incomplete report.');
  }
  const counts = Object.fromEntries(severities.map((severity) => [severity, 0]));
  const findings = [];
  for (const [name, finding] of Object.entries(report.vulnerabilities)) {
    if (!object(finding) || !severities.includes(finding.severity) || !Array.isArray(finding.via) || finding.via.length === 0 || !Array.isArray(finding.nodes)) {
      throw new Error(`Malformed vulnerability record: ${name}`);
    }
    const via = finding.via.map((item) => {
      if (typeof item === 'string' && item.length) return item;
      if (!object(item) || typeof item.url !== 'string' || !/^https:\/\/github\.com\/advisories\/GHSA-[a-z0-9-]+$/.test(item.url)) throw new Error(`Missing advisory identity: ${name}`);
      return item.url.split('/').at(-1);
    });
    counts[finding.severity]++;
    findings.push({ name, severity: finding.severity, via });
  }
  const metadata = report.metadata.vulnerabilities;
  for (const severity of severities) {
    if (!Number.isInteger(metadata[severity]) || metadata[severity] !== counts[severity]) throw new Error(`Audit summary disagrees with findings: ${severity}`);
  }
  if (metadata.total !== findings.length || (result.status === 1 && findings.length === 0)) throw new Error('npm audit exit status or total disagrees with its findings.');
  return { passed: findings.length === 0, counts: metadata, findings };
}

function main() {
  // The registry does not independently certify local forks.
  const vendor = spawnSync(process.execPath, ['scripts/test-braces-safety.mjs'], { cwd: process.cwd(), encoding: 'utf8', timeout: 15000 });
  if (vendor.status !== 0 || vendor.error || vendor.signal) throw new Error('Local braces security regression failed.');
  const result = spawnSync('npm', ['audit', '--audit-level=low', '--json'], {
    cwd: process.cwd(), encoding: 'utf8', shell: process.platform === 'win32', timeout: 120000, maxBuffer: 8 * 1024 * 1024,
  });
  const evaluated = evaluateAuditResult(result);
  if (!evaluated.passed) {
    for (const finding of evaluated.findings) console.error(`${finding.severity}: ${finding.name} (${finding.via.join(', ')})`);
    process.exitCode = 1;
    return;
  }
  console.log('Security gate passed: complete npm audit, no registry findings, local fork regression passed.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
