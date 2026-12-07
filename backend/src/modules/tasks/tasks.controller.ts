import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import {
  CreateBoardColumnDto,
  CreateBoardDto,
  CreateTaskCommentDto,
  CreateTaskDto,
  MoveTaskDto,
  TaskQueryDto,
  UpdateBoardDto,
  UpdateTaskDto,
} from './dto-tasks';
import { CreateWorkspaceDocumentLinkDto } from '@modules/workspace-document-links/dto-workspace-document-links';
import { TasksService } from './tasks.service';

@Controller()
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get('tasks')
  list(@CurrentUser() user: { id: string }, @Query() query: TaskQueryDto): Promise<unknown> {
    return this.tasksService.list(user, query);
  }

  @Post('tasks')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.TASK_MANAGE)
  create(@CurrentUser() user: { id: string }, @Body() body: CreateTaskDto): Promise<unknown> {
    return this.tasksService.create(user, body);
  }

  @Get('tasks/:taskId')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  get(@CurrentUser() user: { id: string }, @Param('taskId') taskId: string): Promise<unknown> {
    return this.tasksService.get(user, taskId);
  }

  @Put('tasks/:taskId')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  update(
    @CurrentUser() user: { id: string },
    @Param('taskId') taskId: string,
    @Body() body: UpdateTaskDto,
  ): Promise<unknown> {
    return this.tasksService.update(user, taskId, body);
  }

  @Delete('tasks/:taskId')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.TASK_MANAGE)
  delete(@CurrentUser() user: { id: string }, @Param('taskId') taskId: string): Promise<void> {
    return this.tasksService.delete(user, taskId);
  }

  @Post('tasks/:taskId/comments')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  addComment(
    @CurrentUser() user: { id: string },
    @Param('taskId') taskId: string,
    @Body() body: CreateTaskCommentDto,
  ): Promise<unknown> {
    return this.tasksService.addComment(user, taskId, body);
  }

  @Get('tasks/:taskId/activities')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  activities(@CurrentUser() user: { id: string }, @Param('taskId') taskId: string): Promise<unknown> {
    return this.tasksService.listActivities(user, taskId);
  }

  @Post('tasks/:taskId/attachments')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  addAttachment(
    @CurrentUser() user: { id: string },
    @Param('taskId') taskId: string,
    @Body() body: CreateWorkspaceDocumentLinkDto,
  ): Promise<unknown> {
    return this.tasksService.addAttachment(user, taskId, body);
  }

  @Get('tasks/:taskId/document-links')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  listDocumentLinks(@CurrentUser() user: { id: string }, @Param('taskId') taskId: string): Promise<unknown> {
    return this.tasksService.listDocumentLinks(user, taskId);
  }

  @Post('tasks/:taskId/document-links')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  addDocumentLink(
    @CurrentUser() user: { id: string },
    @Param('taskId') taskId: string,
    @Body() body: CreateWorkspaceDocumentLinkDto,
  ): Promise<unknown> {
    return this.tasksService.addDocumentLink(user, taskId, body);
  }

  @Delete('tasks/:taskId/document-links/:linkId')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  deleteDocumentLink(
    @CurrentUser() user: { id: string },
    @Param('taskId') taskId: string,
    @Param('linkId') linkId: string,
  ): Promise<void> {
    return this.tasksService.deleteDocumentLink(user, taskId, linkId);
  }

  @Put('tasks/:taskId/move')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  move(
    @CurrentUser() user: { id: string },
    @Param('taskId') taskId: string,
    @Body() body: MoveTaskDto,
  ): Promise<unknown> {
    return this.tasksService.move(user, taskId, body);
  }

  @Post('tasks/:taskId/resolve')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  resolve(@CurrentUser() user: { id: string }, @Param('taskId') taskId: string): Promise<unknown> {
    return this.tasksService.resolve(user, taskId);
  }

  @Post('tasks/:taskId/reopen')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  reopen(@CurrentUser() user: { id: string }, @Param('taskId') taskId: string): Promise<unknown> {
    return this.tasksService.reopen(user, taskId);
  }

  @Get('boards')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  listBoards(@CurrentUser() user: { id: string }, @Query('workspaceId') workspaceId: string): Promise<unknown> {
    return this.tasksService.listBoards(user, workspaceId);
  }

  @Post('boards')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.TASK_MANAGE)
  createBoard(@CurrentUser() user: { id: string }, @Body() body: CreateBoardDto): Promise<unknown> {
    return this.tasksService.createBoard(user, body);
  }

  @Get('boards/:boardId')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.VIEW)
  getBoard(@CurrentUser() user: { id: string }, @Param('boardId') boardId: string): Promise<unknown> {
    return this.tasksService.getBoard(user, boardId);
  }

  @Put('boards/:boardId')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.TASK_MANAGE)
  updateBoard(
    @CurrentUser() user: { id: string },
    @Param('boardId') boardId: string,
    @Body() body: UpdateBoardDto,
  ): Promise<unknown> {
    return this.tasksService.updateBoard(user, boardId, body);
  }

  @Post('boards/:boardId/columns')
  @RequireCapability('tasks')
  @RequirePermissions(Permission.TASK_MANAGE)
  addColumn(
    @CurrentUser() user: { id: string },
    @Param('boardId') boardId: string,
    @Body() body: CreateBoardColumnDto,
  ): Promise<unknown> {
    return this.tasksService.addColumn(user, boardId, body);
  }
}
