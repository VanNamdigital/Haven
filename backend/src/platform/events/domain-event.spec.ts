import { describe, expect, it } from '@jest/globals';
import {
  STANDARD_PLATFORM_EVENT_KEYS,
  createDomainEvent,
  type StandardPlatformEventKey,
} from './domain-event';

describe('M3 domain event envelope', () => {
  it('creates the stable envelope with deterministic optional identity and time', () => {
    const occurredAt = new Date('2026-09-05T00:00:00.000Z');
    const event = createDomainEvent({
      id: 'b8fd62f1-2bb7-4d8c-96b1-1c3f41d65502',
      key: 'file.created',
      workspaceId: 'workspace-1',
      actorId: 'user-1',
      resource: {
        workspaceId: 'workspace-1',
        resourceType: 'FILE',
        resourceId: 'file-1',
      },
      occurredAt,
      payload: { fileId: 'file-1' },
    });

    expect(STANDARD_PLATFORM_EVENT_KEYS).toEqual([
      'file.created',
      'file.version.created',
      'workflow.started',
      'approval.overdue',
      'workflow.approved',
      'workflow.rejected',
      'transmittal.issued',
      'transmittal.closed',
      'issue.created',
    ]);
    expect(event).toEqual({
      id: 'b8fd62f1-2bb7-4d8c-96b1-1c3f41d65502',
      key: 'file.created',
      workspaceId: 'workspace-1',
      actorId: 'user-1',
      resource: {
        workspaceId: 'workspace-1',
        resourceType: 'FILE',
        resourceId: 'file-1',
      },
      occurredAt,
      payloadVersion: 1,
      payload: { fileId: 'file-1' },
    });
    expect(Object.isFrozen(event)).toBe(true);
    expect(event.occurredAt).not.toBe(occurredAt);
  });

  it('rejects a resource that belongs to a different workspace', () => {
    expect(() =>
      createDomainEvent({
        key: 'issue.created',
        workspaceId: 'workspace-1',
        actorId: 'user-1',
        resource: {
          workspaceId: 'workspace-2',
          resourceType: 'ISSUE',
          resourceId: 'issue-1',
        },
        payload: { issueId: 'issue-1' },
      }),
    ).toThrow('Event resource workspace must match event workspace.');
  });

  it('rejects malformed payload versions and event keys presented at a runtime boundary', () => {
    expect(() =>
      createDomainEvent({
        key: 'file.version.created',
        workspaceId: 'workspace-1',
        actorId: 'user-1',
        payloadVersion: 0,
        payload: { fileId: 'file-1' },
      }),
    ).toThrow('Event payloadVersion must be a positive integer.');

    const invalidKey = 'unsupported.event' as StandardPlatformEventKey;
    expect(() =>
      createDomainEvent({
        key: invalidKey,
        workspaceId: 'workspace-1',
        actorId: 'user-1',
        payload: { resourceId: 'resource-1' },
      }),
    ).toThrow('Unsupported standard event key: unsupported.event');

    expect(() =>
      createDomainEvent({
        id: 'not-a-uuid',
        key: 'issue.created',
        workspaceId: 'workspace-1',
        actorId: 'user-1',
        payload: { issueId: 'issue-1' },
      }),
    ).toThrow('Event id must be a UUID.');
  });
});
