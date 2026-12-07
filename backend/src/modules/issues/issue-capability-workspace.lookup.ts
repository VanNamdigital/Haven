import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  CapabilityResourceWorkspaceRegistry,
  type CapabilityBusinessResourceKind,
  type CapabilityResourceWorkspaceLookup,
} from '@modules/capabilities/capability-resource-workspace.registry';
import { IssueAttachmentEntity, IssueEntity, IssueMessageEntity } from '@entities/index';
import { Repository } from 'typeorm';

/** Business-owned canonical workspace lookup for issue resources. */
@Injectable()
export class IssueCapabilityWorkspaceLookup
  implements CapabilityResourceWorkspaceLookup, OnModuleInit
{
  readonly resourceKinds = ['issue', 'issue-message', 'issue-attachment'] as const;

  constructor(
    @InjectRepository(IssueEntity)
    private readonly issueRepository: Repository<IssueEntity>,
    @InjectRepository(IssueMessageEntity)
    private readonly messageRepository: Repository<IssueMessageEntity>,
    @InjectRepository(IssueAttachmentEntity)
    private readonly attachmentRepository: Repository<IssueAttachmentEntity>,
    private readonly registry: CapabilityResourceWorkspaceRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async resolveWorkspaceId(
    resourceKind: CapabilityBusinessResourceKind,
    resourceId: string,
  ): Promise<string | null> {
    if (resourceKind === 'issue') {
      const issue = await this.issueRepository.findOne({
        where: { id: resourceId },
        select: { id: true, workspaceId: true },
      });
      return issue?.workspaceId ?? null;
    }

    if (resourceKind === 'issue-message') {
      const message = await this.messageRepository.findOne({
        where: { id: resourceId },
        relations: { issue: true },
      });
      return message?.issue?.workspaceId ?? null;
    }

    if (resourceKind === 'issue-attachment') {
      const attachment = await this.attachmentRepository.findOne({
        where: { id: resourceId },
        relations: { issue: true },
      });
      return attachment?.issue?.workspaceId ?? null;
    }

    return null;
  }
}
