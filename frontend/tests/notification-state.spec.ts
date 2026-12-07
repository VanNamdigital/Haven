import { expect, test } from '@playwright/test';
import { isNewNotification, mergeNotifications, reconcileNotificationRefresh, shouldApplyNotificationOwner, upsertNotification } from '../src/store/notificationState';
import type { Notification } from '../src/lib/types';

function makeNotification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: 'notice-1',
    type: 'share_received',
    title: 'File shared',
    message: 'A file was shared with you.',
    readAt: null,
    createdAt: '2026-10-02T12:00:00.000Z',
    ...overrides,
  };
}

test('realtime notification upsert deduplicates and preserves read state', () => {
  const read = makeNotification({ readAt: '2026-10-02T12:01:00.000Z' });
  const incoming = makeNotification({ title: 'Duplicate event' });

  expect(isNewNotification([read], incoming)).toBe(false);
  expect(upsertNotification([read], incoming)).toEqual([{ ...incoming, readAt: read.readAt }]);
});

test('HTTP refresh preserves socket arrivals but removes entries absent from the new server list', () => {
  const priorAccountNotice = makeNotification({ id: 'old-account' });
  const arrivedDuringRequest = makeNotification({ id: 'socket', createdAt: '2026-10-02T12:02:00.000Z' });
  const returnedFromHttp = makeNotification({ id: 'http', createdAt: '2026-10-02T12:01:00.000Z' });
  const current = [priorAccountNotice, arrivedDuringRequest];
  const idsAtRequestStart = new Set([priorAccountNotice.id]);

  expect(reconcileNotificationRefresh(current, [returnedFromHttp], idsAtRequestStart)).toEqual([
    arrivedDuringRequest,
    returnedFromHttp,
  ]);
});

test('late responses and events are rejected after notification owner changes', () => {
  expect(shouldApplyNotificationOwner('user-a', 'user-a')).toBe(true);
  expect(shouldApplyNotificationOwner('user-b', 'user-a')).toBe(false);
  expect(shouldApplyNotificationOwner(null, 'user-a')).toBe(false);
});

test('generic merge keeps socket-arrived items when applying a paged response', () => {
  const socket = makeNotification({ id: 'socket', createdAt: '2026-10-02T12:02:00.000Z' });
  const http = makeNotification({ id: 'http', createdAt: '2026-10-02T12:01:00.000Z' });
  expect(mergeNotifications([socket], [http])).toEqual([socket, http]);
});
