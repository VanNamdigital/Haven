import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common'
import { Response } from 'express'
import { CurrentUser } from '@common/decorators/current-user.decorator'
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator'
import { AdminRoleGuard } from '@common/guards/admin-role.guard'
import { AdminGovernanceService } from './admin-governance.service'
import { DrReportsService } from './dr-reports.service'
import { AdminUserService } from './admin-user.service'
import { AdminWorkspaceService } from './admin-workspace.service'
import { AdminQuotaService } from './admin-quota.service'
import { AdminPolicyService } from './admin-policy.service'
import { AdminAntivirusService } from './admin-antivirus.service'
import { AuditService } from '@modules/audit/audit.service'
import {
  ApproveSpecialAccessRequestDto,
  CreateSpecialAccessRequestDto,
  ListSpecialAccessRequestsDto,
  RevokeSpecialAccessRequestDto,
} from './dto-special-access'
import {
  AdminUserListDto,
  AdminSetUserQuotaDto,
  AdminTransferUserDataDto,
  AdminWorkspaceListDto,
  AdminTransferWorkspaceOwnerDto,
  AdminSharingPolicyDto,
  AdminSecurityPolicyDto,
  AdminUpdateUserStatusDto,
} from './dto-admin'
import {
  AuditQueryDto,
} from '@modules/audit/audit-query.dto'

@Controller('admin')
@UseGuards(AdminRoleGuard)
export class AdminController {
  constructor(
    private readonly governanceService: AdminGovernanceService,
    private readonly drReportsService: DrReportsService,
    private readonly adminUserService: AdminUserService,
    private readonly adminWorkspaceService: AdminWorkspaceService,
    private readonly adminQuotaService: AdminQuotaService,
    private readonly adminPolicyService: AdminPolicyService,
    private readonly adminAntivirusService: AdminAntivirusService,
    private readonly auditService: AuditService,
  ) {}

  // ── Special Access Requests ──

  @Post('special-access-requests')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async createSpecialAccessRequest(
    @CurrentUser() user: { id: string; roles: string[] },
    @Body() body: CreateSpecialAccessRequestDto,
  ): Promise<unknown> {
    return this.governanceService.createRequest(user, body)
  }

  @Get('special-access-requests')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async listSpecialAccessRequests(
    @CurrentUser() user: { roles: string[] },
    @Query() query: ListSpecialAccessRequestsDto,
  ): Promise<unknown> {
    return this.governanceService.listRequests(user, query)
  }

  @Post('special-access-requests/:id/approve')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async approveSpecialAccessRequest(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('id') id: string,
    @Body() body: ApproveSpecialAccessRequestDto,
  ): Promise<unknown> {
    return this.governanceService.approveRequest(user, id, body)
  }

  @Post('special-access-requests/:id/revoke')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async revokeSpecialAccessRequest(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('id') id: string,
    @Body() body: RevokeSpecialAccessRequestDto,
  ): Promise<unknown> {
    return this.governanceService.revokeRequest(user, id, body)
  }

  // ── DR Reports ──

  @Get('dr-reports')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async drReports(@CurrentUser() user: { roles: string[] }): Promise<unknown> {
    this.governanceService.assertCanManage(user)
    return this.drReportsService.listReports()
  }

  // ── Admin User Management ──

  @Get('users')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async listUsers(
    @CurrentUser() user: { id: string; roles: string[] },
    @Query() query: AdminUserListDto,
  ): Promise<unknown> {
    return this.adminUserService.listUsers(user, query)
  }

  @Get('users/:id')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async getUserDetail(
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.adminUserService.getUserDetail(id)
  }

  @Patch('users/:id/status')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async updateUserStatus(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('id') id: string,
    @Body() body: AdminUpdateUserStatusDto,
  ): Promise<unknown> {
    return this.adminUserService.updateUserStatus(user, id, body.status)
  }

  @Patch('users/:id/quota')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async setUserQuota(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('id') id: string,
    @Body() body: AdminSetUserQuotaDto,
  ): Promise<unknown> {
    return this.adminUserService.setUserQuota(user, id, body)
  }

  @Get('users/:id/sessions')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async getAdminUserSessions(
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.adminUserService.getUserSessions(id)
  }

  @Post('users/:id/sessions/revoke')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async revokeAdminUserSessions(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.adminUserService.revokeUserSessions(user, id)
  }

  @Post('users/:id/transfer-data')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async transferUserData(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('id') id: string,
    @Body() body: AdminTransferUserDataDto,
  ): Promise<unknown> {
    return this.adminUserService.transferUserData(user, id, body)
  }

  // ── Admin Workspace Management ──

  @Get('workspaces')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async listWorkspaces(
    @CurrentUser() user: { id: string; roles: string[] },
    @Query() query: AdminWorkspaceListDto,
  ): Promise<unknown> {
    return this.adminWorkspaceService.listWorkspaces(user, query)
  }

  @Get('workspaces/:id')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async getWorkspaceDetail(
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.adminWorkspaceService.getWorkspaceDetail(id)
  }

  @Post('workspaces/:id/archive')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async archiveWorkspace(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.adminWorkspaceService.archiveWorkspace(user, id)
  }

  @Post('workspaces/:id/restore')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async restoreWorkspace(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.adminWorkspaceService.restoreWorkspace(user, id)
  }

  @Post('workspaces/:id/transfer-owner')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async transferWorkspaceOwner(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('id') id: string,
    @Body() body: AdminTransferWorkspaceOwnerDto,
  ): Promise<unknown> {
    return this.adminWorkspaceService.transferWorkspaceOwner(user, id, body)
  }

  @Delete('workspaces/:id')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async deleteWorkspace(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.adminWorkspaceService.deleteWorkspace(user, id)
  }

  // ── Admin Quota Management ──

  @Get('quotas/system')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async getSystemStats(): Promise<unknown> {
    return this.adminQuotaService.getSystemStats()
  }

  @Get('quotas/defaults')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async getQuotaDefaults(): Promise<unknown> {
    return this.adminQuotaService.getQuotaDefaults()
  }

  @Patch('quotas/defaults')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async setQuotaDefaults(
    @CurrentUser() user: { id: string; roles: string[] },
    @Body() body: Record<string, number>,
  ): Promise<unknown> {
    return this.adminQuotaService.setQuotaDefaults(user, body)
  }

  @Get('quotas/users/:id')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async getUserQuotaUsage(
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.adminQuotaService.getUserQuotaUsage(id)
  }

  @Get('quotas/workspaces/:id')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async getWorkspaceQuotaUsage(
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.adminQuotaService.getWorkspaceQuotaUsage(id)
  }

  // ── Admin Policy Management ──

  @Get('policies/sharing')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async getSharingPolicy(): Promise<unknown> {
    return this.adminPolicyService.getSharingPolicy()
  }

  @Patch('policies/sharing')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async updateSharingPolicy(
    @CurrentUser() user: { id: string; roles: string[] },
    @Body() body: AdminSharingPolicyDto,
  ): Promise<unknown> {
    return this.adminPolicyService.updateSharingPolicy(user, body)
  }

  @Get('policies/security')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async getSecurityPolicy(): Promise<unknown> {
    return this.adminPolicyService.getSecurityPolicy()
  }

  @Patch('policies/security')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async updateSecurityPolicy(
    @CurrentUser() user: { id: string; roles: string[] },
    @Body() body: AdminSecurityPolicyDto,
  ): Promise<unknown> {
    return this.adminPolicyService.updateSecurityPolicy(user, body)
  }

  // ── Antivirus / Quarantine ──

  @Get('antivirus/storage-transfers')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async listScanStorageTransfers(@CurrentUser() user: { roles: string[] }): Promise<unknown> {
    return this.adminAntivirusService.listStorageTransfers(user)
  }

  @Get('antivirus/quarantine')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async listQuarantine(
    @Query('workspaceId') workspaceId?: string,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number,
  ): Promise<unknown> {
    return this.adminAntivirusService.listQuarantinedFiles({ workspaceId, limit, offset })
  }

  @Post('antivirus/rescan/:fileId')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async triggerRescan(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('fileId') fileId: string,
  ): Promise<unknown> {
    return this.adminAntivirusService.requestRescan(user, fileId)
  }

  @Delete('antivirus/quarantine/:fileId')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async deleteFromQuarantine(
    @CurrentUser() user: { id: string; roles: string[] },
    @Param('fileId') fileId: string,
  ): Promise<unknown> {
    return this.adminAntivirusService.deleteQuarantinedFile(user, fileId)
  }

  @Get('antivirus/stats')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async getAntivirusStats(): Promise<unknown> {
    return this.adminAntivirusService.getScanStats()
  }

  // ── Admin Audit ──

  @Get('audit-logs')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async listAuditLogs(@Query() query: AuditQueryDto): Promise<unknown> {
    return this.auditService.query(query)
  }

  @Get('audit/export')
  @RequirePermissions(Permission.ADMIN_MANAGE)
  async exportAuditLogs(
    @Query() query: AuditQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const csv = await this.auditService.export(query)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="audit-export.csv"')
    res.status(200)
    res.send(csv)
  }
}
