import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temporary = mkdtempSync(path.join(os.tmpdir(), 'haven-plugin-test-'));
const sandbox = path.join(temporary, 'haven');
const source = path.join(temporary, 'source');
const packagePath = path.join(temporary, 'plugin.tgz');
const script = path.join(root, 'scripts/haven-plugin.mjs');
const coreMarker = 'core file must remain unchanged';

function run(command, args, expectedCode = 0) {
  try {
    const stdout = execFileSync(process.execPath, [script, command, ...args], {
      cwd: root,
      env: { ...process.env, HAVEN_PLUGIN_ROOT: sandbox },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    assert.equal(expectedCode, 0, stdout);
    return stdout;
  } catch (error) {
    assert.equal(error.status, expectedCode, error.stderr?.toString() ?? error.message);
    return error.stderr?.toString() ?? '';
  }
}

try {
  for (const relative of [
    'backend/src/generated',
    'frontend/src/generated',
    'backend/src/modules/platform',
  ]) mkdirSync(path.join(sandbox, relative), { recursive: true });
  writeFileSync(path.join(sandbox, 'backend/src/modules/platform/platform.module.ts'), coreMarker);
  mkdirSync(path.join(source, 'backend'), { recursive: true });
  mkdirSync(path.join(source, 'frontend'), { recursive: true });
  mkdirSync(path.join(source, 'migrations'), { recursive: true });
  writeFileSync(path.join(sandbox, 'package.json'), '{"type":"module"}');
  writeFileSync(path.join(source, 'backend/index.js'), 'export default class ExamplePluginModule {}\n');
  writeFileSync(path.join(source, 'frontend/index.js'), 'export default function ExamplePluginPanel() { return "panel"; }\nexport function ExampleAction() { return "action"; }\n');
  const migrationSource = 'export default [class ExampleMigration { async up() {} async down() { throw new Error("Removal must never execute down"); } }];\n';
  writeFileSync(path.join(source, 'migrations/index.js'), migrationSource);
  const sourceManifest = {
    formatVersion: 1,
    id: 'haven-example',
    version: '1.2.3',
    name: 'Example Plugin',
    author: 'HAVEN Tests',
    license: 'MIT',
    havenPluginApi: '1.0.0',
    compatibility: { haven: '^1.0.0' },
    entrypoints: { backend: 'index.js', frontend: 'index.js', migrations: 'index.js' },
    permissions: ['view'],
    modules: [
      { id: 'example-panel', name: 'Example Panel', slot: 'workspace_settings_tab', configSchema: { type: 'object', properties: { heading: { type: 'string', title: 'Heading' } }, required: ['heading'], additionalProperties: false } },
      { id: 'example-action', name: 'Example Action', slot: 'file_action_bar', componentExport: 'ExampleAction' },
    ],
    files: {},
    sourceFiles: [
      { path: 'backend/index.js', targets: ['backend'] },
      { path: 'frontend/index.js', targets: ['frontend'] },
      { path: 'migrations/index.js', targets: ['migrations'] },
    ],
  };
  writeFileSync(path.join(source, 'haven-plugin.json'), JSON.stringify(sourceManifest, null, 2));
  run('pack', [source, packagePath]);
  run('validate', [packagePath]);
  const tamperedPath = path.join(temporary, 'tampered.tgz');
  copyFileSync(packagePath, tamperedPath);
  const tampered = readFileSync(tamperedPath);
  tampered[tampered.length - 12] ^= 1;
  writeFileSync(tamperedPath, tampered);
  assert.match(run('validate', [tamperedPath], 1), /gzip|USTAR|checksum|integrity/i);
  run('dry-run', [packagePath]);
  assert.equal(readFileSync(path.join(sandbox, 'backend/src/modules/platform/platform.module.ts'), 'utf8'), coreMarker);
  run('install', [packagePath]);
  run('verify', []);
  const installedEntrypoint = path.join(sandbox, 'frontend/src/generated/plugins/haven-example/frontend/index.js');
  const entrypointContents = readFileSync(installedEntrypoint);
  rmSync(installedEntrypoint);
  assert.match(run('verify', [], 1), /entrypoint is missing/);
  writeFileSync(installedEntrypoint, entrypointContents);
  const registryPath = path.join(sandbox, 'backend/src/generated/plugin-packages.registry.json');
  const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
  assert.equal(registry.plugins[0].id, 'haven-example');
  const backendRegistry = readFileSync(path.join(sandbox, 'backend/src/generated/plugins.registry.ts'), 'utf8');
  const frontendRegistry = readFileSync(path.join(sandbox, 'frontend/src/generated/plugins.registry.ts'), 'utf8');
  const catalogRegistry = readFileSync(path.join(sandbox, 'backend/src/generated/plugin-catalog.registry.ts'), 'utf8');
  assert.match(backendRegistry, /import BackendPlugin0/);
  assert.match(frontendRegistry, /default as FrontendPlugin0Module0/);
  assert.match(frontendRegistry, /example-panel/);
  assert.match(frontendRegistry, /example-action/);
  assert.match(catalogRegistry, /workspace_settings_tab/);
  assert.match(catalogRegistry, /heading/);
  // Execute the generated frontend contract, rather than only matching strings.
  const compiledPath = path.join(sandbox, 'frontend/src/generated/plugins.registry.mjs');
  writeFileSync(compiledPath, ts.transpileModule(frontendRegistry, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText);
  const frontend = await import(pathToFileURL(compiledPath).href);
  assert.equal(frontend.getPluginModule('example-panel').component(), 'panel');
  assert.equal(frontend.getPluginModule('example-action').component(), 'action');
  assert.notEqual(frontend.getPluginModule('example-panel').component, frontend.getPluginModule('example-action').component);
  const compiledCatalog = path.join(sandbox, 'backend/src/generated/plugin-catalog.registry.mjs');
  writeFileSync(compiledCatalog, ts.transpileModule(catalogRegistry, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText);
  const backend = await import(pathToFileURL(compiledCatalog).href);
  assert.deepEqual(backend.pluginCatalog.map(({ id, pluginId, version }) => ({ id, pluginId, version })), frontend.pluginModules.map(({ id, pluginId, version }) => ({ id, pluginId, version })));
  // A second package cannot shadow installed or built-in module IDs.
  const writeManifest = (patch) => writeFileSync(path.join(source, 'haven-plugin.json'), JSON.stringify({ ...sourceManifest, ...patch }, null, 2));
  const otherPackage = path.join(temporary, 'other.tgz');
  writeManifest({ id: 'other-example' });
  run('pack', [source, otherPackage]);
  assert.match(run('install', [otherPackage], 1), /module id already installed/);
  writeManifest({ modules: [{ id: 'documents', name: 'Shadow' }] });
  assert.match(run('pack', [source, otherPackage], 1), /built-in module/);
  writeManifest({ modules: null });
  assert.match(run('pack', [source, otherPackage], 1), /modules must be an array/);
  assert.equal(readFileSync(path.join(sandbox, 'backend/src/modules/platform/platform.module.ts'), 'utf8'), coreMarker);
  run('remove', ['haven-example']);
  run('verify', []);
  assert.equal(readFileSync(path.join(sandbox, 'backend/src/modules/platform/platform.module.ts'), 'utf8'), coreMarker);
  assert.equal(readFileSync(path.join(sandbox, 'backend/src/generated/plugin-archive/haven-example/backend/backend/index.js'), 'utf8'), 'export default class ExamplePluginModule {}\n');
  assert.equal(JSON.parse(readFileSync(path.join(sandbox, 'backend/src/generated/plugin-archive/haven-example/plugin.json'), 'utf8')).dataRetained, true);
  assert.equal(readFileSync(path.join(sandbox, 'backend/src/generated/plugin-archive/haven-example/backend/migrations/index.js'), 'utf8'), migrationSource);
  assert.doesNotMatch(readFileSync(path.join(sandbox, 'backend/src/generated/plugin-catalog.registry.ts'), 'utf8'), /example-panel/);
  assert.doesNotMatch(readFileSync(path.join(sandbox, 'backend/src/generated/plugin-migrations.registry.ts'), 'utf8'), /Example/);
  // Backend-only packages do not invent UI modules in the catalog.
  writeManifest({ id: 'backend-only', entrypoints: { backend: 'index.js' }, modules: [], sourceFiles: [{ path: 'backend/index.js', targets: ['backend'] }] });
  run('pack', [source, otherPackage]);
  run('install', [otherPackage]);
  run('verify', []);
  assert.doesNotMatch(readFileSync(path.join(sandbox, 'backend/src/generated/plugin-catalog.registry.ts'), 'utf8'), /backend-only/);
  console.log('Haven plugin CLI tests passed.');
  } finally {
  if (process.env.KEEP_HAVEN_PLUGIN_TEST !== '1') rmSync(temporary, { recursive: true, force: true });
}
