import { Inject, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { NotificationEntity } from '@entities/notification.entity';
import { UserEntity } from '@entities/user.entity';
import { AuditService } from '@modules/audit/audit.service';
import { EmailService } from '@modules/email/email.service';
import { REALTIME_PUBLISHER_PORT, type NotificationDelivery, type PlatformEvent,
  type RealtimePublisherPort } from '@platform/ports';

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

type AuditInput = {
  action: string;
  resourceType: string;
  resourceId: string;
  details: Record<string, unknown>;
};

function notificationInputs(event: PlatformEvent): NotificationDelivery[] {
  if (!Array.isArray(event.payload.notifications)) return [];
  return event.payload.notifications.filter((input): input is NotificationDelivery => {
    const value = record(input);
    return ['userId', 'type', 'title', 'message'].every((key) => typeof value[key] === 'string');
  });
}

function auditInput(event: PlatformEvent): AuditInput {
  const input = record(event.payload.audit);
  const resource = event.resource;
  return {
    action: typeof input.action === 'string' ? input.action : event.key,
    resourceType:
      typeof input.resourceType === 'string'
        ? input.resourceType
        : resource?.resourceType.toLowerCase() ?? event.key.split('.')[0],
    resourceId:
      typeof input.resourceId === 'string'
        ? input.resourceId
        : resource?.resourceId ?? String(event.payload.resourceId ?? event.id),
    details: record(input.details),
  };
}

function categoryFor(type: string): string {
  if (type.includes('approval') || type.startsWith('workflow')) return 'approvals';
  if (type.startsWith('share')) return 'sharing';
  if (type.includes('comment') || type.includes('issue')) return 'comments';
  return 'jobs';
}

@Injectable()
export class PlatformEventSubscribers {
  constructor(
    private readonly auditService: AuditService,
    private readonly emailService: EmailService,
    @Inject(REALTIME_PUBLISHER_PORT) private readonly realtime: RealtimePublisherPort,
  ) {}

  async handle(subscriber: string, event: PlatformEvent, manager: EntityManager): Promise<void> {
    const inputs = notificationInputs(event);
    if (subscriber === 'audit') {
      const audit = auditInput(event);
      const details = { ...event.payload, ...audit.details };
      delete details.notifications;
      delete details.realtimeEvents;
      delete details.audit;
      await this.auditService.log({
        workspaceId: event.workspaceId,
        userId: event.actorId,
        action: audit.action,
        resourceType: audit.resourceType,
        resourceId: audit.resourceId,
        details: { ...details, eventId: event.id, payloadVersion: event.payloadVersion },
      }, manager);
      return;
    }
    if (subscriber === 'notification') {
      for (const [index, input] of inputs.entries()) {
        const user = await manager.findOne(UserEntity, { where: { id: input.userId } });
        if (!user) continue;
        const category = categoryFor(input.type);
        const settings = record(record(user.preferences?.notificationSettings)[category]);
        const channels: string[] = [];
        if (settings.inApp !== false) {
          const repository = manager.getRepository(NotificationEntity);
          await repository.save(repository.create({
            ...input,
            data: { ...input.data, category, eventId: event.id, eventNotificationIndex: index },
          }));
          channels.push(`notification-realtime:${index}`);
        }
        if (settings.email !== false && user.email) channels.push(`email:${index}`);
        if (channels.length) {
          await manager.query(
            `INSERT INTO platform_event_deliveries (event_id, subscriber)
             SELECT $1, subscriber FROM unnest($2::text[]) AS subscriber
             ON CONFLICT (event_id, subscriber) DO NOTHING`, [event.id, channels],
          );
        }
      }
      return;
    }
    if (subscriber === 'realtime') {
      if (!event.workspaceId) return;
      const payload = { ...event.payload };
      const realtimeEvents = payload.realtimeEvents;
      delete payload.notifications;
      delete payload.realtimeEvents;
      delete payload.audit;
      await this.realtime.emitToWorkspace(event.workspaceId, event.key, {
        ...payload, eventId: event.id, workspaceId: event.workspaceId, occurredAt: event.occurredAt,
      });
      if (Array.isArray(realtimeEvents)) {
        for (const alias of realtimeEvents) {
          if (typeof alias === 'string' && alias !== event.key) {
            await this.realtime.emitToWorkspace(event.workspaceId, alias, {
              ...payload, eventId: event.id, workspaceId: event.workspaceId,
            });
          }
        }
      }
      return;
    }
    const [channel, index] = subscriber.split(':');
    const input = inputs[Number(index)];
    if (!input) throw new Error('Invalid notification delivery');
    if (channel === 'email') {
      const user = await manager.findOne(UserEntity, { where: { id: input.userId } });
      const settings = record(record(user?.preferences?.notificationSettings)[categoryFor(input.type)]);
      if (user?.email && settings.email !== false) {
        await this.emailService.send({ to: user.email, subject: input.title,
          text: input.message, tags: ['notification', input.type, event.id] });
      }
      return;
    }
    if (channel === 'notification-realtime') {
      const notification = await manager.getRepository(NotificationEntity)
        .createQueryBuilder('notification')
        .where('notification.user_id = :userId', { userId: input.userId })
        .andWhere("notification.data->>'eventId' = :eventId", { eventId: event.id })
        .andWhere("notification.data->>'eventNotificationIndex' = :index", { index })
        .getOne();
      if (notification) await this.realtime.emitToUser(input.userId, 'notification.created', notification);
      return;
    }
    throw new Error(`Unknown event subscriber: ${subscriber}`);
  }
}
