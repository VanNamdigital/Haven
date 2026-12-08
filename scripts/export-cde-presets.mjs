import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { ISO_19650_MULTI_PARTY_PRESET, VN_CONSTRUCTION_MULTI_PARTY_PRESET } = require(resolve(root, 'backend/dist/modules/platform/presets/seed/multi-party-cde.seed.js'));
const { validatePresetSchema } = require(resolve(root, 'backend/dist/modules/platform/presets/preset-types.js'));
const presets = [ISO_19650_MULTI_PARTY_PRESET, VN_CONSTRUCTION_MULTI_PARTY_PRESET];
for (const [index, source] of presets.entries()) {
  const { isSystem, ...preset } = source;
  void isSystem;
  const validation = validatePresetSchema(preset.schema);
  if (!validation.ok) throw new Error(JSON.stringify(validation.errors));
  const target = resolve(root, `docs/presets/${index === 0 ? 'iso-19650-cde' : 'vn-construction-cde'}-v${preset.semver}.json`);
  await mkdir(dirname(target), { recursive: true });
  // Stable output makes regenerated source snapshots and release hashes reviewable.
  await writeFile(target, `${JSON.stringify({ format: 'trieut-preset-pack', formatVersion: 1, exportedAt: '2026-12-08T00:00:00.000Z', preset }, null, 2)}\n`);
  console.log(`Exported ${preset.key}@${preset.semver}`);
}
