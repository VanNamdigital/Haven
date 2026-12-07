import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Permission } from '@common/decorators/permissions.decorator';
import {
  FileEntity,
  FileMetadataEntity,
  FileVersionEntity,
  ShareResourceType,
  WorkspaceDocumentLinkEntity,
} from '@entities/index';
import { AuditService } from '@modules/audit/audit.service';
import { isAvailableAntivirusScanStatus } from '@modules/files/upload-antivirus-policy';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';

type DocumentLinkSourceType = 'task' | 'workflow_instance' | 'workspace';

type Actor = { id: string };

type CreateDocumentLinkInput = {
  workspaceId: string;
  sourceType: DocumentLinkSourceType;
  sourceId: string;
  fileId: string;
  fileVersionId?: string | null;
  linkType?: string | null;
  label?: string | null;
  metadataJson?: Record<string, unknown> | null;
};

@Injectable()
export class WorkspaceDocumentLinksService {
  constructor(
    @InjectRepository(WorkspaceDocumentLinkEntity)
    private readonly linkRepository: Repository<WorkspaceDocumentLinkEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly fileVersionRepository: Repository<FileVersionEntity>,
    @InjectRepository(FileMetadataEntity)
    private readonly metadataRepository: Repository<FileMetadataEntity>,
    private readonly workspaceAccessService: WorkspaceAccessService,
    private readonly auditService: AuditService,
  ) {}

  async createForSource(
    actor: Actor,
    input: CreateDocumentLinkInput,
    manager?: EntityManager,
  ): Promise<Record<string, unknown>> {
    const linkRepository = manager?.getRepository(WorkspaceDocumentLinkEntity) ?? this.linkRepository;
    const { file, version } = await this.resolveLinkableFile(
      actor,
      input.workspaceId,
      input.fileId,
      input.fileVersionId,
      manager,
    );
    const link = await linkRepository.save(
      linkRepository.create({
        workspaceId: input.workspaceId,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        fileId: file.id,
        fileVersionId: version?.id ?? file.currentVersionId,
        linkType: this.normalizeLinkType(input.linkType),
        label: input.label?.trim() || null,
        metadataJson: input.metadataJson ?? {},
        createdBy: actor.id,
      }),
    );

    await this.auditService.log(
      {
        workspaceId: input.workspaceId,
        userId: actor.id,
        action: 'workspace_document_link.create',
        resourceType: input.sourceType,
        resourceId: input.sourceId,
        details: {
          linkId: link.id,
          fileId: link.fileId,
          fileVersionId: link.fileVersionId,
          linkType: link.linkType,
        },
      },
      manager,
    );

    return this.serializeLink(link, manager);
  }

  async listForSource(
    actor: Actor,
    workspaceId: string,
    sourceType: DocumentLinkSourceType,
    sourceId: string,
  ): Promise<Array<Record<string, unknown>>> {
    const links = await this.linkRepository.find({
      where: { workspaceId, sourceType, sourceId },
      order: { createdAt: 'ASC' },
    });
    const visible = await this.filterVisible(actor, workspaceId, links);
    return Promise.all(visible.map((link) => this.serializeLink(link)));
  }

  async deleteFromSource(
    actor: Actor,
    workspaceId: string,
    sourceType: DocumentLinkSourceType,
    sourceId: string,
    linkId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const linkRepository = manager?.getRepository(WorkspaceDocumentLinkEntity) ?? this.linkRepository;
    const link = await linkRepository.findOne({
      where: { id: linkId, workspaceId, sourceType, sourceId },
    });
    if (!link) {
      throw new NotFoundException({
        message: 'Document link not found.',
        errorCode: 'DOCUMENT_LINK_NOT_FOUND',
      });
    }

    await linkRepository.delete({ id: link.id });
    await this.auditService.log(
      {
        workspaceId,
        userId: actor.id,
        action: 'workspace_document_link.delete',
        resourceType: sourceType,
        resourceId: sourceId,
        details: {
          linkId: link.id,
          fileId: link.fileId,
          fileVersionId: link.fileVersionId,
          linkType: link.linkType,
        },
      },
      manager,
    );
  }

  async summarizeFileReference(
    workspaceId: string,
    fileId: string | null | undefined,
    fileVersionId?: string | null,
  ): Promise<Record<string, unknown> | null> {
    if (!fileId) return null;
    const fileRepository = this.fileRepository;
    const versionRepository = this.fileVersionRepository;
    const file = await fileRepository.findOne({ where: { id: fileId, workspaceId } });
    if (!file) return null;
    const version = fileVersionId
      ? await versionRepository.findOne({ where: { id: fileVersionId, fileId: file.id } })
      : file.currentVersionId
        ? await versionRepository.findOne({ where: { id: file.currentVersionId, fileId: file.id } })
        : null;
    return this.serializeFileSummary(file, version ?? null);
  }

  private async resolveLinkableFile(
    actor: Actor,
    workspaceId: string,
    fileId: string,
    fileVersionId?: string | null,
    manager?: EntityManager,
  ): Promise<{ file: FileEntity; version: FileVersionEntity | null }> {
    const fileRepository = manager?.getRepository(FileEntity) ?? this.fileRepository;
    const versionRepository = manager?.getRepository(FileVersionEntity) ?? this.fileVersionRepository;
    const file = await fileRepository.findOne({ where: { id: fileId, workspaceId, isDeleted: false } });
    if (!file) {
      throw new NotFoundException({
        message: 'Linked document not found.',
        errorCode: 'DOCUMENT_LINK_FILE_NOT_FOUND',
      });
    }
    if (!isAvailableAntivirusScanStatus(file.antivirusScanStatus)) {
      throw new ForbiddenException({
        message: 'Linked document requires a clean antivirus scan.',
        errorCode: 'DOCUMENT_LINK_UNSAFE_FILE',
      });
    }
    await this.assertFileView(actor, workspaceId, file.id);

    const targetVersionId = fileVersionId ?? file.currentVersionId;
    if (!targetVersionId) return { file, version: null };
    const version = await versionRepository.findOne({ where: { id: targetVersionId, fileId: file.id } });
    if (!version) {
      throw new NotFoundException({
        message: 'Linked document version not found.',
        errorCode: 'DOCUMENT_LINK_FILE_VERSION_NOT_FOUND',
      });
    }
    if (version.storageKey.startsWith('staging/')) {
      throw new ForbiddenException({
        message: 'Linked document version is still waiting for antivirus promotion.',
        errorCode: 'DOCUMENT_LINK_VERSION_PENDING_SCAN',
      });
    }
    return { file, version };
  }

  private async filterVisible(
    actor: Actor,
    workspaceId: string,
    links: WorkspaceDocumentLinkEntity[],
  ): Promise<WorkspaceDocumentLinkEntity[]> {
    const checks = await Promise.all(
      links.map(async (link) => {
        const allowed = await this.workspaceAccessService.hasEffectivePermissions(
          actor.id,
          workspaceId,
          [Permission.VIEW],
          { type: ShareResourceType.FILE, id: link.fileId },
        );
        return allowed ? link : null;
      }),
    );
    return checks.filter((link): link is WorkspaceDocumentLinkEntity => Boolean(link));
  }

  private async assertFileView(actor: Actor, workspaceId: string, fileId: string): Promise<void> {
    const allowed = await this.workspaceAccessService.hasEffectivePermissions(
      actor.id,
      workspaceId,
      [Permission.VIEW],
      { type: ShareResourceType.FILE, id: fileId },
    );
    if (!allowed) {
      throw new ForbiddenException({
        message: 'You do not have permission to link this document.',
        errorCode: 'DOCUMENT_LINK_PERMISSION_DENIED',
      });
    }
  }

  private normalizeLinkType(linkType: string | null | undefined): string {
    const value = linkType?.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    return value || 'reference';
  }

  private async serializeLink(
    link: WorkspaceDocumentLinkEntity,
    manager?: EntityManager,
  ): Promise<Record<string, unknown>> {
    const fileRepository = manager?.getRepository(FileEntity) ?? this.fileRepository;
    const versionRepository = manager?.getRepository(FileVersionEntity) ?? this.fileVersionRepository;
    const [file, version] = await Promise.all([
      fileRepository.findOne({ where: { id: link.fileId } }),
      link.fileVersionId
        ? versionRepository.findOne({ where: { id: link.fileVersionId, fileId: link.fileId } })
        : Promise.resolve(null),
    ]);
    return {
      id: link.id,
      workspaceId: link.workspaceId,
      sourceType: link.sourceType,
      sourceId: link.sourceId,
      fileId: link.fileId,
      fileVersionId: link.fileVersionId,
      linkType: link.linkType,
      label: link.label,
      metadataJson: link.metadataJson ?? {},
      file: file ? await this.serializeFileSummary(file, version ?? null, manager) : null,
      createdBy: link.createdBy,
      createdAt: link.createdAt.toISOString(),
    };
  }

  private async serializeFileSummary(
    file: FileEntity,
    version: FileVersionEntity | null,
    manager?: EntityManager,
  ): Promise<Record<string, unknown>> {
    const metadataRepository = manager?.getRepository(FileMetadataEntity) ?? this.metadataRepository;
    const metadata = await metadataRepository.findOne({ where: { fileId: file.id } });
    return {
      id: file.id,
      workspaceId: file.workspaceId,
      folderId: file.folderId,
      name: file.name,
      extension: file.extension,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      currentVersionId: file.currentVersionId,
      antivirusScanStatus: file.antivirusScanStatus,
      updatedAt: file.updatedAt.toISOString(),
      versionId: version?.id ?? null,
      versionNumber: version?.versionNumber ?? null,
      versionStatus: version?.status ?? null,
      customMetadata: metadata?.customMetadata ?? {},
      documentMetadata: metadata?.documentMetadata ?? {},
    };
  }
}
