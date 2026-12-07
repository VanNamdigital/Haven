import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationEntity } from '@entities/notification.entity';
import { UserEntity } from '@entities/user.entity';
import { EmailModule } from '@modules/email/email.module';
import { WsModule } from '@modules/ws/ws.module';
import { NotificationsServiceDeliveryAdapter } from '@platform/adapters/notifications-service-delivery.adapter';
import { NOTIFICATION_DELIVERY_PORT } from '@platform/ports';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [TypeOrmModule.forFeature([NotificationEntity, UserEntity]), EmailModule, forwardRef(() => WsModule)],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationsServiceDeliveryAdapter,
    {
      provide: NOTIFICATION_DELIVERY_PORT,
      useExisting: NotificationsServiceDeliveryAdapter,
    },
  ],
  exports: [NotificationsService, NOTIFICATION_DELIVERY_PORT],
})
export class NotificationsModule {}
