import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  TaskActivityLogEntity,
  TaskBoardEntity,
  TaskColumnEntity,
  TaskEntity,
  TaskPriority,
  TaskStatus,
  TaskType,
} from '@entities/index';
import { NotificationsService } from '@modules/notifications/notifications.service';
import { EventsGateway } from '@modules/ws/events.gateway';
import { WorkspaceDocumentLinksService } from '@modules/workspace-document-links/workspace-document-links.service';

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

type WorkflowTaskInput = {
  actorId: string;
  workspaceId: string;
  title: string;
  description?: string;
  assigneeId: string | null;
  dueDate?: Date | null;
  relatedFileId: string;
  relatedFileVersionId: string;
  relatedWorkflowInstanceId: string;
  relatedWorkflowStepId: string;
  taskType: TaskType;
  status?: TaskStatus;
};

@Injectable()
export class WorkflowTasksService {
  private readonly logger = new Logger(WorkflowTasksService.name);

  constructor(
    @InjectRepository(TaskEntity)
    private readonly taskRepository: Repository<TaskEntity>,
    @InjectRepository(TaskBoardEntity)
    private readonly boardRepository: Repository<TaskBoardEntity>,
    @InjectRepository(TaskColumnEntity)
    private readonly columnRepository: Repository<TaskColumnEntity>,
    @InjectRepository(TaskActivityLogEntity)
    private readonly activityRepository: Repository<TaskActivityLogEntity>,
    private readonly notificationsService: NotificationsService,
    private readonly eventsGateway: EventsGateway,
    private readonly documentLinksService: WorkspaceDocumentLinksService,
  ) {}

  async createWorkflowTask(
    input: WorkflowTaskInput,
    manager?: EntityManager,
  ): Promise<TaskEntity> {
    const taskRepository = manager?.getRepository(TaskEntity) ?? this.taskRepository;
    const board = await this.getOrCreateDefaultBoard(input.workspaceId, input.actorId, manager);
    const task = await taskRepository.save(
      taskRepository.create({
        workspaceId: input.workspaceId,
        boardId: board.id,
        title: input.title,
        description: input.description ?? '',
        taskType: input.taskType,
        status: input.status ?? TaskStatus.WAITING_APPROVAL,
        priority: TaskPriority.NORMAL,
        assigneeId: input.assigneeId,
        reporterId: input.actorId,
        createdBy: input.actorId,
        dueDate: input.dueDate ?? null,
        relatedFileId: input.relatedFileId,
        relatedFileVersionId: input.relatedFileVersionId,
        relatedWorkflowInstanceId: input.relatedWorkflowInstanceId,
        relatedWorkflowStepId: input.relatedWorkflowStepId,
      }),
    );
    await this.addActivity(
      task.id,
      input.actorId,
      'task.workflow.create',
      null,
      { status: task.status },
      manager,
    );
    await this.documentLinksService.createForSource(
      { id: input.actorId },
      {
        workspaceId: task.workspaceId,
        sourceType: 'task',
        sourceId: task.id,
        fileId: input.relatedFileId,
        fileVersionId: input.relatedFileVersionId,
        linkType: 'primary',
        label: 'Workflow document',
        metadataJson: {
          relation: 'workflow.approval_task',
          workflowInstanceId: input.relatedWorkflowInstanceId,
          workflowStepId: input.relatedWorkflowStepId,
        },
      },
      manager,
    );
    this.emitTaskEvent('task.created', task);
    if (task.assigneeId) {
      await this.notify(
        task.assigneeId,
        'workflow.approval_task',
        'Workflow approval required',
        task.title,
        task,
      );
    }
    return task;
  }

  async markWorkflowTasks(
    actorId: string,
    workflowInstanceId: string,
    status: TaskStatus,
    stepInstanceId?: string,
    manager?: EntityManager,
  ): Promise<void> {
    const taskRepository = manager?.getRepository(TaskEntity) ?? this.taskRepository;
    const where: Record<string, string> = { relatedWorkflowInstanceId: workflowInstanceId };
    if (stepInstanceId) where.relatedWorkflowStepId = stepInstanceId;
    const tasks = await taskRepository.find({ where });
    for (const task of tasks) {
      this.applyStatusFields(task, status);
      const saved = await taskRepository.save(task);
      await this.addActivity(task.id, actorId, 'task.workflow.status', null, { status }, manager);
      this.emitTaskEvent('task.updated', saved);
    }
  }

  async cancelPendingWorkflowTasks(
    actorId: string,
    workflowInstanceId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const taskRepository = manager?.getRepository(TaskEntity) ?? this.taskRepository;
    const tasks = await taskRepository.find({
      where: {
        relatedWorkflowInstanceId: workflowInstanceId,
      },
    });
    for (const task of tasks.filter((item) => !TERMINAL_TASK_STATUSES.has(item.status))) {
      this.applyStatusFields(task, TaskStatus.CANCELLED);
      const saved = await taskRepository.save(task);
      await this.addActivity(
        task.id,
        actorId,
        'task.workflow.cancel',
        null,
        { status: task.status },
        manager,
      );
      this.emitTaskEvent('task.updated', saved);
    }
  }

  async reassignWorkflowStepTasks(
    actorId: string,
    workflowInstanceId: string,
    stepInstanceId: string,
    assigneeId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const taskRepository = manager?.getRepository(TaskEntity) ?? this.taskRepository;
    const tasks = await taskRepository.find({
      where: {
        relatedWorkflowInstanceId: workflowInstanceId,
        relatedWorkflowStepId: stepInstanceId,
      },
    });
    for (const task of tasks) {
      const oldValue = this.taskSnapshot(task);
      task.assigneeId = assigneeId;
      const saved = await taskRepository.save(task);
      await this.addActivity(
        saved.id,
        actorId,
        'task.workflow.reassign',
        oldValue,
        this.taskSnapshot(saved),
        manager,
      );
      this.emitTaskEvent('task.updated', saved);
      await this.notify(assigneeId, 'task.assigned', 'Task assigned', saved.title, saved);
    }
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
    })).catch(() => this.logger.warn('Workflow task realtime delivery failed; reload retained task state.'));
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
}
