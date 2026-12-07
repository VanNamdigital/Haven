import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, LessThan, Repository } from 'typeorm';
import { Permission } from '@common/decorators/permissions.decorator';
import { PaginatedResult, resolvePagination } from '@common/dto/pagination-query.dto';
import {
  FileEntity,
  FileVersionEntity,
  ShareResourceType,
  TaskActivityLogEntity,
  TaskAttachmentEntity,
  TaskBoardEntity,
  TaskColumnEntity,
  TaskCommentEntity,
  TaskEntity,
  TaskPriority,
  TaskStatus,
  TaskType,
  UserEntity,
  WorkspaceMemberEntity,
} from '@entities/index';
import { AuditService } from '@modules/audit/audit.service';
import { NotificationsService } from '@modules/notifications/notifications.service';
import { EventsGateway } from '@modules/ws/events.gateway';
import { CreateWorkspaceDocumentLinkDto } from '@modules/workspace-document-links/dto-workspace-document-links';
import { WorkspaceDocumentLinksService } from '@modules/workspace-document-links/workspace-document-links.service';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { WorkflowsService } from '@modules/workflows/workflows.service';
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

type Actor = { id: string };
type WorkflowTaskAction = 'approve' | 'reject' | 'request_changes';

const TERMINAL_TASK_STATUSES = new Set<TaskStatus>([
  TaskStatus.DONE,
  TaskStatus.REJECTED,
  TaskStatus.CANCELLED,
]);

const DEFAULT_BOARD_COLUMNS: Array<{ name: string; status: TaskStatus }> = [
  { name: 'To do', status: TaskStatus.TODO },
  { name: 'In progress', status: TaskStatus.IN_PROGRESS },
  { name: 'Waiting approval', status: TaskStatus.WAITING_APPROVAL },
  { name: 'Need changes', status: TaskStatus.NEEDS_CHANGES },
  { name: 'Done', status: TaskStatus.DONE },
  { name: 'Rejected', status: TaskStatus.REJECTED },
];

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    @InjectRepository(TaskEntity)
    private readonly taskRepository: Repository<TaskEntity>,
    @InjectRepository(TaskBoardEntity)
    private readonly boardRepository: Repository<TaskBoardEntity>,
    @InjectRepository(TaskColumnEntity)
    private readonly columnRepository: Repository<TaskColumnEntity>,
    @InjectRepository(TaskCommentEntity)
    private readonly commentRepository: Repository<TaskCommentEntity>,
    @InjectRepository(TaskAttachmentEntity)
    private readonly attachmentRepository: Repository<TaskAttachmentEntity>,
    @InjectRepository(TaskActivityLogEntity)
    private readonly activityRepository: Repository<TaskActivityLogEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly fileVersionRepository: Repository<FileVersionEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly membershipRepository: Repository<WorkspaceMemberEntity>,
    private readonly workspaceAccessService: WorkspaceAccessService,
    private readonly notificationsService: NotificationsService,
    private readonly eventsGateway: EventsGateway,
    private readonly auditService: AuditService,
    private readonly documentLinksService: WorkspaceDocumentLinksService,
    private readonly workflowsService: WorkflowsService,
  ) {}

  async list(actor: Actor, query: TaskQueryDto): Promise<PaginatedResult<Record<string, unknown>>> {
    const { page, limit, skip } = resolvePagination(query);
    const workspaceId = query.workspaceId;
    if (!workspaceId) {
      const [items, total] = await this.taskRepository.findAndCount({
        where: [{ assigneeId: actor.id }, { reporterId: actor.id }, { createdBy: actor.id }],
        order: { updatedAt: 'DESC' },
        skip,
        take: limit,
      });
      const visible = await this.filterVisible(actor, items);
      return {
        items: await Promise.all(visible.map((task) => this.serializeTask(actor, task))),
        total,
        page,
        limit,
      };
    }

    await this.assertWorkspacePermission(actor, workspaceId, [Permission.VIEW]);
    const where: Record<string, unknown> = { workspaceId };
    if (query.boardId) {
      const board = await this.getBoardEntity(query.boardId);
      if (board.workspaceId !== workspaceId) {
        throw new ForbiddenException({
          message: 'Task board belongs to another workspace.',
          errorCode: 'TASK_BOARD_WORKSPACE_MISMATCH',
        });
      }
      where.boardId = query.boardId;
    }
    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    if (query.taskType) where.taskType = query.taskType;
    if (query.assigneeId) where.assigneeId = query.assigneeId;
    if (query.relatedFileId) where.relatedFileId = query.relatedFileId;
    if (query.relatedWorkflowInstanceId) where.relatedWorkflowInstanceId = query.relatedWorkflowInstanceId;

    let items: TaskEntity[];
    let total: number;
    if (query.scope === 'mine') {
      [items, total] = await this.taskRepository.findAndCount({
        where: { ...where, assigneeId: actor.id },
        order: { dueDate: 'ASC', updatedAt: 'DESC' },
        skip,
        take: limit,
      });
    } else if (query.scope === 'assigned-by-me') {
      [items, total] = await this.taskRepository.findAndCount({
        where: { ...where, reporterId: actor.id },
        order: { updatedAt: 'DESC' },
        skip,
        take: limit,
      });
    } else if (query.scope === 'overdue') {
      [items, total] = await this.taskRepository.findAndCount({
        where: {
          ...where,
          dueDate: LessThan(new Date()),
        },
        order: { dueDate: 'ASC' },
        skip,
        take: limit,
      });
      items = items.filter((task) => !TERMINAL_TASK_STATUSES.has(task.status));
    } else if (query.scope === 'completed') {
      [items, total] = await this.taskRepository.findAndCount({
        where: { ...where, status: TaskStatus.DONE },
        order: { completedAt: 'DESC' },
        skip,
        take: limit,
      });
    } else {
      [items, total] = await this.taskRepository.findAndCount({
        where,
        order: { updatedAt: 'DESC' },
        skip,
        take: limit,
      });
    }

    const visible = await this.filterVisible(actor, items);
    return {
      items: await Promise.all(visible.map((task) => this.serializeTask(actor, task))),
      total,
      page,
      limit,
    };
  }

  async get(actor: Actor, taskId: string): Promise<Record<string, unknown>> {
    const task = await this.getTask(taskId);
    await this.assertTaskView(actor, task);
    return this.serializeTask(actor, task, true);
  }

  async create(actor: Actor, body: CreateTaskDto): Promise<Record<string, unknown>> {
    await this.assertWorkspacePermission(actor, body.workspaceId, [Permission.TASK_MANAGE]);
    await this.assertWorkspaceUsers(
      body.workspaceId,
      [body.assigneeId, body.reporterId].filter(Boolean) as string[],
    );
    await this.assertLinkedFileAccess(
      actor,
      body.workspaceId,
      body.relatedFileId,
      body.relatedFileVersionId,
    );

    let boardId = body.boardId ?? null;
    if (boardId) {
      const board = await this.getBoardEntity(boardId);
      if (board.workspaceId !== body.workspaceId) {
        throw new ForbiddenException({
          message: 'Task cannot be created on a board in another workspace.',
          errorCode: 'TASK_BOARD_WORKSPACE_MISMATCH',
        });
      }
    } else {
      boardId = (await this.getOrCreateDefaultBoard(body.workspaceId, actor.id)).id;
    }
    const task = await this.taskRepository.save(
      this.taskRepository.create({
        workspaceId: body.workspaceId,
        projectId: body.projectId ?? null,
        boardId,
        title: body.title.trim(),
        description: body.description?.trim() ?? '',
        taskType: body.taskType ?? TaskType.GENERAL,
        status: body.status ?? TaskStatus.TODO,
        priority: body.priority ?? TaskPriority.NORMAL,
        assigneeId: body.assigneeId ?? null,
        reporterId: body.reporterId ?? actor.id,
        createdBy: actor.id,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        startedAt: body.status === TaskStatus.IN_PROGRESS ? new Date() : null,
        completedAt: body.status && TERMINAL_TASK_STATUSES.has(body.status) ? new Date() : null,
        relatedFileId: body.relatedFileId ?? null,
        relatedFileVersionId: body.relatedFileVersionId ?? null,
        relatedWorkflowInstanceId: body.relatedWorkflowInstanceId ?? null,
        relatedWorkflowStepId: body.relatedWorkflowStepId ?? null,
        severity: body.severity ?? null,
        issueCategory: body.issueCategory ?? null,
        rootCause: body.rootCause ?? null,
        resolutionNote: body.resolutionNote ?? null,
      }),
    );
    await this.addActivity(task.id, actor.id, 'task.create', null, {
      status: task.status,
      assigneeId: task.assigneeId,
    });
    if (task.relatedFileId) {
      await this.documentLinksService.createForSource(actor, {
        workspaceId: task.workspaceId,
        sourceType: 'task',
        sourceId: task.id,
        fileId: task.relatedFileId,
        fileVersionId: task.relatedFileVersionId,
        linkType: 'primary',
        label: 'Primary document',
        metadataJson: { relation: 'task.related_file' },
      });
    }
    await this.audit('task.create', actor, task, { taskType: task.taskType, status: task.status });
    this.emitTaskEvent('task.created', task);
    if (task.assigneeId) {
      await this.notify(task.assigneeId, 'task.assigned', 'Task assigned', task.title, task);
    }
    return this.serializeTask(actor, task, true);
  }

  async update(
    actor: Actor,
    taskId: string,
    body: UpdateTaskDto,
  ): Promise<Record<string, unknown>> {
    let task = await this.getTask(taskId);
    await this.assertTaskView(actor, task);
    await this.assertTaskEdit(actor, task, body);
    await this.assertWorkspaceUsers(
      task.workspaceId,
      [body.assigneeId].filter(Boolean) as string[],
    );

    const workflowAction = body.status ? this.workflowTaskActionForStatus(task, body.status) : null;
    if (workflowAction) {
      await this.workflowsService.applyApprovalTaskAction(actor, task, workflowAction);
      task = await this.getTask(taskId);
      if (Object.keys(body).every((key) => key === 'status')) {
        return this.serializeTask(actor, task, true);
      }
    }

    const oldValue = this.taskSnapshot(task);
    if (body.title !== undefined) task.title = body.title.trim();
    if (body.description !== undefined) task.description = body.description.trim();
    if (body.priority !== undefined) task.priority = body.priority;
    if (body.assigneeId !== undefined) task.assigneeId = body.assigneeId ?? null;
    if (body.dueDate !== undefined) task.dueDate = body.dueDate ? new Date(body.dueDate) : null;
    if (body.severity !== undefined) task.severity = body.severity ?? null;
    if (body.issueCategory !== undefined) task.issueCategory = body.issueCategory ?? null;
    if (body.rootCause !== undefined) task.rootCause = body.rootCause ?? null;
    if (body.resolutionNote !== undefined) task.resolutionNote = body.resolutionNote ?? null;
    if (body.status !== undefined && !workflowAction) {
      this.applyStatusFields(task, body.status);
    }

    const saved = await this.taskRepository.save(task);
    await this.addActivity(saved.id, actor.id, 'task.update', oldValue, this.taskSnapshot(saved));
    await this.audit('task.update', actor, saved, { oldValue, newValue: this.taskSnapshot(saved) });
    this.emitTaskEvent('task.updated', saved);
    if (body.assigneeId && body.assigneeId !== oldValue.assigneeId) {
      await this.notify(body.assigneeId, 'task.assigned', 'Task assigned', saved.title, saved);
    }
    return this.serializeTask(actor, saved, true);
  }

  async move(actor: Actor, taskId: string, body: MoveTaskDto): Promise<Record<string, unknown>> {
    let task = await this.getTask(taskId);
    await this.assertTaskView(actor, task);
    await this.assertTaskEdit(actor, task, { status: body.status });

    let targetBoardId = task.boardId;
    if (body.boardId !== undefined) {
      if (body.boardId) {
        const board = await this.getBoardEntity(body.boardId);
        if (board.workspaceId !== task.workspaceId) {
          throw new ForbiddenException({
            message: 'Task cannot be moved to a board in another workspace.',
            errorCode: 'TASK_BOARD_WORKSPACE_MISMATCH',
          });
        }
        if (board.id !== task.boardId) {
          await this.assertWorkspacePermission(
            actor,
            task.workspaceId,
            [Permission.TASK_MANAGE],
            this.fileTarget(task),
          );
        }
        targetBoardId = board.id;
      } else {
        targetBoardId = null;
      }
    }

    const workflowAction = this.workflowTaskActionForStatus(task, body.status);
    if (workflowAction) {
      await this.workflowsService.applyApprovalTaskAction(actor, task, workflowAction);
      task = await this.getTask(taskId);
      if (targetBoardId === task.boardId) {
        return this.serializeTask(actor, task, true);
      }
    }

    const oldValue = this.taskSnapshot(task);
    task.boardId = targetBoardId;
    if (!workflowAction) {
      this.applyStatusFields(task, body.status);
    }
    const saved = await this.taskRepository.save(task);
    await this.addActivity(saved.id, actor.id, 'task.move', oldValue, this.taskSnapshot(saved));
    await this.audit('task.move', actor, saved, { oldValue, newValue: this.taskSnapshot(saved) });
    this.emitTaskEvent('task.moved', saved);
    return this.serializeTask(actor, saved, true);
  }

  async resolve(actor: Actor, taskId: string): Promise<Record<string, unknown>> {
    return this.update(actor, taskId, { status: TaskStatus.DONE });
  }

  async reopen(actor: Actor, taskId: string): Promise<Record<string, unknown>> {
    return this.update(actor, taskId, { status: TaskStatus.TODO });
  }

  async delete(actor: Actor, taskId: string): Promise<void> {
    const task = await this.getTask(taskId);
    await this.assertWorkspacePermission(
      actor,
      task.workspaceId,
      [Permission.TASK_MANAGE],
      this.fileTarget(task),
    );
    await this.taskRepository.delete({ id: task.id });
    await this.audit('task.delete', actor, task, {});
    this.emitTaskEvent('task.deleted', task);
  }

  async addComment(
    actor: Actor,
    taskId: string,
    body: CreateTaskCommentDto,
  ): Promise<TaskCommentEntity> {
    const task = await this.getTask(taskId);
    await this.assertTaskView(actor, task);
    const comment = await this.commentRepository.save(
      this.commentRepository.create({ taskId, userId: actor.id, comment: body.comment.trim() }),
    );
    await this.addActivity(task.id, actor.id, 'task.comment.create', null, {
      commentId: comment.id,
    });
    this.emitTaskEvent('task.comment.created', task);
    if (task.assigneeId && task.assigneeId !== actor.id) {
      await this.notify(task.assigneeId, 'task.comment', 'New task comment', task.title, task);
    }
    return comment;
  }

  async listActivities(actor: Actor, taskId: string): Promise<TaskActivityLogEntity[]> {
    const task = await this.getTask(taskId);
    await this.assertTaskView(actor, task);
    return this.activityRepository.find({ where: { taskId }, order: { createdAt: 'ASC' } });
  }

  async addAttachment(
    actor: Actor,
    taskId: string,
    body: CreateWorkspaceDocumentLinkDto,
  ): Promise<Record<string, unknown>> {
    return this.addDocumentLink(actor, taskId, body);
  }

  async listDocumentLinks(actor: Actor, taskId: string): Promise<Array<Record<string, unknown>>> {
    const task = await this.getTask(taskId);
    await this.assertTaskView(actor, task);
    return this.documentLinksService.listForSource(actor, task.workspaceId, 'task', task.id);
  }

  async addDocumentLink(
    actor: Actor,
    taskId: string,
    body: CreateWorkspaceDocumentLinkDto,
  ): Promise<Record<string, unknown>> {
    const task = await this.getTask(taskId);
    await this.assertTaskView(actor, task);
    const link = await this.documentLinksService.createForSource(actor, {
      workspaceId: task.workspaceId,
      sourceType: 'task',
      sourceId: task.id,
      fileId: body.fileId,
      fileVersionId: body.fileVersionId,
      linkType: body.linkType,
      label: body.label,
      metadataJson: body.metadataJson,
    });
    await this.addActivity(task.id, actor.id, 'task.attachment.create', null, {
      linkId: link.id,
      fileId: body.fileId,
      linkType: body.linkType ?? 'reference',
    });
    await this.audit('task.attachment.create', actor, task, {
      linkId: link.id,
      fileId: body.fileId,
      linkType: body.linkType ?? 'reference',
    });
    this.emitTaskEvent('task.attachment.created', task);
    return link;
  }

  async deleteDocumentLink(actor: Actor, taskId: string, linkId: string): Promise<void> {
    const task = await this.getTask(taskId);
    await this.assertTaskView(actor, task);
    await this.documentLinksService.deleteFromSource(actor, task.workspaceId, 'task', task.id, linkId);
    await this.addActivity(task.id, actor.id, 'task.attachment.delete', null, { linkId });
    await this.audit('task.attachment.delete', actor, task, { linkId });
    this.emitTaskEvent('task.attachment.deleted', task);
  }

  async listBoards(actor: Actor, workspaceId: string): Promise<Record<string, unknown>[]> {
    await this.assertWorkspacePermission(actor, workspaceId, [Permission.VIEW]);
    const boards = await this.boardRepository.find({
      where: { workspaceId },
      order: { createdAt: 'ASC' },
    });
    return Promise.all(boards.map((board) => this.serializeBoard(board)));
  }

  async createBoard(actor: Actor, body: CreateBoardDto): Promise<Record<string, unknown>> {
    await this.assertWorkspacePermission(actor, body.workspaceId, [Permission.TASK_MANAGE]);
    const board = await this.boardRepository.save(
      this.boardRepository.create({
        workspaceId: body.workspaceId,
        name: body.name.trim(),
        description: body.description?.trim() ?? '',
        createdBy: actor.id,
      }),
    );
    await this.ensureDefaultColumns(board.id);
    await this.auditService.log({
      workspaceId: board.workspaceId,
      userId: actor.id,
      action: 'task_board.create',
      resourceType: 'task_board',
      resourceId: board.id,
      details: { name: board.name },
    });
    return this.serializeBoard(board);
  }

  async getBoard(actor: Actor, boardId: string): Promise<Record<string, unknown>> {
    const board = await this.getBoardEntity(boardId);
    await this.assertWorkspacePermission(actor, board.workspaceId, [Permission.VIEW]);
    return this.serializeBoard(board);
  }

  async updateBoard(
    actor: Actor,
    boardId: string,
    body: UpdateBoardDto,
  ): Promise<Record<string, unknown>> {
    const board = await this.getBoardEntity(boardId);
    await this.assertWorkspacePermission(actor, board.workspaceId, [Permission.TASK_MANAGE]);
    if (body.name !== undefined) board.name = body.name.trim();
    if (body.description !== undefined) board.description = body.description.trim();
    const saved = await this.boardRepository.save(board);
    return this.serializeBoard(saved);
  }

  async addColumn(
    actor: Actor,
    boardId: string,
    body: CreateBoardColumnDto,
  ): Promise<TaskColumnEntity> {
    const board = await this.getBoardEntity(boardId);
    await this.assertWorkspacePermission(actor, board.workspaceId, [Permission.TASK_MANAGE]);
    return this.columnRepository.save(
      this.columnRepository.create({
        boardId,
        name: body.name.trim(),
        sortOrder: Number(body.order ?? 0),
        mappedStatus: body.mappedStatus,
      }),
    );
  }

  private async getTask(taskId: string): Promise<TaskEntity> {
    const task = await this.taskRepository.findOne({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException({ message: 'Task not found.', errorCode: 'TASK_NOT_FOUND' });
    }
    return task;
  }

  private async getBoardEntity(boardId: string): Promise<TaskBoardEntity> {
    const board = await this.boardRepository.findOne({ where: { id: boardId } });
    if (!board) {
      throw new NotFoundException({
        message: 'Task board not found.',
        errorCode: 'TASK_BOARD_NOT_FOUND',
      });
    }
    return board;
  }

  private async assertTaskView(actor: Actor, task: TaskEntity): Promise<void> {
    await this.assertWorkspacePermission(
      actor,
      task.workspaceId,
      [Permission.VIEW],
      this.fileTarget(task),
    );
  }

  private async assertTaskEdit(actor: Actor, task: TaskEntity, body: UpdateTaskDto): Promise<void> {
    const isAssigneeStatusOnly =
      task.assigneeId === actor.id &&
      Object.keys(body).every((key) => ['status', 'resolutionNote'].includes(key));
    if (task.createdBy === actor.id || task.reporterId === actor.id || isAssigneeStatusOnly) {
      return;
    }
    await this.assertWorkspacePermission(
      actor,
      task.workspaceId,
      [Permission.TASK_MANAGE],
      this.fileTarget(task),
    );
  }

  private async assertLinkedFileAccess(
    actor: Actor,
    workspaceId: string,
    fileId?: string | null,
    fileVersionId?: string | null,
  ): Promise<void> {
    if (!fileId) return;
    const file = await this.fileRepository.findOne({ where: { id: fileId, isDeleted: false } });
    if (!file || file.workspaceId !== workspaceId) {
      throw new NotFoundException({
        message: 'Related file not found.',
        errorCode: 'RELATED_FILE_NOT_FOUND',
      });
    }
    await this.assertWorkspacePermission(actor, workspaceId, [Permission.VIEW], {
      type: ShareResourceType.FILE,
      id: file.id,
    });
    if (fileVersionId) {
      const version = await this.fileVersionRepository.findOne({
        where: { id: fileVersionId, fileId: file.id },
      });
      if (!version) {
        throw new NotFoundException({
          message: 'Related file version not found.',
          errorCode: 'RELATED_FILE_VERSION_NOT_FOUND',
        });
      }
    }
  }

  private async assertWorkspacePermission(
    actor: Actor,
    workspaceId: string,
    permissions: Permission[],
    target?: { type: ShareResourceType; id: string },
  ): Promise<void> {
    const allowed = await this.workspaceAccessService.hasEffectivePermissions(
      actor.id,
      workspaceId,
      permissions,
      target,
    );
    if (!allowed) {
      throw new ForbiddenException({
        message: 'You do not have permission for this task action.',
        errorCode: 'TASK_PERMISSION_DENIED',
      });
    }
  }

  private async assertWorkspaceUsers(workspaceId: string, userIds: string[]): Promise<void> {
    const uniqueIds = [...new Set(userIds.filter(Boolean))];
    if (uniqueIds.length === 0) return;
    const count = await this.membershipRepository.count({
      where: { workspaceId, userId: In(uniqueIds) },
    });
    if (count !== uniqueIds.length) {
      throw new ForbiddenException({
        message: 'Task users must belong to the workspace.',
        errorCode: 'TASK_USER_NOT_IN_WORKSPACE',
      });
    }
  }

  private async filterVisible(actor: Actor, tasks: TaskEntity[]): Promise<TaskEntity[]> {
    const results = await Promise.all(
      tasks.map(async (task) => {
        try {
          await this.assertTaskView(actor, task);
          return task;
        } catch {
          return null;
        }
      }),
    );
    return results.filter((task): task is TaskEntity => Boolean(task));
  }

  private fileTarget(task: TaskEntity): { type: ShareResourceType; id: string } | undefined {
    return task.relatedFileId
      ? { type: ShareResourceType.FILE, id: task.relatedFileId }
      : undefined;
  }

  private applyStatusFields(task: TaskEntity, status: TaskStatus): void {
    task.status = status;
    if (status === TaskStatus.IN_PROGRESS && !task.startedAt) {
      task.startedAt = new Date();
    }
    if (TERMINAL_TASK_STATUSES.has(status)) {
      task.completedAt = new Date();
    } else {
      task.completedAt = null;
    }
  }

  private workflowTaskActionForStatus(
    task: TaskEntity,
    status: TaskStatus,
  ): WorkflowTaskAction | null {
    if (
      task.taskType !== TaskType.APPROVAL ||
      !task.relatedWorkflowInstanceId ||
      !task.relatedWorkflowStepId ||
      task.status === status
    ) {
      return null;
    }
    if (status === TaskStatus.DONE) {
      return 'approve';
    }
    if (status === TaskStatus.REJECTED) {
      return 'reject';
    }
    if (status === TaskStatus.NEEDS_CHANGES) {
      return 'request_changes';
    }
    return null;
  }

  private async getOrCreateDefaultBoard(
    workspaceId: string,
    actorId: string,
    manager?: EntityManager,
  ): Promise<TaskBoardEntity> {
    const boardRepository = manager?.getRepository(TaskBoardEntity) ?? this.boardRepository;
    const existing = await boardRepository.findOne({
      where: { workspaceId, name: 'Default board' },
    });
    if (existing) {
      await this.ensureDefaultColumns(existing.id, manager);
      return existing;
    }
    try {
      const board = await boardRepository.save(
        boardRepository.create({
          workspaceId,
          name: 'Default board',
          description: 'Default Kanban board for manual and workflow tasks.',
          createdBy: actorId,
        }),
      );
      await this.ensureDefaultColumns(board.id, manager);
      return board;
    } catch (error) {
      if (!this.isUniqueViolation(error)) throw error;
      const racedBoard = await boardRepository.findOne({
        where: { workspaceId, name: 'Default board' },
      });
      if (!racedBoard) throw error;
      await this.ensureDefaultColumns(racedBoard.id, manager);
      return racedBoard;
    }
  }

  private async ensureDefaultColumns(boardId: string, manager?: EntityManager): Promise<void> {
    const columnRepository = manager?.getRepository(TaskColumnEntity) ?? this.columnRepository;
    const count = await columnRepository.count({ where: { boardId } });
    if (count > 0) return;
    try {
      await columnRepository.save(
        DEFAULT_BOARD_COLUMNS.map((column, index) =>
          columnRepository.create({
            boardId,
            name: column.name,
            sortOrder: index + 1,
            mappedStatus: column.status,
          }),
        ),
      );
    } catch (error) {
      if (!this.isUniqueViolation(error)) throw error;
    }
  }

  private isUniqueViolation(error: unknown): boolean {
    const candidate = error as { code?: unknown; driverError?: { code?: unknown } };
    return candidate.code === '23505' || candidate.driverError?.code === '23505';
  }

  private async addActivity(
    taskId: string,
    actorId: string | null,
    action: string,
    oldValue: Record<string, unknown> | null,
    newValue: Record<string, unknown> | null,
    manager?: EntityManager,
  ): Promise<void> {
    const activityRepository =
      manager?.getRepository(TaskActivityLogEntity) ?? this.activityRepository;
    await activityRepository.save(
      activityRepository.create({
        taskId,
        actorId,
        action,
        oldValue,
        newValue,
      }),
    );
  }

  private async notify(
    userId: string,
    type: string,
    title: string,
    message: string,
    task: TaskEntity,
  ): Promise<void> {
    await this.notificationsService
      .create({
        userId,
        type,
        title,
        message,
        data: {
          taskId: task.id,
          workspaceId: task.workspaceId,
          relatedFileId: task.relatedFileId,
          relatedWorkflowInstanceId: task.relatedWorkflowInstanceId,
        },
      })
      .catch((error: unknown) => {
        this.logger.warn(
          `Failed to create task notification ${type} for user ${userId}, task ${task.id}: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      });
  }

  private emitTaskEvent(event: string, task: TaskEntity): void {
    void Promise.resolve(this.eventsGateway.emitToWorkspace(task.workspaceId, event, {
      taskId: task.id,
      workspaceId: task.workspaceId,
      status: task.status,
      assigneeId: task.assigneeId,
      relatedWorkflowInstanceId: task.relatedWorkflowInstanceId,
      relatedWorkflowStepId: task.relatedWorkflowStepId,
      updatedAt: task.updatedAt?.toISOString?.() ?? new Date().toISOString(),
    })).catch(() => this.logger.warn('Task realtime delivery failed; reload retained task state.'));
  }

  private async audit(
    action: string,
    actor: Actor,
    task: TaskEntity,
    details: Record<string, unknown>,
  ): Promise<void> {
    await this.auditService.log({
      workspaceId: task.workspaceId,
      userId: actor.id,
      action,
      resourceType: 'task',
      resourceId: task.id,
      details,
    });
  }

  private taskSnapshot(task: TaskEntity): Record<string, unknown> {
    return {
      status: task.status,
      assigneeId: task.assigneeId,
      boardId: task.boardId,
      priority: task.priority,
      dueDate: task.dueDate?.toISOString() ?? null,
      resolutionNote: task.resolutionNote,
    };
  }

  private async serializeTask(
    actor: Actor,
    task: TaskEntity,
    includeDetails = false,
  ): Promise<Record<string, unknown>> {
    const [assignee, reporter, creator, commentCount, legacyAttachmentCount, documentLinks, relatedFile] = await Promise.all([
      task.assigneeId
        ? this.userRepository.findOne({ where: { id: task.assigneeId } })
        : Promise.resolve(null),
      task.reporterId
        ? this.userRepository.findOne({ where: { id: task.reporterId } })
        : Promise.resolve(null),
      this.userRepository.findOne({ where: { id: task.createdBy } }),
      this.commentRepository.count({ where: { taskId: task.id } }),
      this.attachmentRepository.count({ where: { taskId: task.id } }),
      this.documentLinksService.listForSource(actor, task.workspaceId, 'task', task.id),
      this.documentLinksService.summarizeFileReference(
        task.workspaceId,
        task.relatedFileId,
        task.relatedFileVersionId,
      ),
    ]);
    const attachmentCount = legacyAttachmentCount + documentLinks.length;
    const base = {
      id: task.id,
      workspaceId: task.workspaceId,
      projectId: task.projectId,
      boardId: task.boardId,
      title: task.title,
      description: task.description,
      taskType: task.taskType,
      status: task.status,
      priority: task.priority,
      assigneeId: task.assigneeId,
      assigneeName: assignee?.name ?? null,
      reporterId: task.reporterId,
      reporterName: reporter?.name ?? null,
      createdBy: task.createdBy,
      createdByName: creator?.name ?? null,
      dueDate: task.dueDate?.toISOString() ?? null,
      startedAt: task.startedAt?.toISOString() ?? null,
      completedAt: task.completedAt?.toISOString() ?? null,
      relatedFileId: task.relatedFileId,
      relatedFileVersionId: task.relatedFileVersionId,
      relatedFile,
      relatedWorkflowInstanceId: task.relatedWorkflowInstanceId,
      relatedWorkflowStepId: task.relatedWorkflowStepId,
      severity: task.severity,
      issueCategory: task.issueCategory,
      rootCause: task.rootCause,
      resolutionNote: task.resolutionNote,
      commentCount,
      attachmentCount,
      documentLinks,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
    };
    if (!includeDetails) return base;
    const [comments, attachments, activities] = await Promise.all([
      this.commentRepository.find({ where: { taskId: task.id }, order: { createdAt: 'ASC' } }),
      this.attachmentRepository.find({ where: { taskId: task.id }, order: { createdAt: 'ASC' } }),
      this.activityRepository.find({ where: { taskId: task.id }, order: { createdAt: 'ASC' } }),
    ]);
    return { ...base, comments, attachments, activities };
  }

  private async serializeBoard(board: TaskBoardEntity): Promise<Record<string, unknown>> {
    const [columns, taskCount] = await Promise.all([
      this.columnRepository.find({ where: { boardId: board.id }, order: { sortOrder: 'ASC' } }),
      this.taskRepository.count({ where: { boardId: board.id } }),
    ]);
    return {
      id: board.id,
      workspaceId: board.workspaceId,
      name: board.name,
      description: board.description,
      createdBy: board.createdBy,
      createdAt: board.createdAt.toISOString(),
      updatedAt: board.updatedAt.toISOString(),
      taskCount,
      columns,
    };
  }
}
