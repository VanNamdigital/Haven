import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  CapabilityResourceWorkspaceRegistry,
  type CapabilityBusinessResourceKind,
  type CapabilityResourceWorkspaceLookup,
} from '@modules/capabilities/capability-resource-workspace.registry';
import {
  TransmittalCommentEntity,
  TransmittalEntity,
  TransmittalReviewEntity,
} from '@entities/index';
import { Repository } from 'typeorm';

/** Business-owned canonical workspace lookup for transmittal resources. */
@Injectable()
export class TransmittalCapabilityWorkspaceLookup
  implements CapabilityResourceWorkspaceLookup, OnModuleInit
{
  readonly resourceKinds = ['transmittal', 'review', 'comment'] as const;

  constructor(
    @InjectRepository(TransmittalEntity)
    private readonly transmittalRepository: Repository<TransmittalEntity>,
    @InjectRepository(TransmittalReviewEntity)
    private readonly reviewRepository: Repository<TransmittalReviewEntity>,
    @InjectRepository(TransmittalCommentEntity)
    private readonly commentRepository: Repository<TransmittalCommentEntity>,
    private readonly registry: CapabilityResourceWorkspaceRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async resolveWorkspaceId(
    resourceKind: CapabilityBusinessResourceKind,
    resourceId: string,
  ): Promise<string | null> {
    if (resourceKind === 'transmittal') {
      const transmittal = await this.transmittalRepository.findOne({
        where: { id: resourceId },
        select: { id: true, workspaceId: true },
      });
      return transmittal?.workspaceId ?? null;
    }

    if (resourceKind === 'review') {
      const review = await this.reviewRepository.findOne({
        where: { id: resourceId },
        relations: { transmittal: true },
      });
      return review?.transmittal?.workspaceId ?? null;
    }

    if (resourceKind === 'comment') {
      const comment = await this.commentRepository.findOne({
        where: { id: resourceId },
        relations: { transmittal: true },
      });
      return comment?.transmittal?.workspaceId ?? null;
    }

    return null;
  }
}
