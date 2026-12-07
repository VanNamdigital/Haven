import { describe, expect, it } from '@jest/globals';
import type { QueryRunner } from 'typeorm';
import { SystemSettings1940000000000 } from './1940000000000-SystemSettings';

describe('SystemSettings migration rollback safety', () => {
  it('refuses to drop populated policy settings', async () => {
    const queries: string[] = [];
    const runner = {
      async query(statement: string) {
        queries.push(statement);
        if (statement.includes('FROM system_settings')) return [{ count: '1' }];
        return [];
      },
    } as unknown as QueryRunner;

    await expect(new SystemSettings1940000000000().down(runner)).rejects.toThrow(
      'Cannot remove system settings while policy data exists.',
    );
    expect(queries).toHaveLength(1);
  });
});
