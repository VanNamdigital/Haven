import { describe, expect, it } from '@jest/globals';
import { isNewNotification, mergeNotifications, upsertNotification } from './notificationState';
import type { Notification } from '../lib/types';

const notification = (overrides: Partial<Notification> = {}): Notification => ({
  id: 'notification-1',
  type: 'share_received',
  title: 'Shared with you',
  message: 'A file was shared.',
  readAt: null,
  createdAt: '2026-10-02T12:00:00.000Z',
  ...overrides,
});

describe('notification state', () => {
  it('deduplicates realtime notifications and preserves read state', () => {
    const read = notification({ readAt: '2026-10-02T12:01:00.000Z' });
    const duplicate = notification({ title: 'Updated title' });
    expect(isNewNotification([read], duplicate)).toBe(false);
    expect(upsertNotification([read], duplicate)).toEqual([{ ...duplicate, readAt: read.readAt }]);
  });

  it('merges an HTTP refresh without dropping a notification received during the request', () => {
    const socketNotification = notification({ id: 'socket', createdAt: '2026-10-02T12:02:00.000Z' });
    const httpNotification = notification({ id: 'http', createdAt: '2026-10-02T12:01:00.000Z' });
    expect(mergeNotifications([socketNotification], [httpNotification])).toEqual([
      socketNotification,
      httpNotification,
    ]);
  });
});
