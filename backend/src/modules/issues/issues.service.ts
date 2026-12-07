import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Repository } from 'typeorm';
import { Permission } from '@common/decorators/permissions.decorator';
import { PaginatedResult, resolvePagination } from '@common/dto/pagination-query.dto';
import {
  FileEntity,
  FolderEntity,
  IssueAttachmentEntity,
  IssueAttachmentType,
  IssueEntity,
  IssueLocationEntity,
  IssueMentionEntity,
  IssuePriority,
  IssueStatus,
  IssueTargetType,
  IssueThreadType,
  IssueWatcherEntity,
  IssueMessageEntity,
  ShareResourceType,
  UserEntity,
  WorkspaceMemberEntity,
} from '@entities/index';
import { AuditService } from '@modules/audit/audit.service';
import { isAvailableAntivirusScanStatus } from '@modules/files/upload-antivirus-policy';
import { NotificationsService } from '@modules/notifications/notifications.service';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { createDomainEvent } from '@platform/events/domain-event';
import { EVENT_PUBLISHER_PORT, type EventPublisherPort } from '@platform/ports';
import {
  CreateIssueAttachmentDto,
  CreateFileCommentDto,
  CreateIssueDto,
  CreateIssueMentionDto,
  CreateIssueMessageDto,
  IssueListQueryDto,
  UpdateIssueDto,
  UpdateIssueMessageDto,
} from './dto-issues';

type Actor = { id: string };

@Injectable()
export class IssuesService {
  constructor(
    @InjectRepository(IssueEntity)
    private readonly issueRepository: Repository<IssueEntity>,
    @InjectRepository(IssueMessageEntity)
    private readonly messageRepository: Repository<IssueMessageEntity>,
    @InjectRepository(IssueAttachmentEntity)
    private readonly attachmentRepository: Repository<IssueAttachmentEntity>,
    @InjectRepository(IssueMentionEntity)
    private readonly mentionRepository: Repository<IssueMentionEntity>,
    @InjectRepository(IssueLocationEntity)
    private readonly locationRepository: Repository<IssueLocationEntity>,
    @InjectRepository(IssueWatcherEntity)
    private readonly watcherRepository: Repository<IssueWatcherEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FolderEntity)
    private readonly folderRepository: Repository<FolderEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly membershipRepository: Repository<WorkspaceMemberEntity>,
    private readonly dataSource: DataSource,
    private readonly workspaceAccessService: WorkspaceAccessService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    @Inject(EVENT_PUBLISHER_PORT)
    private readonly eventPublisher: EventPublisherPort,
  ) {}

  async listWorkspaceIssues(
    actor: Actor,
    workspaceId: string,
    query: IssueListQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    await this.assertWorkspacePermission(actor, workspaceId, [Permission.VIEW]);
    const { page, limit, skip } = resolvePagination(query);
    const [issues, total] = await this.issueRepository.findAndCount({
      where: { workspaceId, threadType: IssueThreadType.ISSUE },
      order: { updatedAt: 'DESC' },
      skip,
      take: limit,
    });
    return {
      items: await Promise.all(issues.map((issue) => this.serializeIssue(issue))),
      total,
      page,
      limit,
    };
  }

  async listFileIssues(
    actor: Actor,
    fileId: string,
    query: IssueListQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    const file = await this.getFile(fileId);
    await this.assertTargetPermission(actor, file.workspaceId, [Permission.VIEW], IssueTargetType.FILE, file.id);
    const { page, limit, skip } = resolvePagination(query);
    const [issues, total] = await this.issueRepository.findAndCount({
      where: [
        { workspaceId: file.workspaceId, targetType: IssueTargetType.FILE, targetId: file.id, threadType: IssueThreadType.ISSUE },
        { workspaceId: file.workspaceId, targetType: IssueTargetType.DOCUMENT_PAGE, targetId: file.id, threadType: IssueThreadType.ISSUE },
        { workspaceId: file.workspaceId, targetType: IssueTargetType.MODEL_OBJECT, targetId: file.id, threadType: IssueThreadType.ISSUE },
      ],
      order: { updatedAt: 'DESC' },
      skip,
      take: limit,
    });
    return {
      items: await Promise.all(issues.map((issue) => this.serializeIssue(issue))),
      total,
      page,
      limit,
    };
  }

  async listFolderIssues(
    actor: Actor,
    folderId: string,
    query: IssueListQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    const folder = await this.getFolder(folderId);
    await this.assertTargetPermission(actor, folder.workspaceId, [Permission.VIEW], IssueTargetType.FOLDER, folder.id);
    const { page, limit, skip } = resolvePagination(query);
    const [issues, total] = await this.issueRepository.findAndCount({
      where: {
        workspaceId: folder.workspaceId,
        targetType: IssueTargetType.FOLDER,
        targetId: folder.id,
        threadType: IssueThreadType.ISSUE,
      },
      order: { updatedAt: 'DESC' },
      skip,
      take: limit,
    });
    return {
      items: await Promise.all(issues.map((issue) => this.serializeIssue(issue))),
      total,
      page,
      limit,
    };
  }

  async listModelIssues(
    actor: Actor,
    modelId: string,
    query: IssueListQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    const file = await this.getFile(modelId);
    await this.assertTargetPermission(actor, file.workspaceId, [Permission.VIEW], IssueTargetType.MODEL_OBJECT, file.id);
    const { page, limit, skip } = resolvePagination(query);
    const [issues, total] = await this.issueRepository.findAndCount({
      where: {
        workspaceId: file.workspaceId,
        targetType: IssueTargetType.MODEL_OBJECT,
        targetId: file.id,
        threadType: IssueThreadType.ISSUE,
      },
      order: { updatedAt: 'DESC' },
      skip,
      take: limit,
    });
    return {
      items: await Promise.all(issues.map((issue) => this.serializeIssue(issue))),
      total,
      page,
      limit,
    };
  }

  async getFileComments(actor: Actor, fileId: string): Promise<Record<string, unknown>> {
    const file = await this.getFile(fileId);
    await this.assertTargetPermission(actor, file.workspaceId, [Permission.VIEW], IssueTargetType.FILE, file.id);
    const thread = await this.findFileCommentThread(file);
    if (!thread) {
      return {
        fileId: file.id,
        workspaceId: file.workspaceId,
        issueId: null,
        comments: [],
        attachments: [],
      };
    }
    return this.serializeFileCommentThread(thread);
  }

  async createFileComment(
    actor: Actor,
    fileId: string,
    body: CreateFileCommentDto,
  ): Promise<Record<string, unknown>> {
    const file = await this.getFile(fileId);
    await this.assertTargetPermission(actor, file.workspaceId, [Permission.COMMENT], IssueTargetType.FILE, file.id);
    await this.assertWorkspaceUsers(file.workspaceId, body.mentionedUserIds ?? []);

    const thread = await this.getOrCreateFileCommentThread(actor, file);
    const message = await this.createMessage(actor, thread.id, {
      message: body.message,
      mentionedUserIds: body.mentionedUserIds,
    });

    const attachmentFileIds = [...(body.attachmentFileIds ?? []), ...(body.uploadedFileIds ?? [])];
    for (const attachmentFileId of [...new Set(attachmentFileIds.filter(Boolean))]) {
      const uploaded = body.uploadedFileIds?.includes(attachmentFileId) ?? false;
      await this.addAttachment(actor, thread.id, {
        messageId: message.id,
        fileId: uploaded ? undefined : attachmentFileId,
        uploadedFileId: uploaded ? attachmentFileId : undefined,
        attachmentType: uploaded ? IssueAttachmentType.UPLOADED_FILE : IssueAttachmentType.WORKSPACE_FILE,
      });
    }

    return this.serializeFileCommentThread(thread);
  }

  async getIssue(actor: Actor, issueId: string): Promise<Record<string, unknown>> {
    const issue = await this.getIssueEntity(issueId);
    await this.assertIssueView(actor, issue);
    return this.serializeIssue(issue, true);
  }

  async createIssue(actor: Actor, body: CreateIssueDto): Promise<Record<string, unknown>> {
    await this.assertTargetPermission(actor, body.workspaceId, [Permission.ISSUE_MANAGE], body.targetType, body.targetId);
    await this.assertWorkspaceUsers(body.workspaceId, [
      ...(body.assignedTo ? [body.assignedTo] : []),
      ...(body.mentionedUserIds ?? []),
    ]);

    // Persist all issue state and its outbox record in one transaction. A
    // failed enqueue must not leave an issue that consumers can never observe.
    const issue = await this.dataSource.transaction(async (manager) => {
      const issueRepository = manager.getRepository(IssueEntity);
      const locationRepository = manager.getRepository(IssueLocationEntity);
      const saved = await issueRepository.save(
        issueRepository.create({
          workspaceId: body.workspaceId,
          targetType: body.targetType,
          targetId: body.targetId,
          threadType: IssueThreadType.ISSUE,
          title: body.title.trim(),
          description: body.description.trim(),
          priority: body.priority ?? IssuePriority.MEDIUM,
          severity: body.severity ?? null,
          issueCategory: body.issueCategory ?? null,
          rootCause: body.rootCause ?? null,
          resolutionNote: body.resolutionNote ?? null,
          dueDate: body.dueDate ? new Date(body.dueDate) : null,
          status: IssueStatus.OPEN,
          createdBy: actor.id,
          assignedTo: body.assignedTo ?? null,
          closedAt: null,
        }),
      );

      await this.addWatcher(saved.id, actor.id, manager);
      if (body.assignedTo) await this.addWatcher(saved.id, body.assignedTo, manager);

      if (body.locations?.length) {
        await locationRepository.save(
          body.locations.map((location) =>
            locationRepository.create({
              issueId: saved.id,
              locationType: location.locationType,
              pageNumber: location.pageNumber ?? null,
              objectId: location.objectId ?? null,
              positionX: location.positionX ?? null,
              positionY: location.positionY ?? null,
              positionZ: location.positionZ ?? null,
              bboxJson: location.bboxJson ?? null,
              cameraState: location.cameraState ?? null,
              metadataJson: location.metadataJson ?? null,
            }),
          ),
        );
      }

      const mentionedUserIds = [
        ...new Set((body.mentionedUserIds ?? []).filter((userId) => userId && userId !== actor.id)),
      ];
      await this.createMentions(saved, null, mentionedUserIds, actor.id, manager, false);
      await this.eventPublisher.publish(
        createDomainEvent({
          key: 'issue.created',
          workspaceId: saved.workspaceId,
          actorId: actor.id,
          resource: {
            workspaceId: saved.workspaceId,
            resourceType: 'ISSUE',
            resourceId: saved.id,
          },
          payload: {
            issueId: saved.id,
            targetType: saved.targetType,
            targetId: saved.targetId,
            title: saved.title,
            notifications: [
              ...(saved.assignedTo
                ? [{
                    userId: saved.assignedTo,
                    type: 'issue.assigned',
                    title: 'Issue assigned',
                    message: saved.title,
                    data: { issueId: saved.id, workspaceId: saved.workspaceId },
                  }]
                : []),
              ...mentionedUserIds.map((userId) => ({
                userId,
                type: 'issue.mention',
                title: 'You were mentioned',
                message: saved.title,
                data: { issueId: saved.id, workspaceId: saved.workspaceId },
              })),
            ],
            audit: {
              action: 'issue.create',
              resourceType: 'issue',
              resourceId: saved.id,
              details: { targetType: saved.targetType, targetId: saved.targetId },
            },
          },
        }),
        manager,
      );
      return saved;
    });
    return this.serializeIssue(issue, true);
  }

  async updateIssue(actor: Actor, issueId: string, body: UpdateIssueDto): Promise<Record<string, unknown>> {
    const issue = await this.getIssueEntity(issueId);
    await this.assertIssueView(actor, issue);
    const hasIssueManagePermission = await this.workspaceAccessService.hasEffectivePermissions(
      actor.id,
      issue.workspaceId,
      [Permission.ISSUE_MANAGE],
      this.toShareTarget(issue),
    );
    if (
      !hasIssueManagePermission &&
      (body.status ||
        body.priority ||
        body.severity ||
        body.issueCategory ||
        body.rootCause !== undefined ||
        body.resolutionNote !== undefined ||
        body.dueDate !== undefined ||
        body.assignedTo !== undefined)
    ) {
      throw new ForbiddenException({
        message: 'Only users with issue management permission can change issue status, priority or assignee.',
        errorCode: 'ISSUE_UPDATE_FORBIDDEN',
        suggestedAction: 'Ask a workspace editor or owner to update this issue.',
      });
    }
    await this.assertTargetPermission(actor, issue.workspaceId, [Permission.COMMENT], issue.targetType, issue.targetId);

    const previousStatus = issue.status;
    const previousAssignee = issue.assignedTo;
    if (body.title !== undefined) issue.title = body.title.trim();
    if (body.description !== undefined) issue.description = body.description.trim();
    if (body.priority !== undefined) issue.priority = body.priority;
    if (body.severity !== undefined) issue.severity = body.severity ?? null;
    if (body.issueCategory !== undefined) issue.issueCategory = body.issueCategory ?? null;
    if (body.rootCause !== undefined) issue.rootCause = body.rootCause ?? null;
    if (body.resolutionNote !== undefined) issue.resolutionNote = body.resolutionNote ?? null;
    if (body.dueDate !== undefined) issue.dueDate = body.dueDate ? new Date(body.dueDate) : null;
    if (body.assignedTo !== undefined) {
      if (body.assignedTo) {
        await this.assertWorkspaceUsers(issue.workspaceId, [body.assignedTo]);
      }
      issue.assignedTo = body.assignedTo ?? null;
    }
    if (body.status !== undefined) {
      issue.status = body.status;
      issue.closedAt = [IssueStatus.CLOSED, IssueStatus.RESOLVED].includes(body.status) ? new Date() : null;
    }

    const saved = await this.issueRepository.save(issue);
    if (saved.assignedTo && saved.assignedTo !== previousAssignee) {
      await this.addWatcher(saved.id, saved.assignedTo);
      await this.notify(saved.assignedTo, 'issue.assigned', 'Issue assigned', saved.title, saved);
    }
    if (saved.status !== previousStatus) {
      await this.notifyWatchers(saved, actor.id, 'issue.status', `Issue status changed to ${saved.status}`);
    }
    await this.audit('issue.update', actor, saved, { previousStatus, status: saved.status });
    return this.serializeIssue(saved, true);
  }

  async deleteIssue(actor: Actor, issueId: string): Promise<void> {
    const issue = await this.getIssueEntity(issueId);
    await this.assertWorkspacePermission(actor, issue.workspaceId, [Permission.DELETE], this.toShareTarget(issue));
    await this.issueRepository.delete({ id: issue.id });
    await this.audit('issue.delete', actor, issue, {});
  }

  async listMessages(actor: Actor, issueId: string): Promise<IssueMessageEntity[]> {
    const issue = await this.getIssueEntity(issueId);
    await this.assertIssueView(actor, issue);
    return this.messageRepository.find({
      where: { issueId, deletedAt: IsNull() },
      order: { createdAt: 'ASC' },
    });
  }

  async createMessage(actor: Actor, issueId: string, body: CreateIssueMessageDto): Promise<IssueMessageEntity> {
    const issue = await this.getIssueEntity(issueId);
    await this.assertTargetPermission(actor, issue.workspaceId, [Permission.COMMENT], issue.targetType, issue.targetId);
    await this.assertWorkspaceUsers(issue.workspaceId, body.mentionedUserIds ?? []);
    const message = await this.messageRepository.save(
      this.messageRepository.create({
        issueId,
        senderId: actor.id,
        message: body.message.trim(),
        deletedAt: null,
      }),
    );
    await this.addWatcher(issue.id, actor.id);
    await this.createMentions(issue, message.id, body.mentionedUserIds ?? [], actor.id);
    await this.notifyWatchers(issue, actor.id, 'issue.message', 'New issue message');
    await this.audit('issue.message.create', actor, issue, { messageId: message.id });
    return message;
  }

  async updateMessage(actor: Actor, messageId: string, body: UpdateIssueMessageDto): Promise<IssueMessageEntity> {
    const message = await this.messageRepository.findOne({ where: { id: messageId } });
    if (!message || message.deletedAt) {
      throw new NotFoundException({ message: 'Issue message not found.', errorCode: 'ISSUE_MESSAGE_NOT_FOUND' });
    }
    const issue = await this.getIssueEntity(message.issueId);
    await this.assertIssueView(actor, issue);
    if (message.senderId !== actor.id) {
      await this.assertWorkspacePermission(actor, issue.workspaceId, [Permission.EDIT], this.toShareTarget(issue));
    }
    message.message = body.message.trim();
    return this.messageRepository.save(message);
  }

  async deleteMessage(actor: Actor, messageId: string): Promise<void> {
    const message = await this.messageRepository.findOne({ where: { id: messageId } });
    if (!message || message.deletedAt) {
      throw new NotFoundException({ message: 'Issue message not found.', errorCode: 'ISSUE_MESSAGE_NOT_FOUND' });
    }
    const issue = await this.getIssueEntity(message.issueId);
    await this.assertIssueView(actor, issue);
    if (message.senderId !== actor.id) {
      await this.assertWorkspacePermission(actor, issue.workspaceId, [Permission.EDIT], this.toShareTarget(issue));
    }
    message.deletedAt = new Date();
    await this.messageRepository.save(message);
  }

  async addAttachment(actor: Actor, issueId: string, body: CreateIssueAttachmentDto): Promise<IssueAttachmentEntity> {
    const issue = await this.getIssueEntity(issueId);
    await this.assertTargetPermission(actor, issue.workspaceId, [Permission.COMMENT], issue.targetType, issue.targetId);

    const fileId = body.fileId ?? body.uploadedFileId;
    if (!fileId) {
      throw new BadRequestException({
        message: 'Attachment must reference an existing clean file or an uploaded file.',
        errorCode: 'ISSUE_ATTACHMENT_FILE_REQUIRED',
      });
    }

    const file = await this.getFile(fileId);
    await this.assertWorkspacePermission(actor, file.workspaceId, [Permission.VIEW], {
      type: ShareResourceType.FILE,
      id: file.id,
    });
    if (
      file.workspaceId !== issue.workspaceId ||
      !isAvailableAntivirusScanStatus(file.antivirusScanStatus)
    ) {
      throw new ForbiddenException({
        message: 'Issue attachment cannot reference unsafe or cross-workspace files.',
        errorCode: 'ISSUE_ATTACHMENT_FORBIDDEN',
      });
    }

    if (body.messageId) {
      const message = await this.messageRepository.findOne({ where: { id: body.messageId, issueId } });
      if (!message || message.deletedAt) {
        throw new NotFoundException({ message: 'Issue message not found.', errorCode: 'ISSUE_MESSAGE_NOT_FOUND' });
      }
    }

    const attachment = await this.attachmentRepository.save(
      this.attachmentRepository.create({
        issueId,
        messageId: body.messageId ?? null,
        fileId: body.attachmentType === IssueAttachmentType.WORKSPACE_FILE ? file.id : null,
        uploadedFileId: body.attachmentType === IssueAttachmentType.UPLOADED_FILE ? file.id : null,
        attachmentType: body.attachmentType,
        createdBy: actor.id,
      }),
    );
    await this.addWatcher(issue.id, actor.id);
    await this.audit('issue.attachment.create', actor, issue, { attachmentId: attachment.id, fileId: file.id });
    return attachment;
  }

  async deleteAttachment(actor: Actor, attachmentId: string): Promise<void> {
    const attachment = await this.attachmentRepository.findOne({ where: { id: attachmentId } });
    if (!attachment) {
      throw new NotFoundException({ message: 'Issue attachment not found.', errorCode: 'ISSUE_ATTACHMENT_NOT_FOUND' });
    }
    const issue = await this.getIssueEntity(attachment.issueId);
    await this.assertWorkspacePermission(actor, issue.workspaceId, [Permission.EDIT], this.toShareTarget(issue));
    await this.attachmentRepository.delete({ id: attachment.id });
    await this.audit('issue.attachment.delete', actor, issue, { attachmentId });
  }

  async addMention(actor: Actor, issueId: string, body: CreateIssueMentionDto): Promise<IssueMentionEntity> {
    const issue = await this.getIssueEntity(issueId);
    await this.assertTargetPermission(actor, issue.workspaceId, [Permission.COMMENT], issue.targetType, issue.targetId);
    await this.assertWorkspaceUsers(issue.workspaceId, [body.mentionedUserId]);
    const [mention] = await this.createMentions(issue, body.messageId ?? null, [body.mentionedUserId], actor.id);
    return mention;
  }

  private async findFileCommentThread(file: FileEntity): Promise<IssueEntity | null> {
    return this.issueRepository.findOne({
      where: {
        workspaceId: file.workspaceId,
        targetType: IssueTargetType.FILE,
        targetId: file.id,
        threadType: IssueThreadType.FILE_COMMENT,
      },
    });
  }

  private async getOrCreateFileCommentThread(actor: Actor, file: FileEntity): Promise<IssueEntity> {
    const existing = await this.findFileCommentThread(file);
    if (existing) return existing;

    try {
      const thread = await this.issueRepository.save(
        this.issueRepository.create({
          workspaceId: file.workspaceId,
          targetType: IssueTargetType.FILE,
          targetId: file.id,
          threadType: IssueThreadType.FILE_COMMENT,
          title: 'File comments',
          description: 'File discussion thread',
          priority: IssuePriority.LOW,
          severity: null,
          issueCategory: null,
          rootCause: null,
          resolutionNote: null,
          dueDate: null,
          status: IssueStatus.OPEN,
          createdBy: actor.id,
          assignedTo: null,
          closedAt: null,
        }),
      );
      await this.addWatcher(thread.id, actor.id);
      await this.audit('file_comment.thread.create', actor, thread, { fileId: file.id });
      return thread;
    } catch (error) {
      if (!this.isUniqueConstraintViolation(error)) {
        throw error;
      }
      const raced = await this.findFileCommentThread(file);
      if (!raced) {
        throw error;
      }
      return raced;
    }
  }

  private async getIssueEntity(issueId: string): Promise<IssueEntity> {
    const issue = await this.issueRepository.findOne({ where: { id: issueId } });
    if (!issue) {
      throw new NotFoundException({ message: 'Issue not found.', errorCode: 'ISSUE_NOT_FOUND' });
    }
    return issue;
  }

  private async getFile(fileId: string): Promise<FileEntity> {
    const file = await this.fileRepository.findOne({ where: { id: fileId, isDeleted: false } });
    if (!file) {
      throw new NotFoundException({ message: 'File not found.', errorCode: 'FILE_NOT_FOUND' });
    }
    return file;
  }

  private async getFolder(folderId: string): Promise<FolderEntity> {
    const folder = await this.folderRepository.findOne({ where: { id: folderId, isDeleted: false } });
    if (!folder) {
      throw new NotFoundException({ message: 'Folder not found.', errorCode: 'FOLDER_NOT_FOUND' });
    }
    return folder;
  }

  private async assertIssueView(actor: Actor, issue: IssueEntity): Promise<void> {
    await this.assertTargetPermission(actor, issue.workspaceId, [Permission.VIEW], issue.targetType, issue.targetId);
  }

  private async assertTargetPermission(
    actor: Actor,
    workspaceId: string,
    permissions: Permission[],
    targetType: IssueTargetType,
    targetId: string,
  ): Promise<void> {
    if (targetType === IssueTargetType.FILE || targetType === IssueTargetType.DOCUMENT_PAGE || targetType === IssueTargetType.MODEL_OBJECT) {
      const file = await this.getFile(targetId);
      if (file.workspaceId !== workspaceId) {
        throw new ForbiddenException({ message: 'Issue target belongs to another workspace.', errorCode: 'ISSUE_TARGET_FORBIDDEN' });
      }
      return this.assertWorkspacePermission(actor, workspaceId, permissions, { type: ShareResourceType.FILE, id: file.id });
    }
    if (targetType === IssueTargetType.FOLDER) {
      const folder = await this.getFolder(targetId);
      if (folder.workspaceId !== workspaceId) {
        throw new ForbiddenException({ message: 'Issue target belongs to another workspace.', errorCode: 'ISSUE_TARGET_FORBIDDEN' });
      }
      return this.assertWorkspacePermission(actor, workspaceId, permissions, { type: ShareResourceType.FOLDER, id: folder.id });
    }
    await this.assertWorkspacePermission(actor, workspaceId, permissions);
  }

  private async assertWorkspacePermission(
    actor: Actor,
    workspaceId: string,
    permissions: Permission[],
    target?: { type: ShareResourceType; id: string },
  ): Promise<void> {
    const allowed = await this.workspaceAccessService.hasEffectivePermissions(actor.id, workspaceId, permissions, target);
    if (!allowed) {
      throw new ForbiddenException({
        message: 'You do not have permission for this issue action.',
        errorCode: 'ISSUE_PERMISSION_DENIED',
      });
    }
  }

  private async assertWorkspaceUsers(workspaceId: string, userIds: string[]): Promise<void> {
    const uniqueIds = [...new Set(userIds.filter(Boolean))];
    if (uniqueIds.length === 0) return;
    const users = await this.membershipRepository.count({ where: { workspaceId, userId: In(uniqueIds) } });
    if (users !== uniqueIds.length) {
      throw new ForbiddenException({
        message: 'Mentioned or assigned users must belong to the workspace.',
        errorCode: 'ISSUE_USER_NOT_IN_WORKSPACE',
      });
    }
  }

  private async createMentions(
    issue: IssueEntity,
    messageId: string | null,
    userIds: string[],
    senderId: string,
    manager?: EntityManager,
    notifyRecipients = true,
  ): Promise<IssueMentionEntity[]> {
    const uniqueIds = [...new Set(userIds.filter((id) => id && id !== senderId))];
    if (uniqueIds.length === 0) return [];
    const mentionRepository = manager?.getRepository(IssueMentionEntity) ?? this.mentionRepository;
    const mentions = await mentionRepository.save(
      uniqueIds.map((mentionedUserId) =>
        mentionRepository.create({
          issueId: issue.id,
          messageId,
          mentionedUserId,
          isRead: false,
        }),
      ),
    );
    await Promise.all(uniqueIds.map((userId) => this.addWatcher(issue.id, userId, manager)));
    if (notifyRecipients) {
      await Promise.all(
        uniqueIds.map((userId) =>
          this.notify(userId, 'issue.mention', 'You were mentioned', issue.title, issue),
        ),
      );
    }
    return mentions;
  }

  private async addWatcher(issueId: string, userId: string, manager?: EntityManager): Promise<void> {
    const watcherRepository = manager?.getRepository(IssueWatcherEntity) ?? this.watcherRepository;
    const existing = await watcherRepository.findOne({ where: { issueId, userId } });
    if (existing) return;
    try {
      await watcherRepository.save(watcherRepository.create({ issueId, userId }));
    } catch (error) {
      if (!this.isUniqueConstraintViolation(error)) throw error;
    }
  }

  private async notifyWatchers(issue: IssueEntity, actorId: string, type: string, message: string): Promise<void> {
    const watchers = await this.watcherRepository.find({ where: { issueId: issue.id } });
    await Promise.all(
      watchers
        .filter((watcher) => watcher.userId !== actorId)
        .map((watcher) => this.notify(watcher.userId, type, message, issue.title, issue)),
    );
  }

  private async notify(userId: string, type: string, title: string, message: string, issue: IssueEntity): Promise<void> {
    await this.notificationsService
      .create({
        userId,
        type,
        title,
        message,
        data: {
          issueId: issue.id,
          workspaceId: issue.workspaceId,
          targetType: issue.targetType,
          targetId: issue.targetId,
        },
      })
      .catch(() => undefined);
  }

  private async serializeFileCommentThread(issue: IssueEntity): Promise<Record<string, unknown>> {
    const [messages, attachments] = await Promise.all([
      this.messageRepository.find({ where: { issueId: issue.id, deletedAt: IsNull() }, order: { createdAt: 'ASC' } }),
      this.attachmentRepository.find({ where: { issueId: issue.id }, order: { createdAt: 'ASC' } }),
    ]);

    const userIds = [...new Set(messages.map((message) => message.senderId))];
    const users = userIds.length > 0 ? await this.userRepository.find({ where: { id: In(userIds) } }) : [];
    const userMap = new Map(users.map((user) => [user.id, user]));

    const attachmentFileIds = [
      ...new Set(
        attachments
          .map((attachment) => attachment.fileId ?? attachment.uploadedFileId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const files =
      attachmentFileIds.length > 0
        ? await this.fileRepository.find({ where: { id: In(attachmentFileIds) } })
        : [];
    const fileMap = new Map(files.map((file) => [file.id, file]));

    return {
      issueId: issue.id,
      workspaceId: issue.workspaceId,
      fileId: issue.targetId,
      comments: messages.map((message) => {
        const sender = userMap.get(message.senderId);
        return {
          id: message.id,
          issueId: message.issueId,
          senderId: message.senderId,
          senderName: sender?.name ?? sender?.email ?? null,
          message: message.message,
          createdAt: message.createdAt.toISOString(),
          updatedAt: message.updatedAt.toISOString(),
          attachments: attachments
            .filter((attachment) => attachment.messageId === message.id)
            .map((attachment) => this.serializeAttachment(attachment, fileMap)),
        };
      }),
      attachments: attachments.map((attachment) => this.serializeAttachment(attachment, fileMap)),
      updatedAt: issue.updatedAt.toISOString(),
    };
  }

  private serializeAttachment(
    attachment: IssueAttachmentEntity,
    fileMap: Map<string, FileEntity>,
  ): Record<string, unknown> {
    const fileId = attachment.fileId ?? attachment.uploadedFileId;
    const file = fileId ? fileMap.get(fileId) : null;
    return {
      id: attachment.id,
      issueId: attachment.issueId,
      messageId: attachment.messageId,
      fileId: attachment.fileId,
      uploadedFileId: attachment.uploadedFileId,
      attachmentType: attachment.attachmentType,
      createdBy: attachment.createdBy,
      createdAt: attachment.createdAt.toISOString(),
      file: file
        ? {
            id: file.id,
            name: file.name,
            workspaceId: file.workspaceId,
            folderId: file.folderId,
            extension: file.extension,
            mimeType: file.mimeType,
            sizeBytes: file.sizeBytes,
            antivirusScanStatus: file.antivirusScanStatus,
            updatedAt: file.updatedAt.toISOString(),
          }
        : null,
    };
  }

  private async serializeIssue(issue: IssueEntity, includeThread = false): Promise<Record<string, unknown>> {
    const [messageCount, attachmentCount, locations, creator, assignee] = await Promise.all([
      this.messageRepository.count({ where: { issueId: issue.id, deletedAt: IsNull() } }),
      this.attachmentRepository.count({ where: { issueId: issue.id } }),
      this.locationRepository.find({ where: { issueId: issue.id }, order: { createdAt: 'ASC' } }),
      this.userRepository.findOne({ where: { id: issue.createdBy } }),
      issue.assignedTo ? this.userRepository.findOne({ where: { id: issue.assignedTo } }) : Promise.resolve(null),
    ]);
    const base = {
      id: issue.id,
      workspaceId: issue.workspaceId,
      targetType: issue.targetType,
      targetId: issue.targetId,
      threadType: issue.threadType,
      title: issue.title,
      description: issue.description,
      status: issue.status,
      priority: issue.priority,
      severity: issue.severity,
      issueCategory: issue.issueCategory,
      rootCause: issue.rootCause,
      resolutionNote: issue.resolutionNote,
      dueDate: issue.dueDate ? issue.dueDate.toISOString() : null,
      createdBy: issue.createdBy,
      createdByName: creator?.name ?? null,
      assignedTo: issue.assignedTo,
      assignedToName: assignee?.name ?? null,
      createdAt: issue.createdAt.toISOString(),
      updatedAt: issue.updatedAt.toISOString(),
      closedAt: issue.closedAt ? issue.closedAt.toISOString() : null,
      messageCount,
      attachmentCount,
      locations,
    };
    if (!includeThread) return base;
    const [messages, attachments, mentions] = await Promise.all([
      this.messageRepository.find({ where: { issueId: issue.id, deletedAt: IsNull() }, order: { createdAt: 'ASC' } }),
      this.attachmentRepository.find({ where: { issueId: issue.id }, order: { createdAt: 'ASC' } }),
      this.mentionRepository.find({ where: { issueId: issue.id }, order: { createdAt: 'ASC' } }),
    ]);
    return { ...base, messages, attachments, mentions };
  }

  private toShareTarget(issue: IssueEntity): { type: ShareResourceType; id: string } | undefined {
    if (issue.targetType === IssueTargetType.FOLDER) {
      return { type: ShareResourceType.FOLDER, id: issue.targetId };
    }
    if ([IssueTargetType.FILE, IssueTargetType.DOCUMENT_PAGE, IssueTargetType.MODEL_OBJECT].includes(issue.targetType)) {
      return { type: ShareResourceType.FILE, id: issue.targetId };
    }
    return undefined;
  }

  private isUniqueConstraintViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      ((error as { code?: string }).code === '23505' ||
        (error as { driverError?: { code?: string } }).driverError?.code === '23505')
    );
  }

  private async audit(action: string, actor: Actor, issue: IssueEntity, details: Record<string, unknown>): Promise<void> {
    await this.auditService.log({
      workspaceId: issue.workspaceId,
      userId: actor.id,
      action,
      resourceType: 'issue',
      resourceId: issue.id,
      details,
    });
  }
}
