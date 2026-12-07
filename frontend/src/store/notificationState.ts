import type { Notification } from '../lib/types';

export function mergeNotifications(
  current: Notification[],
  incoming: Notification[],
): Notification[] {
  const byId = new Map(current.map((notification) => [notification.id, notification]));
  for (const notification of incoming) {
    const existing = byId.get(notification.id);
    byId.set(notification.id, existing
      ? { ...notification, readAt: existing.readAt ?? notification.readAt }
      : notification);
  }
  return [...byId.values()].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export function upsertNotification(
  current: Notification[],
  incoming: Notification,
): Notification[] {
  return mergeNotifications(current, [incoming]);
}

export function reconcileNotificationRefresh(
  current: Notification[],
  incoming: Notification[],
  idsAtRequestStart: ReadonlySet<string>,
): Notification[] {
  const currentById = new Map(current.map((notification) => [notification.id, notification]));
  const incomingIds = new Set(incoming.map((notification) => notification.id));
  const serverItems = incoming.map((notification) => {
    const previous = currentById.get(notification.id);
    return previous?.readAt ? { ...notification, readAt: previous.readAt } : notification;
  });
  const arrivedDuringRequest = current.filter(
    (notification) => !idsAtRequestStart.has(notification.id) && !incomingIds.has(notification.id),
  );
  return mergeNotifications(serverItems, arrivedDuringRequest);
}

export function isNewNotification(current: Notification[], incoming: Notification): boolean {
  return !current.some((notification) => notification.id === incoming.id);
}

export function shouldApplyNotificationOwner(currentOwnerId: string | null, responseOwnerId: string | null): boolean {
  return responseOwnerId !== null && currentOwnerId === responseOwnerId;
}
