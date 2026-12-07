import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { UsersService } from './users.service';
import { UpdatePreferencesDto } from './dto-update-preferences';
import { SessionsService } from './sessions.service';
import {
  CreateAdminUserDto,
  ImportUsersDto,
  ResetUserPasswordDto,
  TransferUserOwnershipDto,
  UpdateUserQuotaDto,
  UpdateUserStatusDto,
} from './dto-admin-users';

@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly sessionsService: SessionsService,
  ) {}

  @Get('me')
  async getMe(@CurrentUser() user: { id: string }): Promise<unknown> {
    return this.usersService.findById(user.id);
  }

  @Patch('me/preferences')
  async updatePreferences(
    @CurrentUser() user: { id: string },
    @Body() body: UpdatePreferencesDto,
  ): Promise<unknown> {
    return this.usersService.updatePreferences(user.id, body.preferences);
  }

  @Get('me/sessions')
  async getSessions(@CurrentUser() user: { id: string }): Promise<unknown> {
    return this.sessionsService.getActiveSessions(user.id);
  }

  @Delete('me/sessions/:sessionId')
  async revokeSession(
    @CurrentUser() user: { id: string },
    @Param('sessionId') sessionId: string,
  ): Promise<{ ok: true }> {
    await this.sessionsService.revokeSession(user.id, sessionId);
    return { ok: true };
  }

  @Get('admin')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async adminList(@CurrentUser() user: { roles: string[] }): Promise<unknown> {
    return this.usersService.listUsers(user);
  }

  @Post('admin')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async adminCreate(
    @CurrentUser() user: { id: string; roles: string[] },
    @Body() body: CreateAdminUserDto,
  ): Promise<unknown> {
    return this.usersService.createUser(user, body);
  }

  @Post('admin/import')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async adminImport(
    @CurrentUser() user: { id: string; roles: string[] },
    @Body() body: ImportUsersDto,
  ): Promise<unknown> {
    return this.usersService.importUsers(user, body);
  }

  @Patch('admin/:userId/status')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async adminStatus(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('userId') userId: string,
    @Body() body: UpdateUserStatusDto,
  ): Promise<unknown> {
    return this.usersService.updateStatus(user, userId, body);
  }

  @Patch('admin/:userId/quota')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async adminQuota(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('userId') userId: string,
    @Body() body: UpdateUserQuotaDto,
  ): Promise<unknown> {
    return this.usersService.updateQuota(user, userId, body);
  }

  @Post('admin/:userId/transfer-ownership')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async adminTransferOwnership(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('userId') userId: string,
    @Body() body: TransferUserOwnershipDto,
  ): Promise<unknown> {
    return this.usersService.transferOwnership(user, userId, body);
  }

  @Post('admin/:userId/reset-password')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async adminResetPassword(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('userId') userId: string,
    @Body() body: ResetUserPasswordDto,
  ): Promise<unknown> {
    return this.usersService.resetPassword(user, userId, body);
  }

  @Get('admin/:userId/sessions')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async adminListSessions(
    @CurrentUser() user: { roles: string[] },
    @Param('userId') userId: string,
  ): Promise<unknown> {
    return this.usersService.listAdminSessions(user, userId);
  }

  @Delete('admin/:userId/sessions/:sessionId')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async adminRevokeSession(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('userId') userId: string,
    @Param('sessionId') sessionId: string,
  ): Promise<unknown> {
    return this.usersService.revokeAdminSession(user, userId, sessionId);
  }

  @Delete('admin/:userId/sessions')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async adminRevokeAllSessions(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('userId') userId: string,
  ): Promise<unknown> {
    return this.usersService.revokeAllAdminSessions(user, userId);
  }
}
