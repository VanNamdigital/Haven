import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { QueryRunner } from 'typeorm';
import { CapabilityControlFoundation1900000000000 } from './1900000000000-CapabilityControlFoundation';

const source = readFileSync(
  join(__dirname, '1900000000000-CapabilityControlFoundation.ts'),
  'utf8',
);

describe('CapabilityControlFoundation migration rollback safety', () => {
  it('refuses to discard workspace overrides or non-default profiles', () => {
    const downSource = source.slice(source.indexOf('async down'));

    expect(downSource).toContain('workspace_capabilities LIMIT 1');
    expect(downSource).toContain('Cannot revert capability control while workspace capability overrides exist');
    expect(downSource).toContain("solution_profile_key IS DISTINCT FROM 'simple_drive'");
    expect(downSource).toContain('Cannot revert capability control while non-default solution profiles exist');
  });

  it('stops before dropping schema when an override exists', async () => {
    const queries: string[] = [];
    const runner = {
      async query(statement: string) {
        queries.push(statement);
        if (statement.includes('workspace_capabilities LIMIT 1')) {
          throw new Error('Cannot revert capability control while workspace capability overrides exist');
        }
        return [];
      },
    } as unknown as QueryRunner;

    await expect(new CapabilityControlFoundation1900000000000().down(runner)).rejects.toThrow(
      'Cannot revert capability control while workspace capability overrides exist',
    );
    expect(queries).toHaveLength(1);
  });
});
