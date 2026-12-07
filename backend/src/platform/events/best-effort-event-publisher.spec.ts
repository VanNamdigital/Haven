import { describe, expect, it } from '@jest/globals';
import type { EventPublisherPort, PlatformEvent } from '@platform/ports';
import { BestEffortEventPublisher } from './best-effort-event-publisher';

const event: PlatformEvent<{ fileId: string }> = {
  id: 'event-1',
  key: 'file.created',
  workspaceId: 'workspace-1',
  actorId: 'user-1',
  resource: {
    workspaceId: 'workspace-1',
    resourceType: 'FILE',
    resourceId: 'file-1',
  },
  occurredAt: new Date('2026-09-05T00:00:00.000Z'),
  payloadVersion: 1,
  payload: { fileId: 'file-1' },
};

describe('BestEffortEventPublisher', () => {
  it('delegates successful delivery unchanged', async () => {
    const delivered: string[] = [];
    const delegate: EventPublisherPort = {
      async publish(published) {
        delivered.push(published.id);
      },
    };

    await new BestEffortEventPublisher(delegate).publish(event);

    expect(delivered).toEqual(['event-1']);
  });

  it('reports and isolates a delivery failure from the caller', async () => {
    const failures: string[] = [];
    const delegate: EventPublisherPort = {
      async publish() {
        throw new Error('transport unavailable');
      },
    };
    const publisher = new BestEffortEventPublisher(delegate, (failure) => {
      failures.push(`${failure.event.id}:${String(failure.error)}`);
    });

    await expect(publisher.publish(event)).resolves.toBeUndefined();

    expect(failures).toEqual(['event-1:Error: transport unavailable']);
  });

  it('still isolates the caller when the operational failure sink fails', async () => {
    const delegate: EventPublisherPort = {
      async publish() {
        throw new Error('transport unavailable');
      },
    };
    const publisher = new BestEffortEventPublisher(delegate, async () => {
      throw new Error('reporting unavailable');
    });

    await expect(publisher.publish(event)).resolves.toBeUndefined();
  });
});
