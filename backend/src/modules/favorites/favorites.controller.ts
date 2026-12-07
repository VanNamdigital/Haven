import { Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { FavoritesService } from './favorites.service';

@Controller('favorites')
export class FavoritesController {
  constructor(private readonly favoritesService: FavoritesService) {}

  @Get('me')
  async list(@CurrentUser() user: { id: string }, @Query('workspaceId') workspaceId: string): Promise<unknown> {
    return this.favoritesService.list(user.id, workspaceId);
  }

  @Post(':fileId')
  @RequirePermissions(Permission.VIEW)
  async add(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query('workspaceId') workspaceId: string,
  ): Promise<unknown> {
    return this.favoritesService.add(user.id, fileId, workspaceId);
  }

  @Delete(':fileId')
  @RequirePermissions(Permission.VIEW)
  async remove(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
  ): Promise<{ ok: true }> {
    await this.favoritesService.remove(user.id, fileId);
    return { ok: true };
  }
}
