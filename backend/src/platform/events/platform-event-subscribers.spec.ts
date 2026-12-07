import { describe, expect, it } from '@jest/globals';
import type { EntityManager } from 'typeorm';
import { PlatformEventSubscribers } from './platform-event-subscribers';

const event = {
  id: 'b8fd62f1-2bb7-4d8c-96b1-1c3f41d65502',
  key: 'workflow.approved',
  workspaceId: '9d19cc3c-7815-4b6e-9171-39911372f172',
  actorId: 'f5635b90-822c-4305-a571-1b153dc6e81a',
  resource: {
    workspaceId: '9d19cc3c-7815-4b6e-9171-39911372f172',
    resourceType: 'FILE_VERSION' as const,
    resourceId: 'c50f3329-2fd2-4f65-8ee9-7e7ae8dbeec9',
  },
  occurredAt: new Date('2026-09-06T00:00:00.000Z'),
  payloadVersion: 1,
  payload: {
    workflowInstanceId: 'workflow-1',
    audit: {
      action: 'workflow.approve',
      resourceType: 'workflow_instance',
      resourceId: 'workflow-1',
      details: { stepInstanceId: 'step-1' },
    },
    notifications: [{
      userId: 'user-2',
      type: 'workflow.approved',
      title: 'Workflow approved',
      message: 'Your document workflow was approved.',
      data: { workflowInstanceId: 'workflow-1' },
    }],
    realtimeEvents: ['workflow.approved_step'],
  },
};

describe('PlatformEventSubscribers', () => {
  it('creates standard workflow audit from durable envelope without duplicating notification payload', async () => {
    const auditEntries: unknown[] = [];
    const subscribers = new PlatformEventSubscribers(
      { async log(entry: unknown) { auditEntries.push(entry); } } as never,
      {} as never,
      {} as never,
    );

    await subscribers.handle('audit', event, {} as EntityManager);

    expect(auditEntries).toEqual([expect.objectContaining({
      action: 'workflow.approve',
      resourceType: 'workflow_instance',
      resourceId: 'workflow-1',
      details: expect.objectContaining({
        stepInstanceId: 'step-1',
        eventId: event.id,
        payloadVersion: 1,
      }),
    })]);
    expect((auditEntries[0] as { details: Record<string, unknown> }).details.notifications).toBeUndefined();
  });

  it('persists notification before scheduling its realtime and email receipts', async () => {
    const notifications: Array<Record<string, unknown>> = [];
    const queries: Array<{ statement: string; parameters?: unknown[] }> = [];
    const repository = {
      create(input: Record<string, unknown>) { return input; },
      async save(input: Record<string, unknown>) {
        notifications.push(input);
        return input;
      },
    };
    const manager = {
      async findOne() {
        return {
          id: 'user-2',
          email: 'reviewer@example.test',
          preferences: { notificationSettings: { approvals: { inApp: true, email: true } } },
        };
      },
      getRepository() { return repository; },
      async query(statement: string, parameters?: unknown[]) {
        queries.push({ statement, parameters });
      },
    } as unknown as EntityManager;
    const subscribers = new PlatformEventSubscribers({} as never, {} as never, {} as never);

    await subscribers.handle('notification', event, manager);

    expect(notifications).toEqual([expect.objectContaining({
      userId: 'user-2',
      type: 'workflow.approved',
      data: expect.objectContaining({
        category: 'approvals',
        eventId: event.id,
        eventNotificationIndex: 0,
      }),
    })]);
    expect(queries).toEqual([expect.objectContaining({
      statement: expect.stringContaining('INSERT INTO platform_event_deliveries'),
      parameters: [event.id, ['notification-realtime:0', 'email:0']],
    })]);
  });

  it('emits primary and compatibility realtime events only after dispatch', async () => {
    const events: Array<{ eventName: string; payload: unknown }> = [];
    const subscribers = new PlatformEventSubscribers(
      {} as never,
      {} as never,
      {
        emitToUser() {},
        emitToWorkspace(_workspaceId: string, eventName: string, payload: unknown) {
          events.push({ eventName, payload });
        },
      },
    );

    await subscribers.handle('realtime', event, {} as EntityManager);

    expect(events.map((item) => item.eventName)).toEqual(['workflow.approved', 'workflow.approved_step']);
    expect(events[0].payload).toEqual(expect.objectContaining({
      eventId: event.id,
      workflowInstanceId: 'workflow-1',
    }));
    expect(events[0].payload).not.toEqual(expect.objectContaining({ audit: expect.anything() }));
  });
});
