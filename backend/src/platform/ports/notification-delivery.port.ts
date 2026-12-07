/**
 * Injection token for user-facing notification delivery. The port intentionally
 * returns no persistence entity so callers do not depend on the in-app
 * notification table or a particular transport.
 */
export const NOTIFICATION_DELIVERY_PORT = Symbol('platform.notification-delivery-port');

export type NotificationDelivery = Readonly<{
  userId: string;
  type: string;
  title: string;
  message: string;
  data?: Record<string, unknown>;
}>;

export interface NotificationDeliveryPort {
  deliver(notification: NotificationDelivery): Promise<void>;
}
