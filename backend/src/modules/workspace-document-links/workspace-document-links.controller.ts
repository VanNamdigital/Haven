import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { CreateWorkspaceDocumentLinkDto } from './dto-workspace-document-links';
import { WorkspaceDocumentLinksService } from './workspace-document-links.service';

@Controller('workspace-document-links')
export class WorkspaceDocumentLinksController {
  constructor(
    private readonly documentLinksService: WorkspaceDocumentLinksService,
  ) {}

  @Get()
  @RequirePermissions(Permission.VIEW)
  async list(
    @CurrentUser() user: { id: string },
    @Query('workspaceId') workspaceId: string,
  ): Promise<unknown> {
    return this.documentLinksService.listForSource(user, workspaceId, 'workspace', workspaceId);
  }

  @Post()
  @RequirePermissions(Permission.EDIT)
  async create(
    @CurrentUser() user: { id: string },
    @Body() body: CreateWorkspaceDocumentLinkDto & { workspaceId: string },
  ): Promise<unknown> {
    return this.documentLinksService.createForSource(user, {
      workspaceId: body.workspaceId,
      sourceType: 'workspace',
      sourceId: body.workspaceId,
      fileId: body.fileId,
      fileVersionId: body.fileVersionId,
      linkType: body.linkType ?? 'reference',
      label: body.label,
      metadataJson: body.metadataJson,
    });
  }

  @Delete(':linkId')
  @RequirePermissions(Permission.EDIT)
  async delete(
    @CurrentUser() user: { id: string },
    @Query('workspaceId') workspaceId: string,
    @Param('linkId') linkId: string,
  ): Promise<void> {
    return this.documentLinksService.deleteFromSource(user, workspaceId, 'workspace', workspaceId, linkId);
  }
}
