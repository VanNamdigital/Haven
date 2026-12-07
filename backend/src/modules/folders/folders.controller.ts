import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { CopyFolderDto, CreateFolderDto, MoveFolderDto, RenameFolderDto } from './dto-folder';
import { FoldersService } from './folders.service';
import { RequireCapability } from '@common/decorators/capability.decorator';

@Controller('workspaces/:workspaceId/folders')
@RequireCapability('files')
export class FoldersController {
  constructor(private readonly foldersService: FoldersService) {}

  @Get()
  @RequirePermissions(Permission.VIEW)
  async list(
    @Param('workspaceId') workspaceId: string,
    @Query('parentId') parentId?: string,
  ): Promise<unknown> {
    return this.foldersService.list(workspaceId, parentId);
  }

  @Get('trash')
  @RequirePermissions(Permission.VIEW)
  async trash(@Param('workspaceId') workspaceId: string): Promise<unknown> {
    return this.foldersService.listTrash(workspaceId);
  }

  @Get(':folderId/path')
  @RequirePermissions(Permission.VIEW)
  async path(
    @Param('workspaceId') workspaceId: string,
    @Param('folderId') folderId: string,
  ): Promise<unknown> {
    return this.foldersService.getFolderPath(workspaceId, folderId);
  }

  @Post()
  @RequirePermissions(Permission.UPLOAD)
  async create(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Body() body: CreateFolderDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.foldersService.create(user, workspaceId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':folderId/rename')
  @RequirePermissions(Permission.EDIT)
  async rename(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Param('folderId') folderId: string,
    @Body() body: RenameFolderDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.foldersService.rename(user, workspaceId, folderId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':folderId/move')
  @RequirePermissions(Permission.EDIT)
  async move(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Param('folderId') folderId: string,
    @Body() body: MoveFolderDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.foldersService.move(user, workspaceId, folderId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post(':folderId/copy')
  @RequirePermissions(Permission.EDIT)
  async copy(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Param('folderId') folderId: string,
    @Body() body: CopyFolderDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.foldersService.copy(user, workspaceId, folderId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Delete(':folderId')
  @RequirePermissions(Permission.DELETE)
  async remove(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Param('folderId') folderId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<{ ok: true }> {
    await this.foldersService.softDelete(user, workspaceId, folderId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return { ok: true };
  }

  @Post(':folderId/restore')
  @RequirePermissions(Permission.EDIT)
  async restore(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Param('folderId') folderId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<{ ok: true }> {
    await this.foldersService.restore(user, workspaceId, folderId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return { ok: true };
  }
}
