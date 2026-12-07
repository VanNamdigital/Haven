import { Injectable } from '@nestjs/common';
import type {
  NotificationDelivery,
  NotificationDeliveryPort,
} from '@platform/ports';
import { NotificationsService } from '@modules/notifications/notifications.service';

/**
 * Transitional adapter from the existing notification application service to
 * the transport-agnostic platform port. It purposefully discards the ORM
 * entity returned by the legacy service.
 */
@Injectable()
export class NotificationsServiceDeliveryAdapter implements NotificationDeliveryPort {
  constructor(private readonly notificationsService: NotificationsService) {}

  async deliver(notification: NotificationDelivery): Promise<void> {
    await this.notificationsService.create(notification);
  }
}
