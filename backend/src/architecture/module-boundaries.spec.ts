import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  BUSINESS_CAPABILITY_MODULES,
  CAPABILITY_CONTROL_MODULES,
  DRIVE_CORE_MODULES,
  LEGACY_CORE_BUSINESS_ENTITY_IMPORTS,
} from './module-boundaries';

const sourceRoot = join(__dirname, '..');
const modulesRoot = join(sourceRoot, 'modules');
const businessEntityPattern = /(?:Workflow|Transmittal|Task|Issue|Approval)[A-Za-z0-9]*Entity/g;
const platformImplementationPattern =
  /(?:@modules|modules)\/(?:audit|notifications|jobs|storage|ws)(?:\/|['"])/;

function collectTypeScriptFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const fullPath = join(directory, entry);
    if (statSync(fullPath).isDirectory()) {
      return collectTypeScriptFiles(fullPath);
    }

    return fullPath.endsWith('.ts') && !fullPath.endsWith('.spec.ts') ? [fullPath] : [];
  });
}

function importedBusinessEntities(source: string): string[] {
  const identifiers = new Set<string>();
  const importBlocks = source.matchAll(/import\s*{([\s\S]*?)}\s*from\s*['"]@entities\/[^'"]+['"]/g);

  for (const [, importedNames] of importBlocks) {
    for (const match of importedNames.matchAll(businessEntityPattern)) {
      identifiers.add(match[0]);
    }
  }

  return [...identifiers].sort();
}

describe('six-layer module boundaries', () => {
  it('keeps the declared Drive Core and Business module catalog stable', () => {
    expect(DRIVE_CORE_MODULES).toEqual([
      'workspaces',
      'folders',
      'files',
      'shares',
      'favorites',
      'search',
    ]);
    expect(BUSINESS_CAPABILITY_MODULES).toEqual([
      'workflows',
      'transmittals',
      'tasks',
      'issues',
      'handover',
    ]);
  });

  it('does not allow Drive Core to import a Business capability module', () => {
    const forbiddenImportPattern = new RegExp(
      `(?:@modules|modules)/(?:${BUSINESS_CAPABILITY_MODULES.join('|')})(?:/|['"])`,
    );
    const violations = DRIVE_CORE_MODULES.flatMap((moduleName) =>
      collectTypeScriptFiles(join(modulesRoot, moduleName)).flatMap((filePath) => {
        const source = readFileSync(filePath, 'utf8');
        return forbiddenImportPattern.test(source)
          ? [relative(sourceRoot, filePath).replaceAll('\\', '/')]
          : [];
      }),
    );

    expect(violations).toEqual([]);
  });

  it('keeps Drive Core transport-neutral at service boundaries', () => {
    const violations = DRIVE_CORE_MODULES.flatMap((moduleName) =>
      collectTypeScriptFiles(join(modulesRoot, moduleName)).flatMap((filePath) => {
        if (!filePath.endsWith('.service.ts')) return [];
        const source = readFileSync(filePath, 'utf8');
        return platformImplementationPattern.test(source)
          ? [relative(sourceRoot, filePath).replaceAll('\\', '/')]
          : [];
      }),
    );

    expect(violations).toEqual([]);
  });

  it('keeps Capability Control independent of Business modules and ORM entities', () => {
    const forbiddenModuleImportPattern = new RegExp(
      `(?:@modules|modules)/(?:${BUSINESS_CAPABILITY_MODULES.join('|')})(?:/|['"])`,
    );
    const violations = CAPABILITY_CONTROL_MODULES.flatMap((moduleName) =>
      collectTypeScriptFiles(join(modulesRoot, moduleName)).flatMap((filePath) => {
        const source = readFileSync(filePath, 'utf8');
        const entityImports = importedBusinessEntities(source);
        return forbiddenModuleImportPattern.test(source) || entityImports.length > 0
          ? [
              `${relative(sourceRoot, filePath).replaceAll('\\', '/')}: ${[
                forbiddenModuleImportPattern.test(source) ? 'business-module' : '',
                ...entityImports,
              ]
                .filter(Boolean)
                .join(', ')}`,
            ]
          : [];
      }),
    );

    expect(violations).toEqual([]);
  });

  it('records every transitional Core-to-Business entity import explicitly', () => {
    const actualImports: Record<string, string[]> = {};

    for (const moduleName of DRIVE_CORE_MODULES) {
      for (const filePath of collectTypeScriptFiles(join(modulesRoot, moduleName))) {
        const entities = importedBusinessEntities(readFileSync(filePath, 'utf8'));
        if (entities.length > 0) {
          actualImports[relative(sourceRoot, filePath).replaceAll('\\', '/')] = entities;
        }
      }
    }

    expect(actualImports).toEqual(LEGACY_CORE_BUSINESS_ENTITY_IMPORTS);
  });
});
