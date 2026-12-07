import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const ROOT = path.resolve(process.env.HAVEN_PLUGIN_ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const API_VERSION = '1.0.0';
const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 128 * 1024 * 1024;
const MAX_FILE_BYTES = 16 * 1024 * 1024;
const MAX_FILES = 1000;
const MANIFEST = 'haven-plugin.json';
const SECTIONS = ['backend', 'frontend', 'entities', 'migrations'];
const BUILT_IN_MODULES = new Set(['documents', 'drawings', 'models', 'transmittals', 'rfis', 'logs']);
const SECTION_PATHS = {
  backend: { root: 'backend/src/generated/plugins', directory: 'backend' },
  frontend: { root: 'frontend/src/generated/plugins', directory: 'frontend' },
  entities: { root: 'backend/src/generated/plugins', directory: 'entities' },
  migrations: { root: 'backend/src/generated/plugins', directory: 'migrations' },
};
const REGISTRY_FILES = [
  'backend/src/generated/plugins.registry.ts',
  'frontend/src/generated/plugins.registry.ts',
  'backend/src/generated/plugin-entities.registry.ts',
  'backend/src/generated/plugin-migrations.registry.ts',
  'backend/src/generated/plugin-catalog.registry.ts',
  'backend/src/generated/plugin-packages.registry.json',
];

function fail(message) {
  throw new Error(message);
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function safePath(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 240 && value.trim() === value &&
    !value.startsWith('/') && !value.includes('\\') && !value.includes(':') &&
    value.split('/').every((part) => part && part !== '.' && part !== '..' && /^[A-Za-z0-9._-]+$/.test(part));
}

function parseTar(gzip) {
  if (gzip.length > MAX_ARCHIVE_BYTES) fail('Plugin archive exceeds compressed size limit.');
  let tar;
  try {
    tar = gunzipSync(gzip, { maxOutputLength: MAX_UNPACKED_BYTES });
  } catch {
    fail('Plugin archive is not valid bounded gzip.');
  }
  const files = new Map();
  let offset = 0;
  let bytes = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const nameWithPrefix = prefix ? `${prefix}/${name}` : name;
    const checksum = Number.parseInt(header.subarray(148, 156).toString('ascii').replace(/\0.*$/, '').trim(), 8);
    const actualChecksum = header.reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0);
    const size = Number.parseInt(header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim() || '0', 8);
    const type = String.fromCharCode(header[156] || 48);
    if (header.subarray(257, 262).toString('ascii') !== 'ustar' || checksum !== actualChecksum) fail('Plugin archive has an invalid USTAR header.');
    if (!safePath(nameWithPrefix) || (type !== '0' && type !== '\0')) fail(`Unsafe or unsupported archive entry: ${nameWithPrefix}`);
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_BYTES) fail(`Invalid archive entry size: ${nameWithPrefix}`);
    if (files.has(nameWithPrefix)) fail(`Duplicate archive entry: ${nameWithPrefix}`);
    if (files.size >= MAX_FILES) fail('Plugin archive contains too many files.');
    const begin = offset + 512;
    const end = begin + size;
    if (end > tar.length) fail(`Truncated archive entry: ${nameWithPrefix}`);
    files.set(nameWithPrefix, Buffer.from(tar.subarray(begin, end)));
    bytes += size;
    if (bytes > MAX_UNPACKED_BYTES) fail('Plugin archive exceeds unpacked size limit.');
    offset = begin + Math.ceil(size / 512) * 512;
  }
  return files;
}

function validateConfigSchema(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema) || schema.type !== 'object') return false;
  if (Object.keys(schema).some((key) => !['type', 'properties', 'required', 'additionalProperties'].includes(key))) return false;
  if (schema.additionalProperties !== undefined && schema.additionalProperties !== false) return false;
  if (schema.properties !== undefined) {
    if (!schema.properties || typeof schema.properties !== 'object' || Array.isArray(schema.properties)) return false;
    for (const [key, property] of Object.entries(schema.properties)) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key) || !property || typeof property !== 'object' || Array.isArray(property)) return false;
      if (!['string', 'number', 'integer', 'boolean'].includes(property.type)) return false;
      if (Object.keys(property).some((item) => !['type', 'title', 'enum'].includes(item))) return false;
      if (property.title !== undefined && typeof property.title !== 'string') return false;
      if (property.enum !== undefined && (!Array.isArray(property.enum) || property.enum.some((item) => !['string', 'number', 'boolean'].includes(typeof item)))) return false;
    }
  }
  if (schema.required !== undefined && (!Array.isArray(schema.required) || schema.required.some((key) => typeof key !== 'string' || !Object.hasOwn(schema.properties ?? {}, key)))) return false;
  return true;
}

function validatePackage(files) {
  const content = files.get(MANIFEST);
  if (!content) fail(`Archive is missing ${MANIFEST}.`);
  let manifest;
  try {
    manifest = JSON.parse(content.toString('utf8'));
  } catch {
    fail('Plugin manifest is not valid JSON.');
  }
  const required = ['formatVersion', 'id', 'version', 'name', 'author', 'license', 'havenPluginApi', 'compatibility', 'entrypoints', 'permissions', 'modules', 'files'];
  const allowed = new Set([...required, 'description']);
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) fail('Plugin manifest must be an object.');
  if (Object.keys(manifest).some((key) => !allowed.has(key))) fail('Plugin manifest has unsupported properties.');
  for (const key of required) if (!(key in manifest)) fail(`Plugin manifest is missing ${key}.`);
  if (manifest.formatVersion !== 1) fail('Unsupported plugin formatVersion.');
  if (typeof manifest.id !== 'string' || !/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(manifest.id)) fail('Plugin id is invalid.');
  if (typeof manifest.version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(manifest.version)) fail('Plugin version must use SemVer.');
  for (const key of ['name', 'author', 'license']) if (typeof manifest[key] !== 'string' || !manifest[key].trim()) fail(`Plugin ${key} must be a non-empty string.`);
  if (manifest.havenPluginApi !== API_VERSION) fail(`Unsupported Haven Plugin API ${manifest.havenPluginApi}; supported version is ${API_VERSION}.`);
  if (!manifest.compatibility || manifest.compatibility.haven !== '^1.0.0') fail('Plugin compatibility.haven must be ^1.0.0.');
  if (!manifest.entrypoints || typeof manifest.entrypoints !== 'object' || Array.isArray(manifest.entrypoints)) fail('Plugin entrypoints must be an object.');
  const entrypointFields = Object.keys(manifest.entrypoints);
  if (entrypointFields.length === 0 || entrypointFields.some((field) => !SECTIONS.includes(field))) fail('Plugin entrypoints contain an unsupported section.');
  if (!Array.isArray(manifest.modules)) fail('Plugin modules must be an array.');
  if (manifest.modules.length > 0 && !manifest.entrypoints.frontend) fail('UI modules require a bundled frontend entrypoint.');
  for (const [section, entrypoint] of Object.entries(manifest.entrypoints)) {
    if (!safePath(entrypoint) || !files.has(`${section}/${entrypoint}`)) fail(`Missing or unsafe ${section} entrypoint.`);
  }
  if (!Array.isArray(manifest.permissions) || manifest.permissions.some((permission) => typeof permission !== 'string' || !/^[a-z][a-z0-9_]*$/.test(permission))) fail('Plugin permissions are invalid.');
  if (!Array.isArray(manifest.modules)) fail('Plugin modules must be an array.');
  const moduleIds = new Set();
  for (const module of manifest.modules) {
    if (!module || typeof module.id !== 'string' || !/^[a-z][a-z0-9.-]*$/.test(module.id) || typeof module.name !== 'string' || !module.name.trim()) fail('Plugin module declaration is invalid.');
    if (moduleIds.has(module.id)) fail(`Duplicate plugin module id ${module.id}.`);
    if (BUILT_IN_MODULES.has(module.id)) fail(`Plugin module id conflicts with built-in module ${module.id}.`);
    if (Object.keys(module).some((key) => !['id', 'name', 'slot', 'configSchema', 'componentExport'].includes(key))) fail(`Unsupported module property for ${module.id}.`);
    if (module.slot !== undefined && (typeof module.slot !== 'string' || !/^[a-z][a-z0-9_]*$/.test(module.slot))) fail(`Invalid slot for module ${module.id}.`);
    if (module.componentExport !== undefined && (typeof module.componentExport !== 'string' || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(module.componentExport))) fail(`Invalid component export for module ${module.id}.`);
    moduleIds.add(module.id);
    if (module.configSchema && !validateConfigSchema(module.configSchema)) fail(`Invalid config schema for module ${module.id}.`);
  }
  if (!manifest.files || typeof manifest.files !== 'object' || Array.isArray(manifest.files) || Object.keys(manifest.files).length === 0) fail('Plugin file hashes are required.');
  for (const [file, expected] of Object.entries(manifest.files)) {
    if (!safePath(file) || file === MANIFEST) fail(`Unsafe manifest file path ${file}.`);
    if (!Object.hasOwn(manifest.entrypoints, file.split('/')[0])) fail(`Package file has no declared section: ${file}.`);
    const data = files.get(file);
    if (!data || typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected) || sha256(data) !== expected) fail(`Plugin integrity check failed for ${file}.`);
  }
  for (const file of files.keys()) if (file !== MANIFEST && !(file in manifest.files)) fail(`Undeclared package file ${file}.`);
  return manifest;
}

function octal(value, length) {
  return `${value.toString(8).padStart(length - 1, '0')}\0`;
}

function tarEntry(name, data) {
  const header = Buffer.alloc(512);
  header.write(name, 0, 100, 'utf8');
  header.write('0000644\0', 100, 8, 'ascii');
  header.write('0000000\0', 108, 8, 'ascii');
  header.write('0000000\0', 116, 8, 'ascii');
  header.write(octal(data.length, 12), 124, 12, 'ascii');
  header.write(octal(0, 12), 136, 12, 'ascii');
  header.fill(32, 148, 156);
  header[156] = 48;
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  header.write('haven', 265, 32, 'ascii');
  header.write('haven', 297, 32, 'ascii');
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  const padded = Buffer.alloc(Math.ceil(data.length / 512) * 512);
  data.copy(padded);
  return Buffer.concat([header, padded]);
}

function writePackage(directory, output) {
  const sourceRoot = path.resolve(directory);
  const sourceManifestPath = path.join(sourceRoot, MANIFEST);
  if (!existsSync(sourceManifestPath)) fail(`Plugin source is missing ${MANIFEST}.`);
  const sourceManifest = JSON.parse(readFileSync(sourceManifestPath, 'utf8'));
  if (!Array.isArray(sourceManifest.sourceFiles) || sourceManifest.sourceFiles.length === 0) fail('Source manifest must include sourceFiles.');
  const packageFiles = new Map();
  for (const file of sourceManifest.sourceFiles) {
    if (!file || !safePath(file.path) || !Array.isArray(file.targets) || file.targets.length === 0 || file.targets.some((target) => !SECTIONS.includes(target))) fail('Invalid sourceFiles entry.');
    const source = path.resolve(sourceRoot, file.path);
    if (!source.startsWith(`${sourceRoot}${path.sep}`) || !existsSync(source) || !statSync(source).isFile()) fail(`Missing or unsafe source file ${file.path}.`);
    const data = readFileSync(source);
    for (const target of file.targets) {
      const archivePath = `${target}/${file.path}`;
      if (packageFiles.has(archivePath)) fail(`Duplicate packaged path ${archivePath}.`);
      packageFiles.set(archivePath, data);
    }
  }
  const hashes = Object.fromEntries([...packageFiles].sort(([a], [b]) => a.localeCompare(b)).map(([file, data]) => [file, sha256(data)]));
  const manifest = { ...sourceManifest, files: hashes };
  delete manifest.sourceFiles;
  packageFiles.set(MANIFEST, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
  validatePackage(packageFiles);
  const tar = Buffer.concat([
    ...[...packageFiles].sort(([a], [b]) => a.localeCompare(b)).map(([name, data]) => tarEntry(name, data)),
    Buffer.alloc(1024),
  ]);
  const target = path.resolve(output ?? path.join(ROOT, `${manifest.id}-${manifest.version}.tgz`));
  writeFileSync(target, gzipSync(tar, { level: 9, mtime: 0 }));
  console.log(`Created ${target}`);
}

function registry() {
  const file = path.join(ROOT, 'backend/src/generated/plugin-packages.registry.json');
  if (!existsSync(file)) return { formatVersion: 1, plugins: [] };
  const value = JSON.parse(readFileSync(file, 'utf8'));
  if (value.formatVersion !== 1 || !Array.isArray(value.plugins)) fail('Installed plugin registry is invalid.');
  return value;
}

function renderBackend(plugins) {
  const entries = plugins.filter((plugin) => plugin.backend);
  const imports = entries.map((plugin, index) => `import BackendPlugin${index} from './plugins/${plugin.id}/backend/${plugin.backend.replace(/\.tsx?$/, '')}';`);
  return [
    "import type { DynamicModule, Type } from '@nestjs/common';",
    ...imports,
    '',
    'export type HavenBackendPluginModule = Type<unknown> | DynamicModule;',
    '',
    'export const pluginModules: readonly HavenBackendPluginModule[] = [',
    ...entries.map((_, index) => `  BackendPlugin${index},`),
    '];',
    '',
  ].join('\n');
}

function renderBackendCatalog(plugins) {
  const modules = plugins.filter((plugin) => plugin.frontend).flatMap((plugin) => plugin.modules
    .map(({ id, name, slot, configSchema }) => ({ id, name, ...(slot ? { slot } : {}), ...(configSchema ? { configSchema } : {}), pluginId: plugin.id, pluginName: plugin.name, version: plugin.version })));
  return [
    'export type PluginConfigSchema = { type: "object"; properties?: Record<string, { type: "string" | "number" | "integer" | "boolean"; title?: string; enum?: Array<string | number | boolean> }>; required?: string[]; additionalProperties?: false };',
    'export type PluginCatalogEntry = { id: string; name: string; pluginId: string; pluginName: string; version: string; slot?: string; configSchema?: PluginConfigSchema };',
    '',
    `export const pluginCatalog: readonly PluginCatalogEntry[] = ${JSON.stringify(modules, null, 2)};`,
    '',
    'export function findPluginCatalogEntry(id: string): PluginCatalogEntry | undefined {',
    '  return pluginCatalog.find((module) => module.id === id);',
    '}',
    '',
  ].join('\n');
}

function renderFrontend(plugins) {
  const entries = plugins.filter((plugin) => plugin.frontend);
  const imports = entries.flatMap((plugin, index) => plugin.modules.map((module, moduleIndex) =>
    `import { ${module.componentExport ?? 'default'} as FrontendPlugin${index}Module${moduleIndex} } from './plugins/${plugin.id}/frontend/${plugin.frontend.replace(/\.tsx?$/, '')}';`));
  const modules = entries.flatMap((plugin) => plugin.modules
    .map((module, moduleIndex) => {
      const frontendIndex = entries.findIndex((entry) => entry.id === plugin.id);
      return `  { id: ${JSON.stringify(module.id)}, name: ${JSON.stringify(module.name)}, pluginId: ${JSON.stringify(plugin.id)}, slot: ${JSON.stringify(module.slot ?? null)}, version: ${JSON.stringify(plugin.version)}, configSchema: ${JSON.stringify(module.configSchema ?? null)}, component: FrontendPlugin${frontendIndex}Module${moduleIndex} },`;
    }));
  return [
    "import type { ComponentType } from 'react';",
    ...imports,
    '',
    'export type HavenPluginConfigSchema = { type: "object"; properties?: Record<string, { type: "string" | "number" | "integer" | "boolean"; title?: string; enum?: Array<string | number | boolean> }>; required?: string[]; additionalProperties?: false };',
    'export type HavenPluginCatalogEntry = { id: string; name: string; pluginId: string; slot: string | null; version: string; configSchema: HavenPluginConfigSchema | null; component: ComponentType<{ workspaceId: string | null; config: Record<string, unknown> }> | null };',
    '',
    'export const pluginCatalog: readonly HavenPluginCatalogEntry[] = [',
    ...modules,
    '];',
    '',
    'export const pluginModules = pluginCatalog.filter((plugin): plugin is HavenPluginCatalogEntry & { component: NonNullable<HavenPluginCatalogEntry["component"]> } => plugin.component !== null);',
    '',
    'export function getPluginModule(id: string) {',
    '  return pluginModules.find((plugin) => plugin.id === id);',
    '}',
    '',
  ].join('\n');
}

function renderData(plugins, key) {
  const entries = plugins.filter((plugin) => plugin[key]);
  const imports = entries.map((plugin, index) => `import Plugin${index} from './plugins/${plugin.id}/${key}/${plugin[key].replace(/\.tsx?$/, '')}';`);
  const isEntities = key === 'entities';
  return [
    isEntities ? "import type { EntityTarget } from 'typeorm';" : "import type { MigrationInterface } from 'typeorm';",
    ...imports,
    '',
    isEntities ? 'export const pluginEntities: readonly EntityTarget<unknown>[] = [' : 'export const pluginMigrations: readonly (new () => MigrationInterface)[] = [',
    ...entries.map((_, index) => `  ...Plugin${index},`),
    '];',
    '',
  ].join('\n');
}

function outputs(plugins) {
  return {
    [REGISTRY_FILES[0]]: renderBackend(plugins),
    [REGISTRY_FILES[1]]: renderFrontend(plugins),
    [REGISTRY_FILES[2]]: renderData(plugins, 'entities'),
    [REGISTRY_FILES[3]]: renderData(plugins, 'migrations'),
    [REGISTRY_FILES[4]]: renderBackendCatalog(plugins),
    [REGISTRY_FILES[5]]: `${JSON.stringify({ formatVersion: 1, plugins }, null, 2)}\n`,
  };
}

function safeGenerated(relative) {
  const allowed = ['backend/src/generated', 'frontend/src/generated'].map((item) => path.resolve(ROOT, item));
  const absolute = path.resolve(ROOT, relative);
  if (!allowed.some((base) => absolute === base || absolute.startsWith(`${base}${path.sep}`))) fail('Installer may only write under src/generated.');
  for (let current = absolute; current !== ROOT; current = path.dirname(current)) {
    if (existsSync(current) && lstatSync(current).isSymbolicLink()) fail(`Generated path contains symlink ${path.relative(ROOT, current)}.`);
  }
  return absolute;
}

function writeOutputs(plugins) {
  const previous = new Map();
  try {
    for (const [relative, content] of Object.entries(outputs(plugins))) {
      const target = safeGenerated(relative);
      previous.set(target, existsSync(target) ? readFileSync(target) : null);
      mkdirSync(path.dirname(target), { recursive: true });
      const temporary = `${target}.tmp-${process.pid}`;
      writeFileSync(temporary, content);
      renameSync(temporary, target);
    }
  } catch (error) {
    for (const [target, content] of previous) {
      if (content === null) rmSync(target, { force: true });
      else writeFileSync(target, content);
    }
    throw error;
  }
}

function install(archivePath, dryRun, upgrade = false) {
  const files = parseTar(readFileSync(path.resolve(archivePath)));
  const manifest = validatePackage(files);
  const installed = registry().plugins;
  const previous = installed.find(plugin => plugin.id === manifest.id);
  if (previous && !upgrade) fail(`Plugin ${manifest.id} is already installed.`);
  if (upgrade && !previous) fail(`Plugin ${manifest.id} is not installed.`);
  const retained = installed.filter(plugin => plugin.id !== manifest.id);
  const installedModuleIds = new Set(retained.flatMap((plugin) => plugin.modules.map((module) => module.id)));
  for (const module of manifest.modules) if (installedModuleIds.has(module.id)) fail(`Plugin module id already installed: ${module.id}.`);
  const sections = Object.keys(manifest.entrypoints);
  const sectionRoots = [...new Set(sections.map((section) => SECTION_PATHS[section].root))];
  const roots = sectionRoots.map((relative) => {
    const base = safeGenerated(relative);
    const pluginRoot = safeGenerated(path.join(relative, manifest.id));
    if (existsSync(pluginRoot) && !upgrade) fail(`Generated plugin directory already exists: ${path.relative(ROOT, pluginRoot)}.`);
    return { relative, base, pluginRoot };
  });
  const next = [...retained, {
    id: manifest.id,
    version: manifest.version,
    name: manifest.name,
    backend: manifest.entrypoints.backend ?? null,
    frontend: manifest.entrypoints.frontend ?? null,
    entities: manifest.entrypoints.entities ?? null,
    migrations: manifest.entrypoints.migrations ?? null,
    permissions: manifest.permissions,
    modules: manifest.modules,
  }].sort((a, b) => a.id.localeCompare(b.id));
  if (dryRun) {
    console.log(`Validated ${manifest.id}@${manifest.version}; no files changed.`);
    return;
  }
  const created = [];
  const backups = [];
  try {
    if (previous) {
      const oldRoots = [...new Set(Object.keys(previous).filter(key => SECTIONS.includes(key) && previous[key]).map(section => SECTION_PATHS[section].root))];
      for (const relative of oldRoots) {
        const source = safeGenerated(path.join(relative, manifest.id));
        const backup = safeGenerated(path.join(relative, `${manifest.id}.upgrade-backup`));
        if (existsSync(backup)) fail('A previous upgrade needs recovery before retrying.');
        if (!existsSync(source)) fail('Installed plugin source is missing.');
        renameSync(source, backup);
        backups.push([source, backup]);
      }
    }
    for (const { relative, base, pluginRoot } of roots) {
      mkdirSync(base, { recursive: true });
      mkdirSync(pluginRoot, { recursive: false });
      created.push(pluginRoot);
      const sectionsForRoot = sections.filter((section) => SECTION_PATHS[section].root === relative);
      for (const section of sectionsForRoot) {
        const sourcePrefix = `${section}/`;
        for (const [archivePath, data] of files) {
          if (!archivePath.startsWith(sourcePrefix)) continue;
          const sectionRelative = path.join(section, archivePath.slice(sourcePrefix.length));
          const destination = safeGenerated(path.join(relative, manifest.id, sectionRelative));
          mkdirSync(path.dirname(destination), { recursive: true });
          writeFileSync(destination, data, { flag: 'wx' });
        }
      }
    }
    writeOutputs(next);
  } catch (error) {
    for (const root of created.reverse()) rmSync(root, { recursive: true, force: true });
    for (const [source, backup] of backups.reverse()) renameSync(backup, source);
    writeOutputs(installed);
    throw error;
  }
  for (const [, backup] of backups) rmSync(backup, { recursive: true, force: true });
  console.log(`Installed ${manifest.id}@${manifest.version}; review generated files, then build Haven.`);
}

function generate() {
  const plugins = registry().plugins;
  writeOutputs(plugins);
  console.log(`Generated registries for ${plugins.length} plugin(s).`);
}

function verify() {
  const plugins = registry().plugins;
  for (const [relative, expected] of Object.entries(outputs(plugins))) {
    const file = safeGenerated(relative);
    if (!existsSync(file) || readFileSync(file, 'utf8') !== expected) fail(`Generated registry is stale: ${relative}.`);
  }
  for (const plugin of plugins) {
    for (const section of Object.keys(plugin).filter((key) => SECTIONS.includes(key) && plugin[key])) {
      const target = safeGenerated(path.join(SECTION_PATHS[section].root, plugin.id, section, plugin[section]));
      if (!existsSync(target) || !statSync(target).isFile()) fail(`Installed plugin entrypoint is missing: ${plugin.id}/${section}/${plugin[section]}.`);
    }
  }
  console.log(`Verified ${plugins.length} plugin(s).`);
}

function remove(id) {
  if (!/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(id)) fail('Plugin id is invalid.');
  const current = registry().plugins;
  const plugin = current.find((item) => item.id === id);
  if (!plugin) fail(`Plugin ${id} is not installed.`);
  const roots = [...new Set(Object.keys(plugin).filter((key) => SECTIONS.includes(key) && plugin[key]).map((section) => SECTION_PATHS[section].root))];
  const archive = safeGenerated(`backend/src/generated/plugin-archive/${id}`);
  if (existsSync(archive)) fail(`Plugin archive already exists: ${id}.`);
  const moved = [];
  try {
    mkdirSync(path.dirname(archive), { recursive: true });
    mkdirSync(archive, { recursive: false });
    for (const relative of roots) {
      const source = safeGenerated(path.join(relative, id));
      const section = relative.startsWith('frontend/') ? 'frontend' : 'backend';
      const destination = path.join(archive, section);
      if (!existsSync(source)) fail(`Plugin source is missing: ${id}.`);
      renameSync(source, destination);
      moved.push([source, destination]);
    }
    const tombstone = safeGenerated(`backend/src/generated/plugin-archive/${id}/plugin.json`);
    writeFileSync(tombstone, `${JSON.stringify({ ...plugin, archivedAt: new Date().toISOString(), dataRetained: true }, null, 2)}\n`, { flag: 'wx' });
    writeOutputs(current.filter((item) => item.id !== id));
  } catch (error) {
    for (const [source, destination] of moved.reverse()) {
      mkdirSync(path.dirname(source), { recursive: true });
      if (existsSync(destination)) renameSync(destination, source);
    }
    rmSync(archive, { recursive: true, force: true });
    rmSync(safeGenerated(`backend/src/generated/plugin-archive/${id}.json`), { force: true });
    throw error;
  }
  console.log(`Deactivated ${id}; source archived, database data retained. Rebuild and redeploy to apply.`);
}

function pack(directory, output) {
  const sourceRoot = path.resolve(directory);
  const manifestPath = path.join(sourceRoot, MANIFEST);
  if (!existsSync(manifestPath)) fail(`Plugin source is missing ${MANIFEST}.`);
  const sourceManifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (!Array.isArray(sourceManifest.sourceFiles) || sourceManifest.sourceFiles.length === 0) fail('Source manifest must declare sourceFiles.');
  const files = new Map();
  const declaredSources = new Map();
  for (const item of sourceManifest.sourceFiles) {
    if (!item || !safePath(item.path) || !Array.isArray(item.targets) || item.targets.length === 0 || item.targets.some((target) => !SECTIONS.includes(target))) fail('Invalid sourceFiles entry.');
    const source = path.resolve(sourceRoot, item.path);
    if (!source.startsWith(`${sourceRoot}${path.sep}`) || !existsSync(source) || !statSync(source).isFile()) fail(`Missing or unsafe source file ${item.path}.`);
    const data = readFileSync(source);
    for (const section of item.targets) {
      declaredSources.set(`${section}/${item.path.startsWith(`${section}/`) ? item.path.slice(section.length + 1) : item.path}`, item.path);
    }
    for (const section of item.targets) {
      const sourcePrefix = `${section}/`;
      const outputPath = item.path.startsWith(sourcePrefix) ? item.path.slice(sourcePrefix.length) : item.path;
      if (!safePath(outputPath)) fail(`Invalid output path for ${item.path}.`);
      const archivePath = `${section}/${outputPath}`;
      if (files.has(archivePath)) fail(`Duplicate package path ${archivePath}.`);
      files.set(archivePath, data);
    }
  }
  for (const [section, entrypoint] of Object.entries(sourceManifest.entrypoints ?? {})) {
    if (!declaredSources.has(`${section}/${entrypoint}`)) fail(`Entrypoint ${section}/${entrypoint} must be included in sourceFiles.`);
  }
  const hashes = Object.fromEntries([...files].sort(([a], [b]) => a.localeCompare(b)).map(([name, data]) => [name, sha256(data)]));
  const manifest = { ...sourceManifest, files: hashes };
  delete manifest.sourceFiles;
  files.set(MANIFEST, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
  validatePackage(files);
  const tar = Buffer.concat([...([...files].sort(([a], [b]) => a.localeCompare(b))).map(([name, data]) => tarEntry(name, data)), Buffer.alloc(1024)]);
  const target = path.resolve(output ?? path.join(ROOT, `${manifest.id}-${manifest.version}.tgz`));
  writeFileSync(target, gzipSync(tar, { level: 9, mtime: 0 }));
  console.log(`Created ${target}`);
}

function main([command, ...args]) {
  if (command === 'pack-build') {
    const [directory, target, revision, candidateSha256, builderImage] = args;
    if (!/^[a-f0-9]{40}$/.test(revision ?? '') || !/^[a-f0-9]{64}$/.test(candidateSha256 ?? '') || !/^.+@sha256:[a-f0-9]{64}$/.test(builderImage ?? '')) fail('Immutable revision, candidate hash and builder image are required.');
    const root = path.resolve(directory); const files = new Map();
    const walk = relative => {
      const source = path.join(root, relative); const info = lstatSync(source);
      if (info.isSymbolicLink()) fail('Build artifacts cannot contain symlinks.');
      if (info.isDirectory()) for (const entry of readdirSync(source)) walk(`${relative}/${entry}`);
      else if (info.isFile()) { if (!safePath(relative)) fail('Unsafe build asset path.'); files.set(relative, readFileSync(source)); }
      else fail('Unsupported build asset.');
    };
    for (const relative of ['backend/dist', 'frontend/dist', 'package-lock.json', 'package.json', 'backend/package.json', 'frontend/package.json']) walk(relative);
    for (const required of ['backend/dist/main.js','backend/dist/worker.js','frontend/dist/index.html','frontend/dist/plugin-catalog.json']) if (!files.has(required)) fail(`Missing build artifact ${required}`);
    const catalog = files.get('backend/dist/generated/plugin-packages.registry.json');
    if (!catalog || !catalog.equals(files.get('frontend/dist/plugin-catalog.json'))) fail('API/frontend catalogs do not match.');
    const manifest = { formatVersion: 1, revision, candidateSha256, builderImage, catalogSha256: sha256(catalog), files: Object.fromEntries([...files].map(([name, bytes]) => [name, sha256(bytes)])) };
    files.set('release-manifest.json', Buffer.from(JSON.stringify(manifest)));
    if (files.size > MAX_FILES || [...files.values()].some(bytes => bytes.length > MAX_FILE_BYTES) || [...files.values()].reduce((sum, bytes) => sum+bytes.length, 0) > MAX_UNPACKED_BYTES) fail('Build artifact exceeds bounds.');
    const archive = gzipSync(Buffer.concat([...files].sort(([a],[b])=>a.localeCompare(b)).map(([name,bytes])=>tarEntry(name,bytes)).concat(Buffer.alloc(1024))), { level: 9, mtime: 0 });
    if (archive.length > MAX_ARCHIVE_BYTES) fail('Build artifact exceeds compressed size limit.');
    writeFileSync(path.resolve(target), archive); console.log(JSON.stringify({ ...manifest, files: undefined })); return;
  }
  if (command === 'inspect-build') {
    const files = parseTar(readFileSync(path.resolve(args[0])));
    const manifest = JSON.parse(files.get('release-manifest.json')?.toString() ?? '{}');
    if (manifest.formatVersion !== 1 || !/^[a-f0-9]{40}$/.test(manifest.revision ?? '') || !/^[a-f0-9]{64}$/.test(manifest.candidateSha256 ?? '') || !manifest.files || Object.keys(manifest.files).length !== files.size-1) fail('Invalid build manifest.');
    for (const [name, bytes] of files) if (name !== 'release-manifest.json' && manifest.files[name] !== sha256(bytes)) fail('Build asset integrity mismatch.');
    const catalog = files.get('backend/dist/generated/plugin-packages.registry.json');
    if (!catalog || !files.get('frontend/dist/plugin-catalog.json')?.equals(catalog) || sha256(catalog) !== manifest.catalogSha256 || !files.has('backend/dist/main.js') || !files.has('backend/dist/worker.js') || !files.has('frontend/dist/index.html')) fail('Build artifacts/catalog are incomplete.');
    console.log(JSON.stringify({ ...manifest, files: undefined })); return;
  }
  if (command === 'inspect') {
    if (!args[0]) fail('Usage: plugin inspect <archive.tgz>');
    const files = parseTar(readFileSync(path.resolve(args[0])));
    const manifest = validatePackage(files);
    console.log(JSON.stringify({ manifest, fileCount: files.size - 1, unpackedBytes: [...files.values()].reduce((sum, value) => sum + value.length, 0) }));
    return;
  }
  if (command === 'pack') return pack(args[0], args[1]);
  if (command === 'validate' || command === 'dry-run' || command === 'install' || command === 'upgrade') {
    if (!args[0]) fail(`Usage: plugin ${command} <archive.tgz>`);
    return install(args[0], command !== 'install' && command !== 'upgrade', command === 'upgrade' || args.includes('--upgrade'));
  }
  if (command === 'remove') return remove(args[0] ?? fail('Usage: plugin remove <plugin-id>'));
  if (command === 'verify') return verify();
  if (command === 'generate') return generate();
  if (command === 'list') {
    const plugins = registry().plugins;
    if (!plugins.length) console.log('No plugins installed.');
    else for (const plugin of plugins) console.log(`${plugin.id}@${plugin.version}\t${plugin.name}`);
    return;
  }
  fail('Usage: plugin <pack|inspect|validate|dry-run|install|upgrade|remove|list|generate|verify|pack-build|inspect-build> ...');
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Plugin operation failed.');
  process.exitCode = 1;
}
