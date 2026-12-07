import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { AddWorkspaceMemberDto } from './dto-add-member';
import { CreateWorkspaceDto } from './dto-create-workspace';
import { UpdateMemberRoleDto } from './dto-update-member-role';
import { UpdateWorkspaceSettingsDto } from './dto-update-workspace-settings';
import { WorkspacesService } from './workspaces.service';
import { UpsertWorkspaceCustomRoleDto } from './dto-custom-role';

@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @Post()
  async create(
    @CurrentUser() user: { id: string; roles: string[] },
    @Body() body: CreateWorkspaceDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.workspacesService.create(user, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get()
  async list(
    @CurrentUser() user: { id: string },
    @Query() query: Record<string, string | undefined>,
  ): Promise<unknown> {
    return this.workspacesService.listForUser(user.id, query);
  }

  @Get('summary')
  async summary(@CurrentUser() user: { id: string }): Promise<unknown> {
    return this.workspacesService.summaryForUser(user.id);
  }

  @Get('mine')
  async mine(@CurrentUser() user: { id: string }): Promise<unknown> {
    return this.workspacesService.listForUser(user.id);
  }

  @Get(':workspaceId')
  @RequirePermissions(Permission.VIEW)
  async byId(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
  ): Promise<unknown> {
    return this.workspacesService.getDetailsForUser(user.id, workspaceId);
  }

  @Get(':workspaceId/storage')
  @RequirePermissions(Permission.VIEW)
  async storage(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
  ): Promise<unknown> {
    return this.workspacesService.storageDetail(user.id, workspaceId);
  }

  @Get(':workspaceId/permissions')
  @RequirePermissions(Permission.VIEW)
  async permissions(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
  ): Promise<unknown> {
    return this.workspacesService.permissionsForUser(user.id, workspaceId);
  }

  @Get(':workspaceId/audit-log')
  @RequirePermissions(Permission.AUDIT_LOG)
  async auditLog(@Param('workspaceId') workspaceId: string): Promise<unknown> {
    return this.workspacesService.auditLog(workspaceId);
  }

  @Patch(':workspaceId')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async patch(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Body() body: UpdateWorkspaceSettingsDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.workspacesService.updateSettings(user, workspaceId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':workspaceId/settings')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async patchSettings(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Body() body: UpdateWorkspaceSettingsDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.workspacesService.updateSettings(user, workspaceId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':workspaceId/quota')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async updateQuota(
    @CurrentUser() user: { id: string; roles?: string[] },
    @Param('workspaceId') workspaceId: string,
    @Body() body: { quotaLimitBytes?: number | null },
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.workspacesService.updateQuotaLimit(user, workspaceId, body.quotaLimitBytes ?? null, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post(':workspaceId/archive')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async archive(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.workspacesService.archive(user, workspaceId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post(':workspaceId/leave')
  @RequirePermissions(Permission.VIEW)
  async leave(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<{ ok: true }> {
    await this.workspacesService.leaveWorkspace(user, workspaceId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return { ok: true };
  }

  @Delete(':workspaceId')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async deleteWorkspace(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<{ ok: true }> {
    await this.workspacesService.deleteWorkspace(user, workspaceId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return { ok: true };
  }

  @Get(':workspaceId/members')
  @RequirePermissions(Permission.VIEW)
  async members(@Param('workspaceId') workspaceId: string): Promise<unknown> {
    return this.workspacesService.listMembers(workspaceId);
  }

  @Post(':workspaceId/members/invite')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async inviteMember(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Body() body: AddWorkspaceMemberDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.workspacesService.addMember(user, workspaceId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post(':workspaceId/members')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async addMember(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Body() body: AddWorkspaceMemberDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.workspacesService.addMember(user, workspaceId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get(':workspaceId/custom-roles')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async customRoles(@Param('workspaceId') workspaceId: string): Promise<unknown> {
    return this.workspacesService.listCustomRoles(workspaceId);
  }

  @Get(':workspaceId/export')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async exportWorkspace(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.workspacesService.exportWorkspace(user, workspaceId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('restore')
  async restoreWorkspace(
    @CurrentUser() user: { id: string; roles: string[] },
    @Body() body: Parameters<WorkspacesService['restoreWorkspaceManifest']>[1],
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.workspacesService.restoreWorkspaceManifest(user, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post(':workspaceId/custom-roles')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async createCustomRole(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Body() body: UpsertWorkspaceCustomRoleDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.workspacesService.createCustomRole(user, workspaceId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':workspaceId/custom-roles/:roleId')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async updateCustomRole(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Param('roleId') roleId: string,
    @Body() body: UpsertWorkspaceCustomRoleDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.workspacesService.updateCustomRole(user, workspaceId, roleId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Delete(':workspaceId/custom-roles/:roleId')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async deleteCustomRole(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Param('roleId') roleId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<{ ok: true }> {
    await this.workspacesService.deleteCustomRole(user, workspaceId, roleId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return { ok: true };
  }

  @Patch(':workspaceId/members/:memberId')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async updateMemberRole(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Param('memberId') memberId: string,
    @Body() body: UpdateMemberRoleDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.workspacesService.updateMemberRole(user, workspaceId, memberId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Delete(':workspaceId/members/:memberId')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async removeMember(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Param('memberId') memberId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<{ ok: true }> {
    await this.workspacesService.removeMember(user, workspaceId, memberId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return { ok: true };
  }
}
