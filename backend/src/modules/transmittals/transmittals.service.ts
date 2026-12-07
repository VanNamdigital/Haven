import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Inject,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, FindOptionsWhere, Repository } from 'typeorm';
import { PaginatedResult, resolvePagination } from '@common/dto/pagination-query.dto';
import {
  FileEntity,
  FileVersionEntity,
  TransmittalEntity,
  TransmittalDocumentEntity,
  TransmittalRecipientEntity,
  TransmittalReviewEntity,
  WorkspaceEntity,
  TransmittalStatus,
  TransmittalRecipientType,
  TransmittalReviewStatus,
  TransmittalReviewType,
  TransmittalDocumentApprovalStatus,
  RequiredResponse,
  TransmittalConfidentiality,
  TransmittalPriority,
} from '@entities/index';
import { isAvailableAntivirusScanStatus } from '@modules/files/upload-antivirus-policy';
import { AuditService } from '@modules/audit/audit.service';
import { createDomainEvent } from '@platform/events/domain-event';
import { EVENT_PUBLISHER_PORT, type EventPublisherPort } from '@platform/ports';
import {
  CreateTransmittalDto,
  UpdateTransmittalDto,
  AddDocumentDto,
  AddRecipientDto,
  ListTransmittalsDto,
  RecallTransmittalDto,
  CancelTransmittalDto,
} from './dto-transmittals';
import { resolvePinnedFileVersionId } from './transmittal-document-version';

type Actor = { id: string };

@Injectable()
export class TransmittalsService {
  constructor(
    @InjectRepository(TransmittalEntity)
    private readonly transmittalRepository: Repository<TransmittalEntity>,
    @InjectRepository(TransmittalDocumentEntity)
    private readonly documentRepository: Repository<TransmittalDocumentEntity>,
    @InjectRepository(TransmittalRecipientEntity)
    private readonly recipientRepository: Repository<TransmittalRecipientEntity>,
    @InjectRepository(TransmittalReviewEntity)
    private readonly reviewRepository: Repository<TransmittalReviewEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly fileVersionRepository: Repository<FileVersionEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
    @Inject(EVENT_PUBLISHER_PORT)
    private readonly eventPublisher: EventPublisherPort,
  ) {}

  async create(actor: Actor, dto: CreateTransmittalDto): Promise<TransmittalEntity> {
    await this.getWorkspace(dto.workspaceId);

    const transmittal = this.transmittalRepository.create({
      workspaceId: dto.workspaceId,
      transmittalNumber: '',
      title: dto.title,
      type: dto.type,
      purpose: dto.purpose,
      description: dto.description ?? null,
      priority: dto.priority ?? TransmittalPriority.NORMAL,
      confidentiality: dto.confidentiality ?? TransmittalConfidentiality.INTERNAL,
      senderOrgName: dto.senderOrgName ?? null,
      recipientOrgName: dto.recipientOrgName ?? null,
      responseDueDate: dto.responseDueDate ? new Date(dto.responseDueDate) : null,
      referenceNumber: dto.referenceNumber ?? null,
      contractPackage: dto.contractPackage ?? null,
      discipline: dto.discipline ?? null,
      tags: dto.tags ?? [],
      previousTransmittalId: dto.previousTransmittalId ?? null,
      status: TransmittalStatus.DRAFT,
      createdBy: actor.id,
    });

    const saved = await this.transmittalRepository.save(transmittal);

    await this.auditService.log({
      workspaceId: dto.workspaceId,
      userId: actor.id,
      action: 'transmittal.create',
      resourceType: 'transmittal',
      resourceId: saved.id,
      details: { title: dto.title, type: dto.type, purpose: dto.purpose },
    });

    return saved;
  }

  async update(
    transmittalId: string,
    actor: Actor,
    dto: UpdateTransmittalDto,
  ): Promise<TransmittalEntity> {
    const transmittal = await this.getTransmittal(transmittalId);
    this.assertDraftOnly(transmittal);

    const previous: Record<string, unknown> = {};

    if (dto.title !== undefined) { previous.title = transmittal.title; transmittal.title = dto.title; }
    if (dto.type !== undefined) { previous.type = transmittal.type; transmittal.type = dto.type; }
    if (dto.purpose !== undefined) { previous.purpose = transmittal.purpose; transmittal.purpose = dto.purpose; }
    if (dto.description !== undefined) { previous.description = transmittal.description; transmittal.description = dto.description; }
    if (dto.priority !== undefined) { previous.priority = transmittal.priority; transmittal.priority = dto.priority; }
    if (dto.confidentiality !== undefined) { previous.confidentiality = transmittal.confidentiality; transmittal.confidentiality = dto.confidentiality; }
    if (dto.senderOrgName !== undefined) { previous.senderOrgName = transmittal.senderOrgName; transmittal.senderOrgName = dto.senderOrgName; }
    if (dto.recipientOrgName !== undefined) { previous.recipientOrgName = transmittal.recipientOrgName; transmittal.recipientOrgName = dto.recipientOrgName; }
    if (dto.responseDueDate !== undefined) {
      previous.responseDueDate = transmittal.responseDueDate;
      transmittal.responseDueDate = dto.responseDueDate ? new Date(dto.responseDueDate) : null;
    }
    if (dto.referenceNumber !== undefined) { previous.referenceNumber = transmittal.referenceNumber; transmittal.referenceNumber = dto.referenceNumber; }
    if (dto.contractPackage !== undefined) { previous.contractPackage = transmittal.contractPackage; transmittal.contractPackage = dto.contractPackage; }
    if (dto.discipline !== undefined) { previous.discipline = transmittal.discipline; transmittal.discipline = dto.discipline; }
    if (dto.tags !== undefined) { previous.tags = transmittal.tags; transmittal.tags = dto.tags; }
    transmittal.updatedBy = actor.id;

    const saved = await this.transmittalRepository.save(transmittal);

    const updated: Record<string, unknown> = {};
    for (const key of Object.keys(dto)) {
      if (key in saved) {
        updated[key] = (saved as unknown as Record<string, unknown>)[key];
      }
    }

    await this.auditService.log({
      workspaceId: transmittal.workspaceId,
      userId: actor.id,
      action: 'transmittal.update',
      resourceType: 'transmittal',
      resourceId: saved.id,
      details: { previous, updated },
    });

    return saved;
  }

  async addDocument(
    transmittalId: string,
    actor: Actor,
    dto: AddDocumentDto,
  ): Promise<TransmittalDocumentEntity> {
    const transmittal = await this.getTransmittal(transmittalId);
    this.assertDraftOnly(transmittal);

    const file = await this.fileRepository.findOne({
      where: { id: dto.fileId, workspaceId: transmittal.workspaceId, isDeleted: false },
    });
    if (!file) {
      throw new NotFoundException({
        message: 'File not found in this workspace.',
        errorCode: 'FILE_NOT_FOUND',
        suggestedAction: 'Check the file ID and retry.',
      });
    }

    if (!isAvailableAntivirusScanStatus(file.antivirusScanStatus)) {
      throw new ForbiddenException({
        message: 'File has not passed antivirus scan and cannot be added to a transmittal.',
        errorCode: 'FILE_SCAN_REQUIRED',
        suggestedAction: 'Wait for the antivirus scan to complete or upload a clean file.',
      });
    }

    if (file.lockedBy && file.lockedBy !== actor.id) {
      throw new ConflictException({
        message: 'File is locked by another user and cannot be added.',
        errorCode: 'FILE_LOCKED',
        suggestedAction: 'Wait for the file to be unlocked or request an override.',
      });
    }

    const fileVersionId = await this.resolvePinnedFileVersionId(file, dto.fileVersionId);

    const sortOrder = await this.documentRepository.count({
      where: { transmittalId },
    });

    const doc = this.documentRepository.create({
      transmittalId,
      fileId: dto.fileId,
      fileVersionId,
      documentCode: dto.documentCode ?? null,
      purposeOfIssue: dto.purposeOfIssue ?? null,
      requiredResponse: dto.requiredResponse ?? RequiredResponse.REVIEW_AND_APPROVE,
      reviewerId: dto.reviewerId ?? null,
      reviewDueDate: dto.reviewDueDate ? new Date(dto.reviewDueDate) : null,
      sortOrder,
      createdBy: actor.id,
    });

    const saved = await this.documentRepository.save(doc);

    await this.auditService.log({
      workspaceId: transmittal.workspaceId,
      userId: actor.id,
      action: 'transmittal.document.add',
      resourceType: 'transmittal',
      resourceId: transmittalId,
      details: { documentId: saved.id, fileId: dto.fileId, fileVersionId },
    });

    return saved;
  }

  async removeDocument(
    transmittalId: string,
    documentId: string,
    actor: Actor,
  ): Promise<void> {
    const transmittal = await this.getTransmittal(transmittalId);
    this.assertDraftOnly(transmittal);

    const doc = await this.documentRepository.findOne({
      where: { id: documentId, transmittalId },
    });
    if (!doc) {
      throw new NotFoundException({
        message: 'Document not found in this transmittal.',
        errorCode: 'TRANSMITTAL_DOCUMENT_NOT_FOUND',
        suggestedAction: 'Check the document ID and retry.',
      });
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(TransmittalReviewEntity).update(
        { transmittalDocumentId: documentId },
        { status: TransmittalReviewStatus.SKIPPED },
      );
      await manager.getRepository(TransmittalDocumentEntity).remove(doc);
    });

    await this.auditService.log({
      workspaceId: transmittal.workspaceId,
      userId: actor.id,
      action: 'transmittal.document.remove',
      resourceType: 'transmittal',
      resourceId: transmittalId,
      details: { documentId },
    });
  }

  async addRecipient(
    transmittalId: string,
    actor: Actor,
    dto: AddRecipientDto,
  ): Promise<TransmittalRecipientEntity> {
    const transmittal = await this.getTransmittal(transmittalId);
    this.assertDraftOnly(transmittal);

    if (dto.recipientType === TransmittalRecipientType.TO_USER && !dto.recipientUserId) {
      throw new BadRequestException({
        message: 'Recipient user ID is required for user recipient types.',
        errorCode: 'RECIPIENT_USER_REQUIRED',
        suggestedAction: 'Provide a recipientUserId for TO_USER recipient type.',
      });
    }

    const recipient = this.recipientRepository.create({
      transmittalId,
      recipientType: dto.recipientType,
      recipientUserId: dto.recipientUserId ?? null,
      recipientOrgName: dto.recipientOrgName ?? null,
      recipientEmail: dto.recipientEmail ?? null,
      isPrimary: dto.isPrimary ?? false,
    });

    const saved = await this.recipientRepository.save(recipient);

    await this.auditService.log({
      workspaceId: transmittal.workspaceId,
      userId: actor.id,
      action: 'transmittal.recipient.add',
      resourceType: 'transmittal',
      resourceId: transmittalId,
      details: { recipientId: saved.id, recipientType: dto.recipientType },
    });

    return saved;
  }

  async removeRecipient(
    transmittalId: string,
    recipientId: string,
    actor: Actor,
  ): Promise<void> {
    const transmittal = await this.getTransmittal(transmittalId);
    this.assertDraftOnly(transmittal);

    const recipient = await this.recipientRepository.findOne({
      where: { id: recipientId, transmittalId },
    });
    if (!recipient) {
      throw new NotFoundException({
        message: 'Recipient not found in this transmittal.',
        errorCode: 'TRANSMITTAL_RECIPIENT_NOT_FOUND',
        suggestedAction: 'Check the recipient ID and retry.',
      });
    }

    await this.recipientRepository.remove(recipient);

    await this.auditService.log({
      workspaceId: transmittal.workspaceId,
      userId: actor.id,
      action: 'transmittal.recipient.remove',
      resourceType: 'transmittal',
      resourceId: transmittalId,
      details: { recipientId },
    });
  }

  async send(transmittalId: string, actor: Actor): Promise<TransmittalEntity> {
    const transmittal = await this.getTransmittal(transmittalId);
    this.assertDraftOnly(transmittal);

    const [docCount, recipientCount] = await Promise.all([
      this.documentRepository.count({ where: { transmittalId } }),
      this.recipientRepository.count({ where: { transmittalId } }),
    ]);

    if (docCount === 0) {
      throw new BadRequestException({
        message: 'Cannot send a transmittal without documents.',
        errorCode: 'TRANSMITTAL_NO_DOCUMENTS',
        suggestedAction: 'Add at least one document before sending.',
      });
    }

    if (recipientCount === 0) {
      throw new BadRequestException({
        message: 'Cannot send a transmittal without recipients.',
        errorCode: 'TRANSMITTAL_NO_RECIPIENTS',
        suggestedAction: 'Add at least one recipient before sending.',
      });
    }

    const workspace = await this.getWorkspace(transmittal.workspaceId);
    const now = new Date();

    const saved = await this.dataSource.transaction(async (manager) => {
      const transmittalNumber = await this.generateTransmittalNumber(
        manager,
        transmittal.workspaceId,
        workspace,
        transmittal.discipline,
      );

      transmittal.transmittalNumber = transmittalNumber;
      transmittal.status = TransmittalStatus.SENT;
      transmittal.sentDate = now;
      transmittal.senderUserId = actor.id;
      transmittal.updatedBy = actor.id;

      const savedTransmittal = await manager.getRepository(TransmittalEntity).save(transmittal);

      const documents = await manager.getRepository(TransmittalDocumentEntity).find({
        where: { transmittalId },
        relations: ['reviewer'],
      });

      const reviews: TransmittalReviewEntity[] = [];
      for (const doc of documents) {
        await this.pinDocumentVersionForIssue(manager, transmittal.workspaceId, doc);
        doc.approvalStatus = TransmittalDocumentApprovalStatus.UNDER_REVIEW;
        await manager.getRepository(TransmittalDocumentEntity).save(doc);

        if (doc.reviewerId) {
          const review = manager.getRepository(TransmittalReviewEntity).create({
            transmittalId,
            transmittalDocumentId: doc.id,
            reviewerId: doc.reviewerId,
            reviewType: TransmittalReviewType.GENERAL,
            status: TransmittalReviewStatus.PENDING,
            dueDate: doc.reviewDueDate,
            createdBy: actor.id,
          });
          const savedReview = await manager.getRepository(TransmittalReviewEntity).save(review);
          reviews.push(savedReview);
        }

        // NOTE: Approval steps are NOT created automatically from doc.reviewerId.
        // Reviewer and approver must be separate roles. Approvals require a designated
        // approver (doc.approverId) which is not yet implemented on the entity.
        // Approvals must be assigned manually after sending until that field is added.
      }

      const recipients = await manager.getRepository(TransmittalRecipientEntity).find({
        where: { transmittalId },
      });
      await this.eventPublisher.publish(
        createDomainEvent({
          key: 'transmittal.issued',
          workspaceId: savedTransmittal.workspaceId,
          actorId: actor.id,
          resource: {
            workspaceId: savedTransmittal.workspaceId,
            resourceType: 'TRANSMITTAL',
            resourceId: savedTransmittal.id,
          },
          payload: {
            transmittalId: savedTransmittal.id,
            transmittalNumber: savedTransmittal.transmittalNumber,
            documentCount: documents.length,
            recipientCount: recipients.length,
            audit: {
              action: 'transmittal.send',
              resourceType: 'transmittal',
              resourceId: savedTransmittal.id,
              details: {
                transmittalNumber: savedTransmittal.transmittalNumber,
                documentCount: documents.length,
                recipientCount: recipients.length,
              },
            },
            notifications: [
              ...reviews.map((review) => ({
                userId: review.reviewerId,
                type: 'transmittal.review.assigned',
                title: 'New Review Assignment',
                message: `You have been assigned to review document in transmittal ${savedTransmittal.transmittalNumber}`,
                data: { transmittalId: savedTransmittal.id, reviewId: review.id },
              })),
              ...recipients
                .filter((recipient) => Boolean(recipient.recipientUserId))
                .map((recipient) => ({
                  userId: recipient.recipientUserId!,
                  type: 'transmittal.sent',
                  title: 'Transmittal Received',
                  message: `Transmittal ${savedTransmittal.transmittalNumber} has been sent to you`,
                  data: { transmittalId: savedTransmittal.id },
                })),
            ],
          },
        }),
        manager,
      );

      return { savedTransmittal, reviews, recipients };
    });

    return saved.savedTransmittal;
  }

  async recall(
    transmittalId: string,
    actor: Actor,
    dto: RecallTransmittalDto,
  ): Promise<TransmittalEntity> {
    const transmittal = await this.getTransmittal(transmittalId);

    if (transmittal.status !== TransmittalStatus.SENT) {
      throw new BadRequestException({
        message: 'Only sent transmittals can be recalled.',
        errorCode: 'TRANSMITTAL_NOT_SENT',
        suggestedAction: 'Only sent transmittals can be recalled.',
      });
    }

    const completedReviewCount = await this.reviewRepository.count({
      where: { transmittalId, status: TransmittalReviewStatus.COMPLETED },
    });

    if (completedReviewCount > 0) {
      throw new BadRequestException({
        message: 'Cannot recall a transmittal that has completed reviews.',
        errorCode: 'TRANSMITTAL_HAS_REVIEWS',
        suggestedAction: 'Reviews have already been completed; recall is not possible.',
      });
    }

    transmittal.status = TransmittalStatus.RECALLED;
    transmittal.recallReason = dto.reason;
    transmittal.updatedBy = actor.id;

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(TransmittalEntity).save(transmittal);

      await manager.getRepository(TransmittalReviewEntity).update(
        { transmittalId },
        { status: TransmittalReviewStatus.SKIPPED },
      );
    });

    const saved = await this.transmittalRepository.findOne({
      where: { id: transmittalId },
    });

    if (!saved) {
      throw new NotFoundException({
        message: 'Transmittal not found after recall.',
        errorCode: 'TRANSMITTAL_NOT_FOUND',
        suggestedAction: 'Check the transmittal ID and retry.',
      });
    }

    await this.auditService.log({
      workspaceId: transmittal.workspaceId,
      userId: actor.id,
      action: 'transmittal.recall',
      resourceType: 'transmittal',
      resourceId: transmittalId,
      details: { reason: dto.reason },
    });

    return saved;
  }

  async cancel(
    transmittalId: string,
    actor: Actor,
    dto: CancelTransmittalDto,
  ): Promise<TransmittalEntity> {
    const transmittal = await this.getTransmittal(transmittalId);

    if (
      transmittal.status === TransmittalStatus.CLOSED ||
      transmittal.status === TransmittalStatus.CANCELLED
    ) {
      throw new BadRequestException({
        message: 'Cannot cancel a closed or already cancelled transmittal.',
        errorCode: 'TRANSMITTAL_CANNOT_CANCEL',
        suggestedAction: 'This transmittal is already in a terminal state.',
      });
    }

    transmittal.status = TransmittalStatus.CANCELLED;
    transmittal.cancelReason = dto.reason;
    transmittal.updatedBy = actor.id;

    const saved = await this.dataSource.transaction(async (manager) => {
      const savedTransmittal = await manager.getRepository(TransmittalEntity).save(transmittal);
      await this.eventPublisher.publish(
        createDomainEvent({
          key: 'transmittal.closed',
          workspaceId: savedTransmittal.workspaceId,
          actorId: actor.id,
          resource: {
            workspaceId: savedTransmittal.workspaceId,
            resourceType: 'TRANSMITTAL',
            resourceId: savedTransmittal.id,
          },
          payload: {
            transmittalId: savedTransmittal.id,
            transmittalNumber: savedTransmittal.transmittalNumber,
            terminalStatus: savedTransmittal.status,
            audit: {
              action: 'transmittal.cancel',
              resourceType: 'transmittal',
              resourceId: savedTransmittal.id,
              details: { reason: dto.reason },
            },
          },
        }),
        manager,
      );
      return savedTransmittal;
    });

    return saved;
  }

  async acknowledge(
    transmittalId: string,
    recipientId: string,
    actor?: Actor,
  ): Promise<TransmittalRecipientEntity> {
    const transmittal = await this.getTransmittal(transmittalId);
    const recipient = await this.recipientRepository.findOne({
      where: { id: recipientId, transmittalId },
    });
    if (!recipient) {
      throw new NotFoundException({
        message: 'Recipient not found.',
        errorCode: 'TRANSMITTAL_RECIPIENT_NOT_FOUND',
        suggestedAction: 'Check the recipient ID.',
      });
    }

    const isSentOrLater = [
      TransmittalStatus.SENT,
      TransmittalStatus.DELIVERED,
      TransmittalStatus.ACKNOWLEDGED,
      TransmittalStatus.UNDER_REVIEW,
      TransmittalStatus.PARTIALLY_RESPONDED,
      TransmittalStatus.RESPONDED,
      TransmittalStatus.APPROVED,
      TransmittalStatus.REJECTED,
    ].includes(transmittal.status);

    if (!isSentOrLater) {
      throw new BadRequestException({
        message: 'Cannot acknowledge a transmittal that has not been sent.',
        errorCode: 'TRANSMITTAL_NOT_SENT',
        suggestedAction: 'Wait for the transmittal to be sent.',
      });
    }

    recipient.acknowledgedAt = new Date();
    const saved = await this.recipientRepository.save(recipient);

    const allRecipients = await this.recipientRepository.find({
      where: { transmittalId },
    });
    const allAcknowledged = allRecipients
      .filter((r) => r.recipientType === TransmittalRecipientType.TO_USER)
      .every((r) => r.acknowledgedAt !== null);

    if (allAcknowledged) {
      await this.transmittalRepository.update(transmittalId, {
        status: TransmittalStatus.ACKNOWLEDGED,
      });
    }

    if (actor) {
      await this.auditService.log({
        workspaceId: transmittal.workspaceId,
        userId: actor.id,
        action: 'transmittal.acknowledge',
        resourceType: 'transmittal',
        resourceId: transmittalId,
        details: { recipientId },
      });
    }

    return saved;
  }

  async close(transmittalId: string, actor: Actor): Promise<TransmittalEntity> {
    const transmittal = await this.getTransmittal(transmittalId);

    if (
      transmittal.status === TransmittalStatus.CLOSED ||
      transmittal.status === TransmittalStatus.CANCELLED
    ) {
      throw new BadRequestException({
        message: 'Cannot close a closed or cancelled transmittal.',
        errorCode: 'TRANSMITTAL_CANNOT_CLOSE',
        suggestedAction: 'This transmittal is already in a terminal state.',
      });
    }

    if (transmittal.status === TransmittalStatus.DRAFT) {
      throw new BadRequestException({
        message: 'Cannot close a draft transmittal.',
        errorCode: 'TRANSMITTAL_IN_DRAFT',
        suggestedAction: 'Send the transmittal before closing.',
      });
    }

    const pendingReviews = await this.reviewRepository.count({
      where: {
        transmittalId,
        status: TransmittalReviewStatus.PENDING,
      },
    });

    if (pendingReviews > 0) {
      throw new BadRequestException({
        message: 'Cannot close a transmittal with pending reviews.',
        errorCode: 'TRANSMITTAL_HAS_PENDING_REVIEWS',
        suggestedAction: 'Wait for all reviews to be completed before closing.',
      });
    }

    transmittal.status = TransmittalStatus.CLOSED;
    transmittal.closedDate = new Date();
    transmittal.updatedBy = actor.id;

    const saved = await this.dataSource.transaction(async (manager) => {
      const savedTransmittal = await manager.getRepository(TransmittalEntity).save(transmittal);
      await this.eventPublisher.publish(
        createDomainEvent({
          key: 'transmittal.closed',
          workspaceId: savedTransmittal.workspaceId,
          actorId: actor.id,
          resource: {
            workspaceId: savedTransmittal.workspaceId,
            resourceType: 'TRANSMITTAL',
            resourceId: savedTransmittal.id,
          },
          payload: {
            transmittalId: savedTransmittal.id,
            transmittalNumber: savedTransmittal.transmittalNumber,
            terminalStatus: savedTransmittal.status,
            audit: {
              action: 'transmittal.close',
              resourceType: 'transmittal',
              resourceId: savedTransmittal.id,
              details: {},
            },
          },
        }),
        manager,
      );
      return savedTransmittal;
    });

    return saved;
  }

  async getById(id: string): Promise<TransmittalEntity> {
    const transmittal = await this.transmittalRepository.findOne({
      where: { id },
      relations: [
        'documents',
        'documents.file',
        'documents.reviewer',
        'recipients',
        'recipients.recipientUser',
        'reviews',
        'reviews.reviewer',
        'createdByUser',
      ],
    });

    if (!transmittal) {
      throw new NotFoundException({
        message: 'Transmittal not found.',
        errorCode: 'TRANSMITTAL_NOT_FOUND',
        suggestedAction: 'Check the transmittal ID and retry.',
      });
    }

    return transmittal;
  }

  async list(dto: ListTransmittalsDto): Promise<PaginatedResult<TransmittalEntity>> {
    const { page, limit, skip } = resolvePagination(dto);

    const where: FindOptionsWhere<TransmittalEntity> = {
      workspaceId: dto.workspaceId,
    };

    if (dto.status) {
      where.status = dto.status;
    }
    if (dto.type) {
      where.type = dto.type;
    }
    if (dto.discipline) {
      where.discipline = dto.discipline;
    }

    const queryBuilder = this.transmittalRepository
      .createQueryBuilder('transmittal')
      .where(where)
      .leftJoinAndSelect('transmittal.createdByUser', 'createdByUser')
      .leftJoinAndSelect('transmittal.senderUser', 'senderUser')
      .orderBy('transmittal.createdAt', 'DESC')
      .skip(skip)
      .take(limit);

    if (dto.search) {
      const search = `%${dto.search}%`;
      queryBuilder.andWhere(
        '(transmittal.transmittal_number ILIKE :search OR transmittal.title ILIKE :search OR transmittal.reference_number ILIKE :search)',
        { search },
      );
    }

    const [items, total] = await queryBuilder.getManyAndCount();

    return { items, total, page, limit };
  }

  async getTransmittalStats(workspaceId: string): Promise<Record<string, unknown>> {
    const statuses = await this.transmittalRepository
      .createQueryBuilder('transmittal')
      .select('transmittal.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('transmittal.workspace_id = :workspaceId', { workspaceId })
      .groupBy('transmittal.status')
      .getRawMany<{ status: string; count: string }>();

    const total = await this.transmittalRepository.count({ where: { workspaceId } });

    const overdue = await this.transmittalRepository
      .createQueryBuilder('transmittal')
      .where('transmittal.workspace_id = :workspaceId', { workspaceId })
      .andWhere('transmittal.response_due_date < NOW()')
      .andWhere('transmittal.status NOT IN (:...closed)', {
        closed: [TransmittalStatus.CLOSED, TransmittalStatus.CANCELLED],
      })
      .getCount();

    return {
      total,
      overdue,
      byStatus: statuses.reduce(
        (acc, row) => ({ ...acc, [row.status]: parseInt(row.count, 10) }),
        {} as Record<string, number>,
      ),
    };
  }

  private async resolvePinnedFileVersionId(
    file: Pick<FileEntity, 'id' | 'currentVersionId'>,
    requestedFileVersionId: string | undefined,
  ): Promise<string> {
    const fileVersionId = resolvePinnedFileVersionId(requestedFileVersionId, file.currentVersionId);
    if (!fileVersionId) {
      throw new BadRequestException({
        message: 'The file has no current version to pin to this transmittal.',
        errorCode: 'TRANSMITTAL_FILE_VERSION_REQUIRED',
        suggestedAction: 'Upload or complete a file version before adding it to a transmittal.',
      });
    }

    const version = await this.fileVersionRepository.findOne({
      where: { id: fileVersionId, fileId: file.id },
      select: { id: true },
    });
    if (!version) {
      throw new BadRequestException({
        message: 'The selected file version does not belong to this file.',
        errorCode: 'TRANSMITTAL_FILE_VERSION_MISMATCH',
        suggestedAction: 'Select a version from the file being added.',
      });
    }

    return version.id;
  }

  private async pinDocumentVersionForIssue(
    manager: EntityManager,
    workspaceId: string,
    document: TransmittalDocumentEntity,
  ): Promise<void> {
    const file = await manager.getRepository(FileEntity).findOne({
      where: { id: document.fileId, workspaceId, isDeleted: false },
      select: { id: true, currentVersionId: true },
    });
    if (!file) {
      throw new NotFoundException({
        message: 'A transmittal document file is no longer available in this workspace.',
        errorCode: 'TRANSMITTAL_DOCUMENT_FILE_NOT_FOUND',
        suggestedAction: 'Recall the draft and replace the unavailable document.',
      });
    }

    const fileVersionId = resolvePinnedFileVersionId(document.fileVersionId, file.currentVersionId);
    if (!fileVersionId) {
      throw new BadRequestException({
        message: 'Every issued transmittal document must reference a file version.',
        errorCode: 'TRANSMITTAL_FILE_VERSION_REQUIRED',
        suggestedAction: 'Add a versioned file to the draft before sending it.',
      });
    }

    const version = await manager.getRepository(FileVersionEntity).findOne({
      where: { id: fileVersionId, fileId: file.id },
      select: { id: true },
    });
    if (!version) {
      throw new BadRequestException({
        message: 'A transmittal document references a version from a different file.',
        errorCode: 'TRANSMITTAL_FILE_VERSION_MISMATCH',
        suggestedAction: 'Replace the document version before sending the draft.',
      });
    }

    document.fileVersionId = version.id;
    // Freeze display name/size so later renames/uploads do not rewrite history.
    if (!document.pinnedFileName) {
      const fullFile = await manager.getRepository(FileEntity).findOne({
        where: { id: document.fileId },
        select: { id: true, name: true, sizeBytes: true },
      });
      if (fullFile) {
        document.pinnedFileName = fullFile.name;
        document.pinnedSizeBytes = fullFile.sizeBytes;
      }
    }
  }

  private async getTransmittal(id: string): Promise<TransmittalEntity> {
    const transmittal = await this.transmittalRepository.findOne({
      where: { id },
    });
    if (!transmittal) {
      throw new NotFoundException({
        message: 'Transmittal not found.',
        errorCode: 'TRANSMITTAL_NOT_FOUND',
        suggestedAction: 'Check the transmittal ID and retry.',
      });
    }
    return transmittal;
  }

  private async getWorkspace(id: string): Promise<WorkspaceEntity> {
    const workspace = await this.workspaceRepository.findOne({ where: { id } });
    if (!workspace) {
      throw new NotFoundException({
        message: 'Workspace not found.',
        errorCode: 'WORKSPACE_NOT_FOUND',
        suggestedAction: 'Check the workspace ID and retry.',
      });
    }
    return workspace;
  }

  private assertDraftOnly(transmittal: TransmittalEntity): void {
    if (transmittal.status !== TransmittalStatus.DRAFT) {
      throw new BadRequestException({
        message: 'This action can only be performed on draft transmittals.',
        errorCode: 'TRANSMITTAL_NOT_DRAFT',
        suggestedAction: 'Only transmittals in draft status can be modified.',
      });
    }
  }

  private async generateTransmittalNumber(
    manager: import('typeorm').EntityManager,
    workspaceId: string,
    workspace: WorkspaceEntity,
    discipline: string | null,
  ): Promise<string> {
    const prefix = workspace.name
      .replace(/[^a-zA-Z0-9]/g, '')
      .substring(0, 3)
      .toUpperCase();

    const disc = discipline ?? 'GEN';
    const discPrefix = disc.substring(0, 4).toUpperCase();

    const pattern = `TRM-${prefix}-${discPrefix}-%`;

    const lastTransmittal = await manager
      .getRepository(TransmittalEntity)
      .createQueryBuilder('transmittal')
      .select('transmittal.transmittal_number', 'transmittalNumber')
      .where('transmittal.workspace_id = :workspaceId', { workspaceId })
      .andWhere('transmittal.transmittal_number LIKE :pattern', { pattern })
      .orderBy('transmittal.transmittal_number', 'DESC')
      .setLock('pessimistic_write')
      .getRawOne<{ transmittalNumber: string }>();

    let seq = 1;
    if (lastTransmittal?.transmittalNumber) {
      const parts = lastTransmittal.transmittalNumber.split('-');
      const lastSeq = parseInt(parts[parts.length - 1], 10);
      if (!isNaN(lastSeq)) {
        seq = lastSeq + 1;
      }
    }

    return `TRM-${prefix}-${discPrefix}-${String(seq).padStart(6, '0')}`;
  }
}
