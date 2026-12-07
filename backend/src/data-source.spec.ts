import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const sourceRoot = join(__dirname);
const migrationsDirectory = join(sourceRoot, 'migrations');
const dataSourcePath = join(sourceRoot, 'data-source.ts');
const databaseModulePath = join(sourceRoot, 'modules', 'database', 'database.module.ts');
const migrationRegistryPath = join(migrationsDirectory, 'index.ts');

function migrationClassName(fileName: string): string {
  const source = readFileSync(join(migrationsDirectory, fileName), 'utf8');
  const match = source.match(/export class (\w+) implements MigrationInterface/);
  if (!match) {
    throw new Error(`Migration ${fileName} does not export a MigrationInterface class.`);
  }

  return match[1];
}

describe('migration registration', () => {
  it('keeps every migration in one CLI and runtime registry', () => {
    const dataSource = readFileSync(dataSourcePath, 'utf8');
    const databaseModule = readFileSync(databaseModulePath, 'utf8');
    const registry = readFileSync(migrationRegistryPath, 'utf8');
    const migrationFiles = readdirSync(migrationsDirectory)
      .filter((fileName) => /^\d+-.*\.ts$/.test(fileName))
      .sort();

    expect(dataSource).toContain("import { MIGRATIONS } from './migrations';");
    expect(dataSource).toContain('migrations: MIGRATIONS');
    expect(databaseModule).toContain("import { MIGRATIONS } from '../../migrations';");
    expect(databaseModule).toContain('migrations: MIGRATIONS');

    for (const fileName of migrationFiles) {
      const className = migrationClassName(fileName);
      const modulePath = `./${fileName.replace(/\.ts$/, '')}`;

      expect(registry).toContain(`import { ${className} } from '${modulePath}';`);
      expect(registry).toContain(className);
    }
  });
});
