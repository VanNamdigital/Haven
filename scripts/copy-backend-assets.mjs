import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../backend');
function copyAssets(source, destination) {
  if (!existsSync(source)) return;
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const input = path.join(source, entry.name);
    const output = path.join(destination, entry.name);
    if (entry.isDirectory()) copyAssets(input, output);
    else if (/\.(otf|ttf|txt|json)$/.test(entry.name)) {
      mkdirSync(destination, { recursive: true });
      cpSync(input, output);
    }
  }
}
copyAssets(path.join(root, 'src/generated/plugins'), path.join(root, 'dist/generated/plugins'));
cpSync(path.join(root, 'src/generated/plugin-packages.registry.json'), path.join(root, 'dist/generated/plugin-packages.registry.json'));
mkdirSync(path.join(root, 'dist/runtime'), { recursive: true });
cpSync(path.join(root, '../scripts/haven-plugin.mjs'), path.join(root, 'dist/runtime/haven-plugin.mjs'));
mkdirSync(path.join(root, 'dist/modules/files/comparison'), { recursive: true });
cpSync(path.join(root, 'src/modules/files/comparison/comparison-worker.mjs'), path.join(root, 'dist/modules/files/comparison/comparison-worker.mjs'));
