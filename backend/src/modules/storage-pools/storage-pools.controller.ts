import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { StoragePoolsService } from './storage-pools.service';

@Controller('storage-pools')
export class StoragePoolsController {
  constructor(private readonly storagePoolsService: StoragePoolsService) {}

  @Get()
  async list(
    @CurrentUser() user: { id: string; roles?: string[] },
    @Query('poolType') poolType?: string,
  ): Promise<unknown> {
    return this.storagePoolsService.list(user.id, poolType, user.roles);
  }

  @Get('mine')
  async myPool(@CurrentUser() user: { id: string }): Promise<unknown> {
    return this.storagePoolsService.getPersonalQuotaOverview(user.id);
  }

  @Get(':id')
  async byId(
    @CurrentUser() user: { id: string; roles?: string[] },
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.storagePoolsService.findById(id, user.id, user.roles);
  }

  @Post()
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async create(
    @CurrentUser() user: { id: string; roles: string[] },
    @Body() body: { ownerUserId: string; quotaBytes?: number },
  ): Promise<unknown> {
    return this.storagePoolsService.createPool(user.id, body.ownerUserId, body.quotaBytes);
  }
}
