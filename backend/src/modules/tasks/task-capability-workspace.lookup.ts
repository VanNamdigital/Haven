import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  CapabilityResourceWorkspaceRegistry,
  type CapabilityBusinessResourceKind,
  type CapabilityResourceWorkspaceLookup,
} from '@modules/capabilities/capability-resource-workspace.registry';
import { TaskBoardEntity, TaskEntity } from '@entities/index';
import { Repository } from 'typeorm';

/** Business-owned canonical workspace lookup for task resources. */
@Injectable()
export class TaskCapabilityWorkspaceLookup
  implements CapabilityResourceWorkspaceLookup, OnModuleInit
{
  readonly resourceKinds = ['task', 'task-board'] as const;

  constructor(
    @InjectRepository(TaskEntity)
    private readonly taskRepository: Repository<TaskEntity>,
    @InjectRepository(TaskBoardEntity)
    private readonly boardRepository: Repository<TaskBoardEntity>,
    private readonly registry: CapabilityResourceWorkspaceRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async resolveWorkspaceId(
    resourceKind: CapabilityBusinessResourceKind,
    resourceId: string,
  ): Promise<string | null> {
    if (resourceKind === 'task') {
      const task = await this.taskRepository.findOne({
        where: { id: resourceId },
        select: { id: true, workspaceId: true },
      });
      return task?.workspaceId ?? null;
    }

    if (resourceKind === 'task-board') {
      const board = await this.boardRepository.findOne({
        where: { id: resourceId },
        select: { id: true, workspaceId: true },
      });
      return board?.workspaceId ?? null;
    }

    return null;
  }
}
