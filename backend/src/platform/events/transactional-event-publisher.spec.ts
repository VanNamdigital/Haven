import { describe, expect, it } from '@jest/globals';
import type { DataSource } from 'typeorm';
import type { EventTransactionContext, PlatformEvent } from '@platform/ports';
import { TransactionalEventPublisher } from './transactional-event-publisher';

const event: PlatformEvent = {
  id: 'b8fd62f1-2bb7-4d8c-96b1-1c3f41d65502',
  key: 'issue.created',
  workspaceId: '9d19cc3c-7815-4b6e-9171-39911372f172',
  actorId: 'f5635b90-822c-4305-a571-1b153dc6e81a',
  resource: {
    workspaceId: '9d19cc3c-7815-4b6e-9171-39911372f172',
    resourceType: 'ISSUE',
    resourceId: 'c50f3329-2fd2-4f65-8ee9-7e7ae8dbeec9',
  },
  occurredAt: new Date('2026-09-06T00:00:00.000Z'),
  payloadVersion: 1,
  payload: { issueId: 'c50f3329-2fd2-4f65-8ee9-7e7ae8dbeec9' },
};

describe('TransactionalEventPublisher', () => {
  it('writes envelope and idempotent subscriber receipts in supplied transaction', async () => {
    const calls: Array<{ statement: string; parameters?: unknown[] }> = [];
    const manager: EventTransactionContext = {
      async query(statement, parameters) {
        calls.push({ statement, parameters });
      },
    };
    const publisher = new TransactionalEventPublisher({} as DataSource);

    await publisher.publish(event, manager);

    expect(calls).toHaveLength(2);
    expect(calls[0].statement).toContain('INSERT INTO platform_outbox_events');
    expect(calls[0].statement).toContain('ON CONFLICT (id) DO NOTHING');
    expect(calls[0].parameters?.[0]).toBe(event.id);
    expect(calls[1].statement).toContain('INSERT INTO platform_event_deliveries');
    expect(calls[1].statement).toContain('ON CONFLICT (event_id, subscriber) DO NOTHING');
    expect(calls[1].parameters).toEqual([event.id, ['audit', 'notification', 'realtime']]);
  });

  it('opens one transaction only when caller has none', async () => {
    const manager: EventTransactionContext = { async query() { return undefined; } };
    let transactions = 0;
    const dataSource = {
      async transaction(callback: (transactionManager: EventTransactionContext) => Promise<void>) {
        transactions += 1;
        await callback(manager);
      },
    } as unknown as DataSource;

    await new TransactionalEventPublisher(dataSource).publish(event);

    expect(transactions).toBe(1);
  });

  it('rejects non-UUID event IDs before issuing SQL', async () => {
    const calls: string[] = [];
    const manager: EventTransactionContext = { async query(statement) { calls.push(statement); } };

    await expect(
      new TransactionalEventPublisher({} as DataSource).publish({ ...event, id: 'event-1' }, manager),
    ).rejects.toThrow('Event id must be a UUID.');
    expect(calls).toEqual([]);
  });
});
