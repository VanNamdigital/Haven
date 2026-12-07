import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import {
  CreateIssueAttachmentDto,
  CreateFileCommentDto,
  CreateIssueDto,
  CreateIssueMentionDto,
  CreateIssueMessageDto,
  IssueListQueryDto,
  UpdateIssueDto,
  UpdateIssueMessageDto,
} from './dto-issues';
import { IssuesService } from './issues.service';

@Controller()
export class IssuesController {
  constructor(private readonly issuesService: IssuesService) {}

  @Get('workspaces/:workspaceId/issues')
  @RequireCapability('issues')
  @RequirePermissions(Permission.ISSUE_MANAGE)
  listWorkspaceIssues(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Query() query: IssueListQueryDto,
  ): Promise<unknown> {
    return this.issuesService.listWorkspaceIssues(user, workspaceId, query);
  }

  @Get('issues/:issueId')
  @RequireCapability('issues')
  @RequirePermissions(Permission.VIEW)
  getIssue(@CurrentUser() user: { id: string }, @Param('issueId') issueId: string): Promise<unknown> {
    return this.issuesService.getIssue(user, issueId);
  }

  @Post('issues')
  @RequireCapability('issues')
  @RequirePermissions(Permission.ISSUE_MANAGE)
  createIssue(@CurrentUser() user: { id: string }, @Body() body: CreateIssueDto): Promise<unknown> {
    return this.issuesService.createIssue(user, body);
  }

  @Patch('issues/:issueId')
  @RequireCapability('issues')
  @RequirePermissions(Permission.VIEW)
  updateIssue(
    @CurrentUser() user: { id: string },
    @Param('issueId') issueId: string,
    @Body() body: UpdateIssueDto,
  ): Promise<unknown> {
    return this.issuesService.updateIssue(user, issueId, body);
  }

  @Delete('issues/:issueId')
  @RequireCapability('issues')
  @RequirePermissions(Permission.DELETE)
  deleteIssue(@CurrentUser() user: { id: string }, @Param('issueId') issueId: string): Promise<void> {
    return this.issuesService.deleteIssue(user, issueId);
  }

  @Get('issues/:issueId/messages')
  @RequireCapability('issues')
  @RequirePermissions(Permission.VIEW)
  listMessages(@CurrentUser() user: { id: string }, @Param('issueId') issueId: string): Promise<unknown> {
    return this.issuesService.listMessages(user, issueId);
  }

  @Post('issues/:issueId/messages')
  @RequireCapability('issues')
  @RequirePermissions(Permission.COMMENT)
  createMessage(
    @CurrentUser() user: { id: string },
    @Param('issueId') issueId: string,
    @Body() body: CreateIssueMessageDto,
  ): Promise<unknown> {
    return this.issuesService.createMessage(user, issueId, body);
  }

  @Patch('issue-messages/:messageId')
  @RequireCapability('issues')
  @RequirePermissions(Permission.VIEW)
  updateMessage(
    @CurrentUser() user: { id: string },
    @Param('messageId') messageId: string,
    @Body() body: UpdateIssueMessageDto,
  ): Promise<unknown> {
    return this.issuesService.updateMessage(user, messageId, body);
  }

  @Delete('issue-messages/:messageId')
  @RequireCapability('issues')
  @RequirePermissions(Permission.VIEW)
  deleteMessage(@CurrentUser() user: { id: string }, @Param('messageId') messageId: string): Promise<void> {
    return this.issuesService.deleteMessage(user, messageId);
  }

  @Post('issues/:issueId/attachments')
  @RequireCapability('issues')
  @RequirePermissions(Permission.COMMENT)
  addAttachment(
    @CurrentUser() user: { id: string },
    @Param('issueId') issueId: string,
    @Body() body: CreateIssueAttachmentDto,
  ): Promise<unknown> {
    return this.issuesService.addAttachment(user, issueId, body);
  }

  @Delete('issue-attachments/:attachmentId')
  @RequireCapability('issues')
  @RequirePermissions(Permission.EDIT)
  deleteAttachment(
    @CurrentUser() user: { id: string },
    @Param('attachmentId') attachmentId: string,
  ): Promise<void> {
    return this.issuesService.deleteAttachment(user, attachmentId);
  }

  @Post('issues/:issueId/mentions')
  @RequireCapability('issues')
  @RequirePermissions(Permission.COMMENT)
  addMention(
    @CurrentUser() user: { id: string },
    @Param('issueId') issueId: string,
    @Body() body: CreateIssueMentionDto,
  ): Promise<unknown> {
    return this.issuesService.addMention(user, issueId, body);
  }

  @Get('files/:fileId/issues')
  @RequireCapability('issues')
  @RequirePermissions(Permission.VIEW)
  listFileIssues(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query() query: IssueListQueryDto,
  ): Promise<unknown> {
    return this.issuesService.listFileIssues(user, fileId, query);
  }

  @Get('files/:fileId/comments')
  @RequireCapability('issues')
  @RequirePermissions(Permission.VIEW)
  getFileComments(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
  ): Promise<unknown> {
    return this.issuesService.getFileComments(user, fileId);
  }

  @Post('files/:fileId/comments')
  @RequireCapability('issues')
  @RequirePermissions(Permission.COMMENT)
  createFileComment(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Body() body: CreateFileCommentDto,
  ): Promise<unknown> {
    return this.issuesService.createFileComment(user, fileId, body);
  }

  @Get('folders/:folderId/issues')
  @RequireCapability('issues')
  @RequirePermissions(Permission.VIEW)
  listFolderIssues(
    @CurrentUser() user: { id: string },
    @Param('folderId') folderId: string,
    @Query() query: IssueListQueryDto,
  ): Promise<unknown> {
    return this.issuesService.listFolderIssues(user, folderId, query);
  }

  @Get('models/:modelId/issues')
  @RequirePermissions(Permission.VIEW)
  listModelIssues(
    @CurrentUser() user: { id: string },
    @Param('modelId') modelId: string,
    @Query() query: IssueListQueryDto,
  ): Promise<unknown> {
    return this.issuesService.listModelIssues(user, modelId, query);
  }
}
