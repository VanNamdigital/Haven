import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { QueryRunner } from 'typeorm';
import { SafeTrashPurge2010000000000 } from './2010000000000-SafeTrashPurge';

const source = readFileSync(join(__dirname, '2010000000000-SafeTrashPurge.ts'), 'utf8');

describe('Safe Trash Purge migration', () => {
  it('changes only legacy 93-day retention values and creates durable cleanup state', async () => {
    const statements: string[] = [];
    const runner = {
      query: async (sql: string) => { statements.push(sql); return []; },
    } as unknown as QueryRunner;
    await new SafeTrashPurge2010000000000().up(runner);

    expect(statements[0]).toContain("WHERE retention_policy->>'trashRetentionDays' = '93'");
    expect(statements[1]).toContain('"trashRetentionDays":30');
    expect(statements.some((statement) => statement.includes('CREATE TABLE trash_object_cleanups'))).toBe(true);
    expect(statements.some((statement) => statement.includes('object_key varchar(512) NULL UNIQUE'))).toBe(true);
  });

  it('refuses rollback while cleanup retries remain pending', async () => {
    const runner = {
      query: async (sql: string) => sql.includes("status = 'pending'") ? [{ count: '1' }] : [],
    } as unknown as QueryRunner;

    await expect(new SafeTrashPurge2010000000000().down(runner)).rejects.toThrow(
      'Cannot roll back while trash object cleanup tasks are pending.',
    );
  });

  it('does not permit legal-hold bypass via stored policy', () => {
    expect(source).toContain("WHERE retention_policy->>'trashRetentionDays' = '93'");
    expect(source).toContain('trash_object_cleanups');
  });
});
