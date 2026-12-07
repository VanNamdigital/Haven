import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  CapabilityResourceWorkspaceRegistry,
  type CapabilityBusinessResourceKind,
  type CapabilityResourceWorkspaceLookup,
} from '@modules/capabilities/capability-resource-workspace.registry';
import { WorkflowInstanceEntity, WorkflowTemplateEntity } from '@entities/index';
import { Repository } from 'typeorm';

/** Business-owned canonical workspace lookup for the CapabilityGuard. */
@Injectable()
export class WorkflowCapabilityWorkspaceLookup
  implements CapabilityResourceWorkspaceLookup, OnModuleInit
{
  readonly resourceKinds = ['workflow-instance', 'workflow-template'] as const;

  constructor(
    @InjectRepository(WorkflowInstanceEntity)
    private readonly instanceRepository: Repository<WorkflowInstanceEntity>,
    @InjectRepository(WorkflowTemplateEntity)
    private readonly templateRepository: Repository<WorkflowTemplateEntity>,
    private readonly registry: CapabilityResourceWorkspaceRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async resolveWorkspaceId(
    resourceKind: CapabilityBusinessResourceKind,
    resourceId: string,
  ): Promise<string | null> {
    if (resourceKind === 'workflow-instance') {
      const instance = await this.instanceRepository.findOne({
        where: { id: resourceId },
        select: { id: true, workspaceId: true },
      });
      return instance?.workspaceId ?? null;
    }

    if (resourceKind === 'workflow-template') {
      const template = await this.templateRepository.findOne({
        where: { id: resourceId },
        select: { id: true, workspaceId: true },
      });
      return template?.workspaceId ?? null;
    }

    return null;
  }
}
