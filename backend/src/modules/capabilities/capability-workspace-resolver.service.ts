import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Request } from 'express';
import { Repository } from 'typeorm';
import {
  FileEntity,
  FileVersionEntity,
  FolderEntity,
  ShareEntity,
  PublicLinkEntity,
} from '@entities/index';
import {
  CapabilityResourceWorkspaceRegistry,
  type CapabilityBusinessResourceKind,
} from './capability-resource-workspace.registry';

/**
 * Resolves the canonical workspace from a referenced resource before a
 * capability is evaluated. Client-supplied workspace IDs are cross-checked,
 * never trusted over the resource owner.
 */
@Injectable()
export class CapabilityWorkspaceResolver {
  constructor(
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly fileVersionRepository: Repository<FileVersionEntity>,
    @InjectRepository(FolderEntity)
    private readonly folderRepository: Repository<FolderEntity>,
    private readonly businessResourceRegistry: CapabilityResourceWorkspaceRegistry,
    @InjectRepository(ShareEntity)
    private readonly shareRepository: Repository<ShareEntity>,
    @InjectRepository(PublicLinkEntity)
    private readonly publicLinkRepository: Repository<PublicLinkEntity>,
  ) {}

  async resolve(request: Request): Promise<string | null> {
    const body = this.record(request.body);
    const query = this.record(request.query);
    const explicitWorkspaceId = this.firstString(
      request.params.workspaceId ??
      request.params.wid ??
      body.workspaceId ??
      query.workspaceId,
    );

    const shareId = this.firstString(request.params.shareId);
    if (shareId) {
      return this.resolveResourceWorkspace(explicitWorkspaceId, async () =>
        (await this.shareRepository.findOne({ where: { id: shareId } }))?.workspaceId ?? null,
      );
    }
    const publicLinkId = this.firstString(request.params.linkId);
    if (publicLinkId && (request.path ?? request.url ?? '').includes('/shares/public/')) {
      return this.resolveResourceWorkspace(explicitWorkspaceId, async () =>
        (await this.publicLinkRepository.findOne({ where: { id: publicLinkId } }))?.workspaceId ?? null,
      );
    }

    const fileVersionId = this.firstString(
      request.params.fileVersionId ?? body.fileVersionId ?? query.fileVersionId,
    );
    if (fileVersionId) {
      return this.resolveResourceWorkspace(
        explicitWorkspaceId,
        () => this.workspaceForFileVersion(fileVersionId),
      );
    }

    const fileId = this.firstString(request.params.fileId ?? body.fileId ?? query.fileId);
    if (fileId) {
      return this.resolveResourceWorkspace(explicitWorkspaceId, () => this.workspaceForFile(fileId));
    }

    const folderId = this.firstString(request.params.folderId ?? body.folderId ?? query.folderId);
    if (folderId) {
      return this.resolveResourceWorkspace(explicitWorkspaceId, () => this.workspaceForFolder(folderId));
    }

    const workflowInstanceId = this.firstString(
      request.params.instanceId ??
      request.params.workflowInstanceId ??
      body.workflowInstanceId ??
      query.workflowInstanceId ??
      query.instanceId,
    );
    if (workflowInstanceId) {
      return this.resolveResourceWorkspace(
        explicitWorkspaceId,
        () => this.workspaceForBusinessResource((request.originalUrl ?? request.url ?? request.path).includes('/approvals/') ? 'approval-instance' : 'workflow-instance', workflowInstanceId),
      );
    }

    const workflowTemplateId = this.firstString(
      request.params.templateId ?? body.workflowTemplateId ?? query.workflowTemplateId ?? query.templateId,
    );
    if (workflowTemplateId) {
      return this.resolveResourceWorkspace(
        explicitWorkspaceId,
        () => this.workspaceForBusinessResource('workflow-template', workflowTemplateId),
      );
    }

    const taskId = this.firstString(request.params.taskId ?? body.taskId ?? query.taskId);
    if (taskId) {
      return this.resolveResourceWorkspace(
        explicitWorkspaceId,
        () => this.workspaceForBusinessResource('task', taskId),
      );
    }

    const boardId = this.firstString(request.params.boardId ?? body.boardId ?? query.boardId);
    if (boardId) {
      return this.resolveResourceWorkspace(
        explicitWorkspaceId,
        () => this.workspaceForBusinessResource('task-board', boardId),
      );
    }

    const issueId = this.firstString(request.params.issueId ?? body.issueId ?? query.issueId);
    if (issueId) {
      return this.resolveResourceWorkspace(
        explicitWorkspaceId,
        () => this.workspaceForBusinessResource('issue', issueId),
      );
    }

    const issueMessageId = this.firstString(
      request.params.messageId ?? body.issueMessageId ?? query.issueMessageId ?? query.messageId,
    );
    if (issueMessageId) {
      return this.resolveResourceWorkspace(
        explicitWorkspaceId,
        () => this.workspaceForBusinessResource('issue-message', issueMessageId),
      );
    }

    const issueAttachmentId = this.firstString(
      request.params.attachmentId ??
      body.issueAttachmentId ??
      body.attachmentId ??
      query.issueAttachmentId ??
      query.attachmentId,
    );
    if (issueAttachmentId) {
      return this.resolveResourceWorkspace(
        explicitWorkspaceId,
        () => this.workspaceForBusinessResource('issue-attachment', issueAttachmentId),
      );
    }

    const transmittalId = this.firstString(
      request.params.transmittalId ?? body.transmittalId ?? query.transmittalId,
    );
    if (transmittalId) {
      return this.resolveResourceWorkspace(
        explicitWorkspaceId,
        () => this.workspaceForBusinessResource('transmittal', transmittalId),
      );
    }

    const url = request.originalUrl ?? request.url ?? request.path;
    const genericId = this.firstString(request.params.id);
    if (genericId && url.includes('/transmittals/')) {
      return this.resolveResourceWorkspace(
        explicitWorkspaceId,
        () => this.workspaceForBusinessResource('transmittal', genericId),
      );
    }
    if (genericId && url.includes('/reviews/')) {
      return this.resolveResourceWorkspace(
        explicitWorkspaceId,
        () => this.workspaceForBusinessResource('review', genericId),
      );
    }
    if (genericId && url.includes('/comments/')) {
      return this.resolveResourceWorkspace(
        explicitWorkspaceId,
        () => this.workspaceForBusinessResource('comment', genericId),
      );
    }

    return explicitWorkspaceId ?? null;
  }

  private async resolveResourceWorkspace(
    explicitWorkspaceId: string | undefined,
    getResourceWorkspaceId: () => Promise<string | null>,
  ): Promise<string | null> {
    const resourceWorkspaceId = await getResourceWorkspaceId();
    if (resourceWorkspaceId && explicitWorkspaceId && resourceWorkspaceId !== explicitWorkspaceId) {
      throw new ForbiddenException({
        message: 'The supplied workspace does not match the referenced resource.',
        errorCode: 'WORKSPACE_RESOURCE_MISMATCH',
        suggestedAction: 'Use the workspace that owns the referenced resource.',
      });
    }
    return resourceWorkspaceId;
  }

  private async workspaceForFile(fileId: string): Promise<string | null> {
    const file = await this.fileRepository.findOne({
      where: { id: fileId },
      select: { id: true, workspaceId: true },
    });
    return file?.workspaceId ?? null;
  }

  private async workspaceForFileVersion(fileVersionId: string): Promise<string | null> {
    const version = await this.fileVersionRepository.findOne({
      where: { id: fileVersionId },
      relations: { file: true },
    });
    return version?.file?.workspaceId ?? null;
  }

  private async workspaceForFolder(folderId: string): Promise<string | null> {
    const folder = await this.folderRepository.findOne({
      where: { id: folderId },
      select: { id: true, workspaceId: true },
    });
    return folder?.workspaceId ?? null;
  }

  private workspaceForBusinessResource(
    resourceKind: CapabilityBusinessResourceKind,
    resourceId: string,
  ): Promise<string | null> {
    return this.businessResourceRegistry.resolve(resourceKind, resourceId);
  }

  private record(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : {};
  }

  private firstString(value: unknown): string | undefined {
    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
    if (Array.isArray(value)) {
      const first = value.find((entry): entry is string => typeof entry === 'string' && entry.length > 0);
      return first;
    }
    return undefined;
  }
}
