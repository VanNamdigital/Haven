import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { QueryRunner } from 'typeorm';
import { PlatformTransactionalOutbox1930000000000 } from './1930000000000-PlatformTransactionalOutbox';

const source = readFileSync(join(__dirname, '1930000000000-PlatformTransactionalOutbox.ts'), 'utf8');

describe('PlatformTransactionalOutbox migration rollback safety', () => {
  it('retains durable event history unless operators first clear it safely', () => {
    const downSource = source.slice(source.indexOf('async down'));

    expect(downSource).toContain("status <> 'DELIVERED'");
    expect(downSource).toContain('Cannot remove outbox while pending or dead-letter deliveries exist.');
    expect(downSource).toContain('SELECT count(*)::text AS count FROM platform_outbox_events');
    expect(downSource).toContain('Cannot remove outbox while event history exists.');
  });

  it('rejects rollback while a delivery is pending', async () => {
    const queries: string[] = [];
    const runner = {
      async query(statement: string) {
        queries.push(statement);
        if (statement.includes("status <> 'DELIVERED'")) return [{ count: '1' }];
        return [];
      },
    } as unknown as QueryRunner;

    await expect(new PlatformTransactionalOutbox1930000000000().down(runner)).rejects.toThrow(
      'Cannot remove outbox while pending or dead-letter deliveries exist.',
    );
    expect(queries).toHaveLength(1);
  });

  it('rejects rollback while delivered event history remains', async () => {
    const queries: string[] = [];
    const runner = {
      async query(statement: string) {
        queries.push(statement);
        if (statement.includes("status <> 'DELIVERED'")) return [{ count: '0' }];
        if (statement.includes('platform_outbox_events')) return [{ count: '1' }];
        return [];
      },
    } as unknown as QueryRunner;

    await expect(new PlatformTransactionalOutbox1930000000000().down(runner)).rejects.toThrow(
      'Cannot remove outbox while event history exists.',
    );
    expect(queries).toHaveLength(2);
  });
});
