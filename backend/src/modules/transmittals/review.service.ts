import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { PaginatedResult, resolvePagination } from '@common/dto/pagination-query.dto';
import {
  TransmittalReviewEntity,
  TransmittalEntity,
  TransmittalDocumentEntity,
  TransmittalReviewStatus,
  TransmittalDocumentApprovalStatus,
  TransmittalStatus,
  TransmittalReviewResult,
} from '@entities/index';
import { AuditService } from '@modules/audit/audit.service';
import { NotificationsService } from '@modules/notifications/notifications.service';
import {
  DelegateReviewDto,
  ListReviewTasksDto,
  SubmitReviewDto,
} from './dto-transmittals';

type Actor = { id: string };

@Injectable()
export class ReviewService {
  private readonly logger = new Logger(ReviewService.name);

  constructor(
    @InjectRepository(TransmittalReviewEntity)
    private readonly reviewRepository: Repository<TransmittalReviewEntity>,
    @InjectRepository(TransmittalEntity)
    private readonly transmittalRepository: Repository<TransmittalEntity>,
    @InjectRepository(TransmittalDocumentEntity)
    private readonly documentRepository: Repository<TransmittalDocumentEntity>,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async startReview(reviewId: string, actor: Actor): Promise<TransmittalReviewEntity> {
    const review = await this.getReview(reviewId);

    if (review.reviewerId !== actor.id) {
      throw new BadRequestException({
        message: 'Only the assigned reviewer can start this review.',
        errorCode: 'REVIEW_NOT_ASSIGNED',
        suggestedAction: 'Contact the assigned reviewer.',
      });
    }

    if (review.status !== TransmittalReviewStatus.PENDING) {
      throw new BadRequestException({
        message: 'Review is not in pending status.',
        errorCode: 'REVIEW_NOT_PENDING',
        suggestedAction: 'This review has already been started or completed.',
      });
    }

    review.status = TransmittalReviewStatus.IN_PROGRESS;
    review.startedAt = new Date();

    const saved = await this.reviewRepository.save(review);

    await this.auditService.log({
      workspaceId: review.transmittal?.workspaceId ?? null,
      userId: actor.id,
      action: 'transmittal.review.start',
      resourceType: 'transmittal_review',
      resourceId: reviewId,
      details: { transmittalId: review.transmittalId },
    });

    return saved;
  }

  async submitReview(
    reviewId: string,
    actor: Actor,
    dto: SubmitReviewDto,
  ): Promise<TransmittalReviewEntity> {
    const review = await this.getReview(reviewId);

    if (review.reviewerId !== actor.id) {
      throw new BadRequestException({
        message: 'Only the assigned reviewer can submit this review.',
        errorCode: 'REVIEW_NOT_ASSIGNED',
        suggestedAction: 'Contact the assigned reviewer.',
      });
    }

    if (
      review.status !== TransmittalReviewStatus.IN_PROGRESS &&
      review.status !== TransmittalReviewStatus.PENDING
    ) {
      throw new BadRequestException({
        message: 'Review cannot be submitted in its current status.',
        errorCode: 'REVIEW_CANNOT_SUBMIT',
        suggestedAction: 'Start the review first.',
      });
    }

    review.status = TransmittalReviewStatus.COMPLETED;
    review.result = dto.result;
    review.comment = dto.comment ?? null;
    review.checklistResponses = dto.checklistResponses ?? {};
    review.completedAt = new Date();

    const saved = await this.reviewRepository.save(review);

    if (review.transmittalDocumentId) {
      const doc = await this.documentRepository.findOne({
        where: { id: review.transmittalDocumentId },
      });
      if (doc) {
        doc.approvalStatus = this.mapReviewResultToDocStatus(dto.result);
        await this.documentRepository.save(doc);
      }
    }

    await this.checkTransmittalCompletion(review.transmittalId);

    await this.auditService.log({
      workspaceId: review.transmittal?.workspaceId ?? null,
      userId: actor.id,
      action: 'transmittal.review.submit',
      resourceType: 'transmittal_review',
      resourceId: reviewId,
      details: { result: dto.result, transmittalId: review.transmittalId },
    });

    const transmittal = await this.transmittalRepository.findOne({
      where: { id: review.transmittalId },
    });
    if (transmittal) {
      await this.notificationsService.create({
        userId: transmittal.createdBy,
        type: 'transmittal.review.completed',
        title: 'Review Completed',
        message: `A review has been completed with result: ${dto.result}`,
        data: { transmittalId: review.transmittalId, reviewId },
      }).catch((err: Error) => {
        this.logger.warn(`Failed to send review completion notification: ${err.message}`);
      });
    }

    return saved;
  }

  async skipReview(
    reviewId: string,
    actor: Actor,
  ): Promise<TransmittalReviewEntity> {
    const review = await this.getReview(reviewId);

    if (review.reviewerId !== actor.id) {
      throw new BadRequestException({
        message: 'Only the assigned reviewer can skip this review.',
        errorCode: 'REVIEW_NOT_ASSIGNED',
        suggestedAction: 'Contact the assigned reviewer.',
      });
    }

    if (
      review.status === TransmittalReviewStatus.COMPLETED ||
      review.status === TransmittalReviewStatus.SKIPPED
    ) {
      throw new BadRequestException({
        message: 'Review has already been completed or skipped.',
        errorCode: 'REVIEW_CANNOT_SKIP',
        suggestedAction: 'This review is no longer actionable.',
      });
    }

    review.status = TransmittalReviewStatus.SKIPPED;

    const saved = await this.reviewRepository.save(review);

    await this.checkTransmittalCompletion(review.transmittalId);

    await this.auditService.log({
      workspaceId: review.transmittal?.workspaceId ?? null,
      userId: actor.id,
      action: 'transmittal.review.skip',
      resourceType: 'transmittal_review',
      resourceId: reviewId,
      details: { transmittalId: review.transmittalId },
    });

    return saved;
  }

  async getMyReviewTasks(
    actor: Actor,
    dto: ListReviewTasksDto,
  ): Promise<PaginatedResult<TransmittalReviewEntity>> {
    const { page, limit, skip } = resolvePagination(dto);

    const where: FindOptionsWhere<TransmittalReviewEntity> = {
      reviewerId: actor.id,
    };

    if (dto.status) {
      where.status = dto.status;
    }
    if (dto.transmittalId) {
      where.transmittalId = dto.transmittalId;
    }

    const queryBuilder = this.reviewRepository
      .createQueryBuilder('review')
      .where(where)
      .leftJoinAndSelect('review.transmittal', 'transmittal')
      .leftJoinAndSelect('review.transmittalDocument', 'document')
      .leftJoinAndSelect('document.file', 'file')
      .leftJoinAndSelect('review.reviewer', 'reviewer')
      .orderBy('review.createdAt', 'DESC')
      .skip(skip)
      .take(limit);

    if (dto.workspaceId) {
      queryBuilder.andWhere('transmittal.workspace_id = :workspaceId', {
        workspaceId: dto.workspaceId,
      });
    }

    const [items, total] = await queryBuilder.getManyAndCount();

    return { items, total, page, limit };
  }

  async getReviewDetail(reviewId: string): Promise<TransmittalReviewEntity> {
    const review = await this.reviewRepository.findOne({
      where: { id: reviewId },
      relations: [
        'transmittal',
        'transmittalDocument',
        'transmittalDocument.file',
        'reviewer',
      ],
    });

    if (!review) {
      throw new NotFoundException({
        message: 'Review not found.',
        errorCode: 'REVIEW_NOT_FOUND',
        suggestedAction: 'Check the review ID and retry.',
      });
    }

    return review;
  }

  async delegateReview(
    reviewId: string,
    actor: Actor,
    dto: DelegateReviewDto,
  ): Promise<TransmittalReviewEntity> {
    const review = await this.getReview(reviewId);

    if (review.reviewerId !== actor.id) {
      if (review.createdBy !== actor.id) {
        const transmittal = await this.transmittalRepository.findOne({
          where: { id: review.transmittalId },
        });
        if (!transmittal || transmittal.createdBy !== actor.id) {
          throw new BadRequestException({
            message: 'Only the assigned reviewer, review creator, or transmittal creator can delegate a review.',
            errorCode: 'DELEGATE_NOT_ALLOWED',
            suggestedAction: 'Request the assigned reviewer to delegate.',
          });
        }
      }
    }

    if (
      review.status === TransmittalReviewStatus.COMPLETED ||
      review.status === TransmittalReviewStatus.SKIPPED
    ) {
      throw new BadRequestException({
        message: 'Cannot delegate a completed or skipped review.',
        errorCode: 'REVIEW_CANNOT_DELEGATE',
        suggestedAction: 'This review is already complete.',
      });
    }

    review.reviewerId = dto.delegateToUserId;
    review.status = TransmittalReviewStatus.PENDING;
    review.startedAt = null;

    const saved = await this.reviewRepository.save(review);

    await this.auditService.log({
      workspaceId: review.transmittal?.workspaceId ?? null,
      userId: actor.id,
      action: 'transmittal.review.delegate',
      resourceType: 'transmittal_review',
      resourceId: reviewId,
      details: {
        fromUserId: actor.id,
        toUserId: dto.delegateToUserId,
        transmittalId: review.transmittalId,
      },
    });

    await this.notificationsService.create({
      userId: dto.delegateToUserId,
      type: 'transmittal.review.delegated',
      title: 'Review Delegated to You',
      message: 'A review has been delegated to you.',
      data: { transmittalId: review.transmittalId, reviewId },
    }).catch((err: Error) => {
      this.logger.warn(`Failed to send delegate notification: ${err.message}`);
    });

    return saved;
  }

  private async getReview(id: string): Promise<TransmittalReviewEntity> {
    const review = await this.reviewRepository.findOne({
      where: { id },
      relations: ['transmittal'],
    });
    if (!review) {
      throw new NotFoundException({
        message: 'Review not found.',
        errorCode: 'REVIEW_NOT_FOUND',
        suggestedAction: 'Check the review ID and retry.',
      });
    }
    return review;
  }

  private mapReviewResultToDocStatus(
    result: TransmittalReviewResult,
  ): TransmittalDocumentApprovalStatus {
    switch (result) {
      case TransmittalReviewResult.APPROVED:
        return TransmittalDocumentApprovalStatus.APPROVED;
      case TransmittalReviewResult.APPROVED_WITH_COMMENTS:
        return TransmittalDocumentApprovalStatus.APPROVED_WITH_COMMENTS;
      case TransmittalReviewResult.REVISE_AND_RESUBMIT:
        return TransmittalDocumentApprovalStatus.REVISE_AND_RESUBMIT;
      case TransmittalReviewResult.REJECTED:
        return TransmittalDocumentApprovalStatus.REJECTED;
      case TransmittalReviewResult.NO_COMMENT:
        return TransmittalDocumentApprovalStatus.NO_OBJECTION;
      default:
        return TransmittalDocumentApprovalStatus.PENDING;
    }
  }

  private async checkTransmittalCompletion(transmittalId: string): Promise<void> {
    const reviews = await this.reviewRepository.find({
      where: { transmittalId },
    });

    const allFinished = reviews.every(
      (r) =>
        r.status === TransmittalReviewStatus.COMPLETED ||
        r.status === TransmittalReviewStatus.SKIPPED,
    );

    const hasCompleted = reviews.some(
      (r) => r.status === TransmittalReviewStatus.COMPLETED,
    );

    if (allFinished) {
      await this.transmittalRepository.update(transmittalId, {
        status: hasCompleted
          ? TransmittalStatus.RESPONDED
          : TransmittalStatus.PARTIALLY_RESPONDED,
      });
    } else if (hasCompleted && reviews.length > 0) {
      await this.transmittalRepository.update(transmittalId, {
        status: TransmittalStatus.PARTIALLY_RESPONDED,
      });
    }

    const inProgress = reviews.some(
      (r) => r.status === TransmittalReviewStatus.IN_PROGRESS,
    );
    if (inProgress) {
      const transmittal = await this.transmittalRepository.findOne({
        where: { id: transmittalId },
      });
      if (
        transmittal &&
        (transmittal.status === TransmittalStatus.SENT ||
          transmittal.status === TransmittalStatus.DELIVERED)
      ) {
        await this.transmittalRepository.update(transmittalId, {
          status: TransmittalStatus.UNDER_REVIEW,
        });
      }
    }
  }
}
