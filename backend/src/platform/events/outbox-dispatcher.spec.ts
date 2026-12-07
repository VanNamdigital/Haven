import { describe, expect, it } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import type { PlatformEvent } from '@platform/ports';
import { OUTBOX_MAX_ATTEMPTS, OutboxDispatcher, outboxRetryDelayMs } from './outbox-dispatcher';
import { PlatformEventSubscribers } from './platform-event-subscribers';

const event: PlatformEvent = {
  id: 'b8fd62f1-2bb7-4d8c-96b1-1c3f41d65502',
  key: 'workflow.approved',
  workspaceId: '9d19cc3c-7815-4b6e-9171-39911372f172',
  actorId: 'f5635b90-822c-4305-a571-1b153dc6e81a',
  resource: {
    workspaceId: '9d19cc3c-7815-4b6e-9171-39911372f172',
    resourceType: 'FILE_VERSION',
    resourceId: 'c50f3329-2fd2-4f65-8ee9-7e7ae8dbeec9',
  },
  occurredAt: new Date('2026-09-06T00:00:00.000Z'),
  payloadVersion: 1,
  payload: {},
};

function createDataSource(rows: unknown[], calls: Array<{ statement: string; parameters?: unknown[] }>): DataSource {
  const manager = {
    async query(statement: string, parameters?: unknown[]) {
      calls.push({ statement, parameters });
      if (statement.includes('SELECT d.event_id')) return rows;
      return undefined;
    },
  } as unknown as EntityManager;
  return {
    async transaction(callback: (transactionManager: EntityManager) => Promise<boolean>) {
      return callback(manager);
    },
  } as unknown as DataSource;
}

describe('OutboxDispatcher', () => {
  it('records a delivered receipt after consumer succeeds', async () => {
    const calls: Array<{ statement: string; parameters?: unknown[] }> = [];
    const handled: string[] = [];
    const dataSource = createDataSource([
      { event_id: event.id, subscriber: 'audit', attempts: 0, envelope: event },
    ], calls);
    const subscribers = {
      async handle(subscriber: string) { handled.push(subscriber); },
    } as unknown as PlatformEventSubscribers;

    await expect(new OutboxDispatcher(dataSource, subscribers).dispatchOne()).resolves.toBe(true);

    expect(handled).toEqual(['audit']);
    expect(calls.some((call) => call.statement.includes("status = 'DELIVERED'"))).toBe(true);
  });

  it('rolls back failed consumer effects and schedules exponential retry', async () => {
    const calls: Array<{ statement: string; parameters?: unknown[] }> = [];
    const dataSource = createDataSource([
      { event_id: event.id, subscriber: 'notification', attempts: 2, envelope: event },
    ], calls);
    const subscribers = {
      async handle() { throw new Error('transport unavailable'); },
    } as unknown as PlatformEventSubscribers;

    await expect(new OutboxDispatcher(dataSource, subscribers).dispatchOne()).resolves.toBe(true);

    expect(calls.some((call) => call.statement === 'ROLLBACK TO SAVEPOINT outbox_delivery')).toBe(true);
    const retry = calls.find((call) => call.statement.includes("status = $3"));
    expect(retry?.parameters).toEqual([
      event.id,
      'notification',
      'PENDING',
      3,
      outboxRetryDelayMs(3),
      'Error',
    ]);
  });

  it('moves final failed attempt to dead letter without a future delay', async () => {
    const calls: Array<{ statement: string; parameters?: unknown[] }> = [];
    const dataSource = createDataSource([
      { event_id: event.id, subscriber: 'realtime', attempts: OUTBOX_MAX_ATTEMPTS - 1, envelope: event },
    ], calls);
    const subscribers = {
      async handle() { throw new Error('transport unavailable'); },
    } as unknown as PlatformEventSubscribers;

    await new OutboxDispatcher(dataSource, subscribers).dispatchOne();

    const deadLetter = calls.find((call) => call.statement.includes("status = $3"));
    expect(deadLetter?.parameters).toEqual([
      event.id,
      'realtime',
      'DEAD_LETTER',
      OUTBOX_MAX_ATTEMPTS,
      0,
      'Error',
    ]);
  });

  it('returns false without pending delivery', async () => {
    const calls: Array<{ statement: string; parameters?: unknown[] }> = [];
    const dataSource = createDataSource([], calls);
    const subscribers = { async handle() { throw new Error('must not run'); } } as unknown as PlatformEventSubscribers;

    await expect(new OutboxDispatcher(dataSource, subscribers).dispatchOne()).resolves.toBe(false);
  });
});
