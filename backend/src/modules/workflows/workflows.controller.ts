import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import {
  CreateWorkflowTemplateDto,
  DelegateWorkflowDto,
  StartWorkflowDto,
  UpdateWorkflowTemplateDto,
  WorkflowActionDto,
  WorkflowInstanceQueryDto,
  WorkflowTemplateQueryDto,
} from './dto-workflows';
import { CreateWorkspaceDocumentLinkDto } from '@modules/workspace-document-links/dto-workspace-document-links';
import { WorkflowsService } from './workflows.service';

@Controller()
export class WorkflowsController {
  constructor(private readonly workflowsService: WorkflowsService) {}

  @Get('workflow-templates')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.VIEW)
  listTemplates(@CurrentUser() user: { id: string }, @Query() query: WorkflowTemplateQueryDto): Promise<unknown> {
    return this.workflowsService.listTemplates(user, query);
  }

  @Post('workflow-templates')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.WORKFLOW_MANAGE)
  createTemplate(@CurrentUser() user: { id: string }, @Body() body: CreateWorkflowTemplateDto): Promise<unknown> {
    return this.workflowsService.createTemplate(user, body);
  }

  @Get('workflow-templates/:templateId')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.VIEW)
  getTemplate(@CurrentUser() user: { id: string }, @Param('templateId') templateId: string): Promise<unknown> {
    return this.workflowsService.getTemplate(user, templateId);
  }

  @Put('workflow-templates/:templateId')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.WORKFLOW_MANAGE)
  updateTemplate(
    @CurrentUser() user: { id: string },
    @Param('templateId') templateId: string,
    @Body() body: UpdateWorkflowTemplateDto,
  ): Promise<unknown> {
    return this.workflowsService.updateTemplate(user, templateId, body);
  }

  @Delete('workflow-templates/:templateId')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.WORKFLOW_MANAGE)
  deleteTemplate(@CurrentUser() user: { id: string }, @Param('templateId') templateId: string): Promise<void> {
    return this.workflowsService.deleteTemplate(user, templateId);
  }

  @Post('files/:fileVersionId/workflows/start')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.EDIT)
  startWorkflow(
    @CurrentUser() user: { id: string },
    @Param('fileVersionId') fileVersionId: string,
    @Body() body: StartWorkflowDto,
  ): Promise<unknown> {
    return this.workflowsService.startWorkflow(user, fileVersionId, body);
  }

  @Get('workflow-instances')
  @RequirePermissions(Permission.VIEW)
  listInstances(@CurrentUser() user: { id: string }, @Query() query: WorkflowInstanceQueryDto): Promise<unknown> {
    return this.workflowsService.listInstances(user, query);
  }

  @Get('workflow-instances/:instanceId')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.VIEW)
  getInstance(@CurrentUser() user: { id: string }, @Param('instanceId') instanceId: string): Promise<unknown> {
    return this.workflowsService.getInstance(user, instanceId);
  }

  @Get('workflow-instances/:instanceId/document-links')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.VIEW)
  listDocumentLinks(@CurrentUser() user: { id: string }, @Param('instanceId') instanceId: string): Promise<unknown> {
    return this.workflowsService.listDocumentLinks(user, instanceId);
  }

  @Post('workflow-instances/:instanceId/document-links')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.EDIT)
  addDocumentLink(
    @CurrentUser() user: { id: string },
    @Param('instanceId') instanceId: string,
    @Body() body: CreateWorkspaceDocumentLinkDto,
  ): Promise<unknown> {
    return this.workflowsService.addDocumentLink(user, instanceId, body);
  }

  @Delete('workflow-instances/:instanceId/document-links/:linkId')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.EDIT)
  deleteDocumentLink(
    @CurrentUser() user: { id: string },
    @Param('instanceId') instanceId: string,
    @Param('linkId') linkId: string,
  ): Promise<void> {
    return this.workflowsService.deleteDocumentLink(user, instanceId, linkId);
  }

  @Post('workflow-instances/:instanceId/approve')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.VIEW)
  approve(
    @CurrentUser() user: { id: string },
    @Param('instanceId') instanceId: string,
    @Body() body: WorkflowActionDto,
  ): Promise<unknown> {
    return this.workflowsService.approve(user, instanceId, body);
  }

  @Post('workflow-instances/:instanceId/reject')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.VIEW)
  reject(
    @CurrentUser() user: { id: string },
    @Param('instanceId') instanceId: string,
    @Body() body: WorkflowActionDto,
  ): Promise<unknown> {
    return this.workflowsService.reject(user, instanceId, body);
  }

  @Post('workflow-instances/:instanceId/request-changes')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.VIEW)
  requestChanges(
    @CurrentUser() user: { id: string },
    @Param('instanceId') instanceId: string,
    @Body() body: WorkflowActionDto,
  ): Promise<unknown> {
    return this.workflowsService.requestChanges(user, instanceId, body);
  }

  @Post('workflow-instances/:instanceId/cancel')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.VIEW)
  cancel(
    @CurrentUser() user: { id: string },
    @Param('instanceId') instanceId: string,
    @Body() body: WorkflowActionDto,
  ): Promise<unknown> {
    return this.workflowsService.cancel(user, instanceId, body);
  }

  @Post('workflow-instances/:instanceId/resubmit')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.VIEW)
  resubmit(
    @CurrentUser() user: { id: string },
    @Param('instanceId') instanceId: string,
    @Body() body: WorkflowActionDto,
  ): Promise<unknown> {
    return this.workflowsService.resubmit(user, instanceId, body);
  }

  @Post('workflow-instances/:instanceId/remind')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.VIEW)
  remind(
    @CurrentUser() user: { id: string },
    @Param('instanceId') instanceId: string,
    @Body() body: WorkflowActionDto,
  ): Promise<unknown> {
    return this.workflowsService.remind(user, instanceId, body);
  }

  @Post('workflow-instances/:instanceId/delegate')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.VIEW)
  delegate(
    @CurrentUser() user: { id: string },
    @Param('instanceId') instanceId: string,
    @Body() body: DelegateWorkflowDto,
  ): Promise<unknown> {
    return this.workflowsService.delegate(user, instanceId, body);
  }
}
