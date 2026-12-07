import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import path from 'node:path';

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const inventory = [];
for (const [location, entry] of Object.entries(lock.packages)) {
  if (!location.startsWith('node_modules/') || entry.link) continue;
  const manifestPath = path.join(location, 'package.json');
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null;
  const name = manifest?.name ?? location.slice(location.lastIndexOf('node_modules/') + 13);
  const version = entry.version;
  const directory = `${name.replace(/[^a-zA-Z0-9._-]/g, '_')}@${version}`;
  const texts = [];
  if (manifest) {
    for (const file of readdirSync(location, { withFileTypes: true })) {
      if (!file.isFile() || !/^(licen[cs]e|copying|notice)([._-].*)?$/i.test(file.name)) continue;
      const target = path.join('licenses', 'npm', directory, file.name);
      mkdirSync(path.dirname(target), { recursive: true });
      copyFileSync(path.join(location, file.name), target);
      texts.push(target.replaceAll('\\', '/'));
    }
  }
  const declaredLicense = manifest?.license ?? manifest?.licenses?.map((item) => item.type).join(' OR ') ?? entry.license ?? 'UNKNOWN';
  inventory.push({ name, version, declaredLicense, dev: !!entry.dev, optional: !!entry.optional,
    installedOnAuditPlatform: !!manifest, licenseTexts: texts,
    ...(name === '@xeokit/xeokit-convert' ? { review: 'Actual installed LICENSE is AGPL-3.0; npm metadata says MIT. Follow the actual license.' } : {}),
  });
}
inventory.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
mkdirSync('licenses', { recursive: true });
writeFileSync('licenses/npm-inventory.json', JSON.stringify({
  scope: 'Exact lockfile package inventory; texts copied from installed packages. Optional packages for other platforms may not be installed. This inventory does not override upstream license texts.',
  packages: inventory,
}, null, 2) + '\n');
console.log(`Inventoried ${inventory.length} package entries; preserved ${inventory.reduce((sum, row) => sum + row.licenseTexts.length, 0)} license/notice texts.`);
