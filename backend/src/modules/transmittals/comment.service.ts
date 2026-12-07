import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { PaginatedResult, PaginationQueryDto, resolvePagination } from '@common/dto/pagination-query.dto';
import {
  TransmittalCommentEntity,
  TransmittalEntity,
  TransmittalDocumentEntity,
  TransmittalCommentStatus,
  TransmittalCommentType,
  TransmittalPriority,
} from '@entities/index';
import { AuditService } from '@modules/audit/audit.service';
import { NotificationsService } from '@modules/notifications/notifications.service';
import {
  CreateCommentDto,
  CommentRegisterQueryDto,
} from './dto-transmittals';

type Actor = { id: string };

@Injectable()
export class CommentService {
  private readonly logger = new Logger(CommentService.name);

  constructor(
    @InjectRepository(TransmittalCommentEntity)
    private readonly commentRepository: Repository<TransmittalCommentEntity>,
    @InjectRepository(TransmittalEntity)
    private readonly transmittalRepository: Repository<TransmittalEntity>,
    @InjectRepository(TransmittalDocumentEntity)
    private readonly documentRepository: Repository<TransmittalDocumentEntity>,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async create(
    transmittalId: string,
    actor: Actor,
    dto: CreateCommentDto,
  ): Promise<TransmittalCommentEntity> {
    const transmittal = await this.transmittalRepository.findOne({
      where: { id: transmittalId },
    });
    if (!transmittal) {
      throw new NotFoundException({
        message: 'Transmittal not found.',
        errorCode: 'TRANSMITTAL_NOT_FOUND',
        suggestedAction: 'Check the transmittal ID and retry.',
      });
    }

    if (dto.parentCommentId) {
      const parent = await this.commentRepository.findOne({
        where: { id: dto.parentCommentId, transmittalId },
      });
      if (!parent) {
        throw new NotFoundException({
          message: 'Parent comment not found.',
          errorCode: 'COMMENT_NOT_FOUND',
          suggestedAction: 'Check the parent comment ID and retry.',
        });
      }
    }

    if (dto.transmittalDocumentId) {
      const doc = await this.documentRepository.findOne({
        where: { id: dto.transmittalDocumentId, transmittalId },
      });
      if (!doc) {
        throw new NotFoundException({
          message: 'Document not found in this transmittal.',
          errorCode: 'TRANSMITTAL_DOCUMENT_NOT_FOUND',
          suggestedAction: 'Check the document ID and retry.',
        });
      }
    }

    const comment = this.commentRepository.create({
      transmittalId,
      transmittalDocumentId: dto.transmittalDocumentId ?? null,
      reviewId: dto.reviewId ?? null,
      parentCommentId: dto.parentCommentId ?? null,
      authorId: actor.id,
      commentType: dto.commentType ?? TransmittalCommentType.GENERAL,
      content: dto.content,
      priority: dto.priority ?? TransmittalPriority.NORMAL,
      severity: dto.severity ?? null,
      mentionedUserIds: dto.mentionedUserIds ?? [],
    });

    const saved = await this.commentRepository.save(comment);

    await this.auditService.log({
      workspaceId: transmittal.workspaceId,
      userId: actor.id,
      action: 'transmittal.comment.create',
      resourceType: 'transmittal',
      resourceId: transmittalId,
      details: { commentId: saved.id },
    });

    const mentioned = dto.mentionedUserIds ?? [];
    for (const mentionedUserId of mentioned) {
      await this.notificationsService.create({
        userId: mentionedUserId,
        type: 'transmittal.comment.mention',
        title: 'You were mentioned in a comment',
        message: `${actor.id} mentioned you in a transmittal comment`,
        data: { transmittalId, commentId: saved.id },
      }).catch((err: Error) => {
        this.logger.warn(`Failed to send mention notification: ${err.message}`);
      });
    }

    if (transmittal.createdBy && transmittal.createdBy !== actor.id) {
      await this.notificationsService.create({
        userId: transmittal.createdBy,
        type: 'transmittal.comment.created',
        title: 'New Comment on Transmittal',
        message: `A new comment has been added to transmittal ${transmittal.transmittalNumber}`,
        data: { transmittalId, commentId: saved.id },
      }).catch((err: Error) => {
        this.logger.warn(`Failed to send comment notification: ${err.message}`);
      });
    }

    return saved;
  }

  async reply(
    commentId: string,
    actor: Actor,
    dto: CreateCommentDto,
  ): Promise<TransmittalCommentEntity> {
    const parent = await this.commentRepository.findOne({
      where: { id: commentId },
    });
    if (!parent) {
      throw new NotFoundException({
        message: 'Original comment not found.',
        errorCode: 'COMMENT_NOT_FOUND',
        suggestedAction: 'Check the comment ID and retry.',
      });
    }

    const replyComment = this.commentRepository.create({
      transmittalId: parent.transmittalId,
      transmittalDocumentId: dto.transmittalDocumentId ?? null,
      reviewId: dto.reviewId ?? null,
      parentCommentId: commentId,
      authorId: actor.id,
      commentType: dto.commentType ?? TransmittalCommentType.GENERAL,
      content: dto.content,
      priority: dto.priority ?? TransmittalPriority.NORMAL,
      severity: dto.severity ?? null,
      mentionedUserIds: dto.mentionedUserIds ?? [],
    });

    const saved = await this.commentRepository.save(replyComment);

    const transmittal = await this.transmittalRepository.findOne({
      where: { id: parent.transmittalId },
    });

    await this.auditService.log({
      workspaceId: transmittal?.workspaceId ?? null,
      userId: actor.id,
      action: 'transmittal.comment.reply',
      resourceType: 'transmittal',
      resourceId: parent.transmittalId,
      details: { commentId: saved.id, parentCommentId: commentId },
    });

    const mentioned = dto.mentionedUserIds ?? [];
    for (const mentionedUserId of mentioned) {
      await this.notificationsService.create({
        userId: mentionedUserId,
        type: 'transmittal.comment.mention',
        title: 'You were mentioned in a reply',
        message: `${actor.id} mentioned you in a transmittal comment reply`,
        data: { transmittalId: parent.transmittalId, commentId: saved.id },
      }).catch((err: Error) => {
        this.logger.warn(`Failed to send reply mention notification: ${err.message}`);
      });
    }

    return saved;
  }

  async resolve(
    commentId: string,
    actor: Actor,
  ): Promise<TransmittalCommentEntity> {
    const comment = await this.getComment(commentId);

    if (comment.status === TransmittalCommentStatus.RESOLVED) {
      throw new BadRequestException({
        message: 'Comment is already resolved.',
        errorCode: 'COMMENT_ALREADY_RESOLVED',
        suggestedAction: 'This comment has already been resolved.',
      });
    }

    comment.status = TransmittalCommentStatus.RESOLVED;
    comment.resolvedAt = new Date();
    comment.resolvedBy = actor.id;

    const saved = await this.commentRepository.save(comment);

    await this.auditService.log({
      workspaceId: comment.transmittal?.workspaceId ?? null,
      userId: actor.id,
      action: 'transmittal.comment.resolve',
      resourceType: 'transmittal_comment',
      resourceId: commentId,
      details: { transmittalId: comment.transmittalId },
    });

    return saved;
  }

  async reopen(
    commentId: string,
    actor: Actor,
  ): Promise<TransmittalCommentEntity> {
    const comment = await this.getComment(commentId);

    if (comment.status !== TransmittalCommentStatus.RESOLVED) {
      throw new BadRequestException({
        message: 'Only resolved comments can be reopened.',
        errorCode: 'COMMENT_NOT_RESOLVED',
        suggestedAction: 'This comment is not in resolved status.',
      });
    }

    comment.status = TransmittalCommentStatus.REOPENED;
    comment.resolvedAt = null;
    comment.resolvedBy = null;

    const saved = await this.commentRepository.save(comment);

    await this.auditService.log({
      workspaceId: comment.transmittal?.workspaceId ?? null,
      userId: actor.id,
      action: 'transmittal.comment.reopen',
      resourceType: 'transmittal_comment',
      resourceId: commentId,
      details: { transmittalId: comment.transmittalId },
    });

    return saved;
  }

  async getByTransmittal(
    transmittalId: string,
    pagination?: PaginationQueryDto,
  ): Promise<PaginatedResult<TransmittalCommentEntity>> {
    const { page, limit, skip } = resolvePagination(pagination ?? {});

    const [items, total] = await this.commentRepository.findAndCount({
      where: { transmittalId, parentCommentId: IsNull() },
      relations: ['author', 'transmittalDocument', 'resolvedByUser'],
      order: { createdAt: 'DESC' },
      skip,
      take: limit,
    });

    return { items, total, page, limit };
  }

  async getCommentRegister(
    dto: CommentRegisterQueryDto,
  ): Promise<PaginatedResult<TransmittalCommentEntity>> {
    const { page, limit, skip } = resolvePagination(dto);

    if (!dto.workspaceId && !dto.status && !dto.commentType && !dto.authorId) {
      throw new BadRequestException({
        message: 'At least one filter is required for the comment register.',
        errorCode: 'COMMENT_REGISTER_NO_FILTER',
        suggestedAction: 'Provide at least one of: workspaceId, status, commentType, or authorId.',
      });
    }

    const queryBuilder = this.commentRepository
      .createQueryBuilder('comment')
      .leftJoinAndSelect('comment.transmittal', 'transmittal')
      .leftJoinAndSelect('comment.transmittalDocument', 'document')
      .leftJoinAndSelect('comment.author', 'author')
      .leftJoinAndSelect('document.file', 'file')
      .orderBy('comment.createdAt', 'DESC')
      .skip(skip)
      .take(limit);

    let hasCondition = false;

    if (dto.workspaceId) {
      queryBuilder.andWhere('transmittal.workspace_id = :workspaceId', {
        workspaceId: dto.workspaceId,
      });
      hasCondition = true;
    }
    if (dto.status) {
      queryBuilder.andWhere('comment.status = :status', { status: dto.status });
      hasCondition = true;
    }
    if (dto.commentType) {
      queryBuilder.andWhere('comment.comment_type = :commentType', {
        commentType: dto.commentType,
      });
      hasCondition = true;
    }
    if (dto.authorId) {
      queryBuilder.andWhere('comment.author_id = :authorId', {
        authorId: dto.authorId,
      });
      hasCondition = true;
    }

    if (!hasCondition) {
      queryBuilder.where('comment.id IS NOT NULL');
    }

    const [items, total] = await queryBuilder.getManyAndCount();

    return { items, total, page, limit };
  }

  async getReplies(commentId: string): Promise<TransmittalCommentEntity[]> {
    return this.commentRepository.find({
      where: { parentCommentId: commentId },
      relations: ['author'],
      order: { createdAt: 'ASC' },
    });
  }

  private async getComment(id: string): Promise<TransmittalCommentEntity> {
    const comment = await this.commentRepository.findOne({
      where: { id },
      relations: ['transmittal'],
    });
    if (!comment) {
      throw new NotFoundException({
        message: 'Comment not found.',
        errorCode: 'COMMENT_NOT_FOUND',
        suggestedAction: 'Check the comment ID and retry.',
      });
    }
    return comment;
  }
}
