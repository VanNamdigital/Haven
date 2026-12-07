import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('tasks/summary')
  taskSummary(@CurrentUser() user: { id: string }, @Query('workspaceId') workspaceId: string): Promise<unknown> {
    return this.reportsService.taskSummary(user, workspaceId);
  }

  @Get('tasks/by-assignee')
  tasksByAssignee(@CurrentUser() user: { id: string }, @Query('workspaceId') workspaceId: string): Promise<unknown> {
    return this.reportsService.tasksByAssignee(user, workspaceId);
  }

  @Get('tasks/overdue')
  overdueTasks(@CurrentUser() user: { id: string }, @Query('workspaceId') workspaceId: string): Promise<unknown> {
    return this.reportsService.overdueTasks(user, workspaceId);
  }

  @Get('workflows/summary')
  workflowSummary(@CurrentUser() user: { id: string }, @Query('workspaceId') workspaceId: string): Promise<unknown> {
    return this.reportsService.workflowSummary(user, workspaceId);
  }

  @Get('workflows/bottlenecks')
  workflowBottlenecks(@CurrentUser() user: { id: string }, @Query('workspaceId') workspaceId: string): Promise<unknown> {
    return this.reportsService.workflowBottlenecks(user, workspaceId);
  }

  @Get('issues/summary')
  issueSummary(@CurrentUser() user: { id: string }, @Query('workspaceId') workspaceId: string): Promise<unknown> {
    return this.reportsService.issueSummary(user, workspaceId);
  }

  @Get('issues/by-category')
  issuesByCategory(@CurrentUser() user: { id: string }, @Query('workspaceId') workspaceId: string): Promise<unknown> {
    return this.reportsService.issuesByCategory(user, workspaceId);
  }

  @Get('system/queues')
  systemQueues(@CurrentUser() user: { id: string }, @Query('workspaceId') workspaceId: string): Promise<unknown> {
    return this.reportsService.systemQueues(user, workspaceId);
  }

  @Get('storage/usage')
  storageUsage(@CurrentUser() user: { id: string }, @Query('workspaceId') workspaceId?: string): Promise<unknown> {
    return this.reportsService.storageUsage(user, workspaceId);
  }

  @Get('export')
  async exportReport(
    @CurrentUser() user: { id: string },
    @Query('workspaceId') workspaceId: string,
    @Query('dataset') dataset: string,
    @Query('format') format: string,
    @Res() response: Response,
  ): Promise<void> {
    const payload = await this.reportsService.exportReport(user, workspaceId, dataset, format);
    response.setHeader('Content-Type', payload.contentType);
    response.setHeader('Content-Length', String(payload.content.length));
    response.setHeader('Content-Disposition', `attachment; filename="${payload.fileName}"`);
    response.send(payload.content);
  }
}
