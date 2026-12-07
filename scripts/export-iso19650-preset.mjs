import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { ISO_19650_CDE_PRESET } = require(resolve(root, 'backend/dist/modules/platform/presets/seed/iso-19650-cde.seed.js'));
const { isSystem, ...preset } = ISO_19650_CDE_PRESET;
void isSystem;
const target = resolve(root, `docs/presets/iso-19650-cde-v${preset.semver}.json`);
const pack = { format: 'trieut-preset-pack', formatVersion: 1, exportedAt: new Date().toISOString(), preset };
await mkdir(dirname(target), { recursive: true });
await writeFile(target, `${JSON.stringify(pack, null, 2)}\n`, 'utf8');
console.log(`Exported ${preset.key}@${preset.semver} to ${target}`);
