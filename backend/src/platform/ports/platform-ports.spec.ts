import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AUDIT_SINK,
  EVENT_PUBLISHER_PORT,
  JOB_DISPATCH_PORT,
  NOTIFICATION_DELIVERY_PORT,
  OBJECT_STORAGE_PORT,
  REALTIME_PUBLISHER_PORT,
  type PlatformEvent,
} from '.';
import { InMemoryEventPublisher } from '../adapters/in-memory-event-publisher';

const sourceRoot = join(__dirname, '..', '..');
const portsDirectory = join(sourceRoot, 'platform', 'ports');

function sourceFile(relativePath: string): string {
  return readFileSync(join(sourceRoot, relativePath), 'utf8');
}

describe('M1 platform port foundation', () => {
  it('uses stable, distinct injection tokens for every shared platform concern', () => {
    const tokens = [
      OBJECT_STORAGE_PORT,
      JOB_DISPATCH_PORT,
      EVENT_PUBLISHER_PORT,
      AUDIT_SINK,
      NOTIFICATION_DELIVERY_PORT,
      REALTIME_PUBLISHER_PORT,
    ];

    expect(tokens.every((token) => typeof token === 'symbol')).toBe(true);
    expect(new Set(tokens).size).toBe(tokens.length);
  });

  it('keeps platform port contracts independent of module implementations', () => {
    const portSources = readdirSync(portsDirectory)
      .filter((name) => name.endsWith('.port.ts'))
      .map((name) => readFileSync(join(portsDirectory, name), 'utf8'));

    for (const source of portSources) {
      expect(source).not.toMatch(/from ['"](?:@modules\/|\.\.\/\.\.\/modules\/)/);
      expect(source).not.toMatch(/from ['"](?:typeorm|bullmq|socket\.io|@aws-sdk\/)/);
    }
  });

  it('exports the legacy implementations through their platform tokens without changing consumers', () => {
    expect(sourceFile('modules/storage/storage.module.ts')).toMatch(
      /provide:\s*OBJECT_STORAGE_PORT,\s*useExisting:\s*StorageService/,
    );
    expect(sourceFile('modules/jobs/jobs.module.ts')).toMatch(
      /provide:\s*JOB_DISPATCH_PORT,\s*useExisting:\s*JobsService/,
    );
    expect(sourceFile('modules/audit/audit.module.ts')).toMatch(
      /provide:\s*AUDIT_SINK,\s*useExisting:\s*AuditService/,
    );
    expect(sourceFile('modules/notifications/notifications.module.ts')).toMatch(
      /provide:\s*NOTIFICATION_DELIVERY_PORT,\s*useExisting:\s*NotificationsServiceDeliveryAdapter/,
    );
    expect(sourceFile('modules/ws/ws.module.ts')).toMatch(
      /provide:\s*REALTIME_PUBLISHER_PORT,\s*useExisting:\s*EventsGateway/,
    );
  });

  it('delivers opt-in in-memory events by key and supports unsubscribe', async () => {
    const publisher = new InMemoryEventPublisher();
    const delivered: string[] = [];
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

    const unsubscribe = publisher.subscribe('file.created', (published) => {
      delivered.push(published.id);
    });
    publisher.subscribe('workflow.started', (published) => {
      delivered.push(`unexpected:${published.id}`);
    });

    await publisher.publish(event);
    unsubscribe();
    await publisher.publish(event);

    expect(delivered).toEqual(['event-1']);
  });
});
