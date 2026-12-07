import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { CreateNotificationDto } from './dto-notification';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  async list(@CurrentUser() user: { id: string }): Promise<unknown> {
    return this.notificationsService.listForUser(user.id);
  }

  @Patch(':notificationId/read')
  async markRead(
    @CurrentUser() user: { id: string },
    @Param('notificationId') notificationId: string,
  ): Promise<unknown> {
    return this.notificationsService.markRead(user.id, notificationId);
  }

  @Patch('read-all')
  async markAllRead(@CurrentUser() user: { id: string }): Promise<unknown> {
    return this.notificationsService.markAllRead(user.id);
  }

  @Delete(':notificationId')
  async delete(
    @CurrentUser() user: { id: string },
    @Param('notificationId') notificationId: string,
  ): Promise<{ ok: true }> {
    await this.notificationsService.delete(user.id, notificationId);
    return { ok: true };
  }

  @Post('system')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async createSystemNotification(
    @Body() body: CreateNotificationDto,
  ): Promise<unknown> {
    return this.notificationsService.create(body);
  }
}
