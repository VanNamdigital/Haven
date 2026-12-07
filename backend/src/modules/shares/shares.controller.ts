import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { Public } from '@common/decorators/public.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { ShareResourceType } from '@entities/enums';
import { CreatePublicLinkDto, CreateShareDto, PublicAccessDto, UpdateShareDto } from './dto-shares';
import { SharesService } from './shares.service';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';

@Controller()
export class SharesController {
  constructor(
    private readonly sharesService: SharesService,
    private readonly workspaceAccessService: WorkspaceAccessService,
  ) {}

  @Post('shares')
  @RequireCapability('sharing')
  @RequirePermissions(Permission.SHARE)
  async createShare(
    @CurrentUser() user: { id: string },
    @Body() body: CreateShareDto,
  ): Promise<unknown> {
    const role = await this.workspaceAccessService.getRole(user.id, body.workspaceId);
    return this.sharesService.createShare({ id: user.id, workspaceRole: role }, body);
  }

  @Get('shares/resource/:resourceId')
  @RequirePermissions(Permission.SHARE)
  async listShares(
    @Param('resourceId') resourceId: string,
    @Query('workspaceId') workspaceId: string,
  ): Promise<unknown> {
    return this.sharesService.listResourceShares(workspaceId, resourceId);
  }

  @Get('shares/resource/:resourceId/effective-access')
  @RequirePermissions(Permission.SHARE)
  async effectiveAccess(
    @Param('resourceId') resourceId: string,
    @Query('workspaceId') workspaceId: string,
    @Query('resourceType') resourceType?: ShareResourceType,
  ): Promise<unknown> {
    return this.sharesService.getEffectiveAccess(workspaceId, resourceId, resourceType);
  }

  @Get('shares/me')
  async listForMe(
    @CurrentUser() user: { id: string },
    @Query('workspaceId') workspaceId?: string,
  ): Promise<unknown> {
    return this.sharesService.listForUser(user.id, workspaceId);
  }

  @Get('shares/by-me')
  async listByMe(
    @CurrentUser() user: { id: string },
    @Query('workspaceId') workspaceId?: string,
  ): Promise<unknown> {
    return this.sharesService.listByUser(user.id, workspaceId);
  }

  @Delete('shares/:shareId')
  @RequireCapability('sharing')
  @RequirePermissions(Permission.SHARE)
  async revokeShare(
    @CurrentUser() user: { id: string },
    @Param('shareId') shareId: string,
  ): Promise<{ ok: true }> {
    await this.sharesService.revokeShare(user, shareId);
    return { ok: true };
  }

  @Patch('shares/:shareId')
  @RequireCapability('sharing')
  @RequirePermissions(Permission.SHARE)
  async updateShare(
    @CurrentUser() user: { id: string },
    @Param('shareId') shareId: string,
    @Body() body: UpdateShareDto,
  ): Promise<unknown> {
    const workspaceId = await this.workspaceAccessService.getWorkspaceIdForShare(shareId);
    const role = workspaceId ? await this.workspaceAccessService.getRole(user.id, workspaceId) : null;
    return this.sharesService.updateShare({ id: user.id, workspaceRole: role }, shareId, body);
  }

  @Post('shares/public')
  @RequireCapability('sharing')
  @RequirePermissions(Permission.SHARE)
  async createPublic(
    @CurrentUser() user: { id: string },
    @Body() body: CreatePublicLinkDto,
  ): Promise<unknown> {
    return this.sharesService.createPublicLink(user, body);
  }

  @Get('shares/public/resource/:resourceId')
  @RequirePermissions(Permission.SHARE)
  async listPublic(
    @Param('resourceId') resourceId: string,
    @Query('workspaceId') workspaceId: string,
  ): Promise<unknown> {
    return this.sharesService.listPublicLinks(workspaceId, resourceId);
  }

  @Delete('shares/public/:linkId')
  @RequireCapability('sharing')
  @RequirePermissions(Permission.SHARE)
  async revokePublic(
    @CurrentUser() user: { id: string },
    @Param('linkId') linkId: string,
  ): Promise<{ ok: true }> {
    await this.sharesService.revokePublicLink(user, linkId);
    return { ok: true };
  }

  @Public()
  @Post('public/:token')
  async accessPublic(
    @Param('token') token: string,
    @Body() body: PublicAccessDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    return this.sharesService.accessPublicLink(token, body);
  }

  @Public()
  @Post('public/:token/download')
  async downloadPublic(
    @Param('token') token: string,
    @Body() body: PublicAccessDto,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.sharesService.downloadPublicLink(token, body);

    response.setHeader('Content-Type', file.mimeType);
    response.setHeader('Content-Length', file.sizeBytes);
    response.setHeader('Content-Disposition', file.contentDisposition);
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.end(file.buffer);
  }
}
