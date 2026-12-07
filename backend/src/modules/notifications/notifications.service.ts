import { Inject, Injectable, Logger, NotFoundException, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { NotificationEntity } from '@entities/notification.entity';
import { UserEntity } from '@entities/user.entity';
import { CreateNotificationDto } from './dto-notification';
import { EventsGateway } from '@modules/ws/events.gateway';
import { EmailService } from '@modules/email/email.service';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(NotificationEntity)
    private readonly notificationRepository: Repository<NotificationEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @Inject(forwardRef(() => EventsGateway))
    private readonly eventsGateway: EventsGateway,
    private readonly emailService: EmailService,
  ) {}

  async create(input: CreateNotificationDto): Promise<NotificationEntity | null> {
    const user = await this.userRepository.findOne({ where: { id: input.userId } });
    const category = this.getCategory(input.type);
    const settings = this.getNotificationSettings(user?.preferences, category);
    let saved: NotificationEntity | null = null;

    if (settings.inApp) {
      const notification = this.notificationRepository.create({
        userId: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        data: {
          ...(input.data ?? {}),
          category,
        },
      });

      saved = await this.notificationRepository.save(notification);
      try {
        await this.eventsGateway.emitToUser(saved.userId, 'notification.created', saved);
        await this.updateDeliveryMetadata(saved, 'realtime', 'emitted');
      } catch (error) {
        this.logger.warn(this.formatDeliveryError('realtime', input, error));
        await this.updateDeliveryMetadata(saved, 'realtime', 'failed', error);
      }
    }

    if (settings.email && user?.email) {
      try {
        const delivery = await this.emailService.send({
          to: user.email,
          subject: input.title,
          text: input.message,
          tags: ['notification', category, input.type],
          notificationId: saved?.id,
        });
        if (saved) {
          await this.updateDeliveryMetadata(saved, 'email', delivery);
        }
      } catch (error) {
        this.logger.warn(this.formatDeliveryError('email', input, error));
        if (saved) {
          await this.updateDeliveryMetadata(saved, 'email', 'failed', error);
        }
      }
    }

    return saved;
  }

  async listForUser(userId: string): Promise<NotificationEntity[]> {
    return this.notificationRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: 200,
    });
  }

  async markRead(userId: string, notificationId: string): Promise<NotificationEntity> {
    const notification = await this.notificationRepository.findOne({
      where: {
        id: notificationId,
        userId,
      },
    });

    if (!notification) {
      throw new NotFoundException({
        message: 'Notification not found.',
        errorCode: 'NOTIFICATION_NOT_FOUND',
        suggestedAction: 'Refresh notifications and retry.',
      });
    }

    notification.readAt = new Date();
    return this.notificationRepository.save(notification);
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const result = await this.notificationRepository.update(
      {
        userId,
        readAt: IsNull(),
      },
      {
        readAt: new Date(),
      },
    );

    return { updated: result.affected ?? 0 };
  }

  async delete(userId: string, notificationId: string): Promise<void> {
    const result = await this.notificationRepository.delete({
      id: notificationId,
      userId,
    });

    if ((result.affected ?? 0) === 0) {
      throw new NotFoundException({
        message: 'Notification not found.',
        errorCode: 'NOTIFICATION_NOT_FOUND',
        suggestedAction: 'Refresh notifications and retry.',
      });
    }
  }

  private getCategory(type: string): 'security' | 'sharing' | 'jobs' | 'comments' {
    if (type.startsWith('security.') || type.includes('login') || type.includes('session')) {
      return 'security';
    }
    if (type.startsWith('share') || type.includes('share')) {
      return 'sharing';
    }
    if (type.startsWith('comment') || type.includes('comment') || type.startsWith('issue') || type.includes('issue')) {
      return 'comments';
    }
    return 'jobs';
  }

  private getNotificationSettings(
    preferences: Record<string, unknown> | undefined,
    category: string,
  ): { inApp: boolean; email: boolean } {
    const settings = preferences?.notificationSettings;
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
      return { inApp: true, email: true };
    }

    const categorySettings = (settings as Record<string, unknown>)[category];
    if (!categorySettings || typeof categorySettings !== 'object' || Array.isArray(categorySettings)) {
      return { inApp: true, email: true };
    }

    const channels = categorySettings as Record<string, unknown>;
    return {
      inApp: channels.inApp !== false,
      email: channels.email !== false,
    };
  }

  private async updateDeliveryMetadata(
    notification: NotificationEntity,
    channel: 'email' | 'realtime',
    status: 'sent' | 'queued' | 'emitted' | 'failed',
    error?: unknown,
  ): Promise<void> {
    const delivery = notification.data.delivery;
    const currentDelivery =
      delivery && typeof delivery === 'object' && !Array.isArray(delivery)
        ? delivery as Record<string, unknown>
        : {};
    notification.data = {
      ...notification.data,
      delivery: {
        ...currentDelivery,
        [channel]: {
          status,
          at: new Date().toISOString(),
          error: error ? this.toErrorMessage(error).slice(0, 500) : undefined,
        },
      },
    };

      // Merge only this channel so realtime and the email worker cannot replace
      // each other's delivery result. A late enqueue must not undo SENT.
      await this.notificationRepository.query(`UPDATE notifications
        SET data=jsonb_set(COALESCE(data,'{}'::jsonb),'{delivery}',COALESCE(data->'delivery','{}'::jsonb)||jsonb_build_object($2::text,$3::jsonb),true)
        WHERE id=$1 AND NOT ($2='email' AND $4='queued' AND COALESCE(data->'delivery'->'email'->>'status','')='sent')`,
        [notification.id, channel, JSON.stringify((notification.data.delivery as Record<string, unknown>)[channel]), status]).catch((metadataError: unknown) => {
      this.logger.warn(`Failed to persist notification delivery metadata: ${this.toErrorMessage(metadataError)}`);
    });
  }

  private formatDeliveryError(channel: string, input: CreateNotificationDto, error: unknown): string {
    return `Notification ${channel} delivery failed for user ${input.userId}, type ${input.type}: ${this.toErrorMessage(error)}`;
  }

  private toErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'unknown error';
  }
}
