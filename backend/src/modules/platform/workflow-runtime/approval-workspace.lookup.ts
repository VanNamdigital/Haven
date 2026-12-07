import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApprovalWorkflowInstanceEntity } from '@entities/approval-workflow-instance.entity';
import {
  CapabilityResourceWorkspaceRegistry,
  type CapabilityBusinessResourceKind,
  type CapabilityResourceWorkspaceLookup,
} from '@common/resource-workspace/resource-workspace.registry';

@Injectable()
export class ApprovalWorkspaceLookup implements CapabilityResourceWorkspaceLookup, OnModuleInit {
  readonly resourceKinds = ['approval-instance'] as const;
  constructor(
    @InjectRepository(ApprovalWorkflowInstanceEntity)
    private readonly instances: Repository<ApprovalWorkflowInstanceEntity>,
    private readonly registry: CapabilityResourceWorkspaceRegistry,
  ) {}
  onModuleInit() {
    this.registry.register(this);
  }
  async resolveWorkspaceId(_kind: CapabilityBusinessResourceKind, resourceId: string) {
    return (
      (
        await this.instances.findOne({
          where: { id: resourceId },
          select: { id: true, workspaceId: true },
        })
      )?.workspaceId ?? null
    );
  }
}
