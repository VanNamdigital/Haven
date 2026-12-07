import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import { FolderEntity } from '@entities/folder.entity';
import { FileEntity } from '@entities/file.entity';
import { FileMetadataEntity, FileVersionEntity, WorkspaceEntity } from '@entities/index';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import { AUDIT_SINK, type AuditSink, OBJECT_STORAGE_PORT, type ObjectStoragePort } from '@platform/ports';
import { CopyFolderDto, CreateFolderDto, MoveFolderDto, RenameFolderDto } from './dto-folder';

@Injectable()
export class FoldersService {
  constructor(
    @InjectRepository(FolderEntity)
    private readonly folderRepository: Repository<FolderEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly versionRepository: Repository<FileVersionEntity>,
    @InjectRepository(FileMetadataEntity)
    private readonly metadataRepository: Repository<FileMetadataEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    @Inject(OBJECT_STORAGE_PORT) private readonly storageService: ObjectStoragePort,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    private readonly storagePoolsService: StoragePoolsService,
    private readonly dataSource: DataSource,
  ) {}

  private normalizeExtension(fileName: string): string {
    return path.extname(fileName).replace('.', '').toLowerCase();
  }

  private async getWorkspace(workspaceId: string): Promise<WorkspaceEntity> {
    const workspace = await this.workspaceRepository.findOne({ where: { id: workspaceId } });
    if (!workspace) {
      throw new NotFoundException({
        message: 'Workspace not found.',
        errorCode: 'WORKSPACE_NOT_FOUND',
        suggestedAction: 'Check workspaceId and retry.',
      });
    }
    return workspace;
  }

  private async enforceWorkspaceQuotaLimit(workspace: WorkspaceEntity, incomingBytes: number): Promise<void> {
    if (!workspace.quotaLimitBytes) {
      return;
    }
    if (Number(workspace.storageUsedBytes) + incomingBytes > Number(workspace.quotaLimitBytes)) {
      throw new BadRequestException({
        message: 'Workspace quota limit exceeded.',
        errorCode: 'WORKSPACE_QUOTA_LIMIT_EXCEEDED',
        suggestedAction: 'Delete workspace files, empty workspace trash, or raise this workspace quota limit.',
      });
    }
  }

  async getFolder(folderId: string, workspaceId: string): Promise<FolderEntity> {
    const folder = await this.folderRepository.findOne({
      where: {
        id: folderId,
        workspaceId,
      },
    });

    if (!folder) {
      throw new NotFoundException({
        message: 'Folder not found.',
        errorCode: 'FOLDER_NOT_FOUND',
        suggestedAction: 'Refresh and retry with a valid folder.',
      });
    }

    return folder;
  }

  async list(workspaceId: string, parentId?: string): Promise<FolderEntity[]> {
    return this.folderRepository.find({
      where: {
        workspaceId,
        parentId: parentId ?? IsNull(),
        isDeleted: false,
      },
      order: {
        name: 'ASC',
      },
    });
  }

  async getFolderPath(workspaceId: string, folderId: string): Promise<FolderEntity[]> {
    const ancestors: FolderEntity[] = [];
    const visited = new Set<string>();
    let currentId: string | null = folderId;
    while (currentId) {
      if (visited.has(currentId) || ancestors.length >= 128) {
        throw new BadRequestException({
          message: 'Folder hierarchy is invalid.',
          errorCode: 'FOLDER_HIERARCHY_INVALID',
        });
      }
      visited.add(currentId);
      const folder = await this.getFolder(currentId, workspaceId);
      if (folder.isDeleted)
        throw new NotFoundException({
          message: 'Folder not found.',
          errorCode: 'FOLDER_NOT_FOUND',
        });
      ancestors.unshift(folder);
      currentId = folder.parentId;
    }
    return ancestors;
  }

  private async buildPath(workspaceId: string, name: string, parentId: string | null): Promise<string> {
    if (!parentId) {
      return `/${name}`;
    }

    const parent = await this.getFolder(parentId, workspaceId);
    return `${parent.path}/${name}`;
  }

  async create(
    actor: { id: string },
    workspaceId: string,
    body: CreateFolderDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<FolderEntity> {
    const parentId = body.parentId ?? null;
    const path = await this.buildPath(workspaceId, body.name, parentId);

    const duplicate = await this.folderRepository.findOne({
      where: {
        workspaceId,
        parentId: parentId ?? IsNull(),
        name: body.name,
        isDeleted: false,
      },
    });

    if (duplicate) {
      throw new ConflictException({
        message: 'Folder name already exists in destination folder.',
        errorCode: 'FOLDER_NAME_CONFLICT',
        suggestedAction: 'Use a unique folder name and retry.',
      });
    }

    const folder = this.folderRepository.create({
      workspaceId,
      parentId,
      name: body.name,
      path,
      createdBy: actor.id,
      updatedBy: actor.id,
    });

    const saved = await this.folderRepository.save(folder);

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'folder.create',
      resourceType: 'folder',
      resourceId: saved.id,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        path,
      },
    });

    return saved;
  }

  async rename(
    actor: { id: string },
    workspaceId: string,
    folderId: string,
    body: RenameFolderDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<FolderEntity> {
    const folder = await this.getFolder(folderId, workspaceId);

    const duplicate = await this.folderRepository.findOne({
      where: {
        workspaceId,
        parentId: folder.parentId ?? IsNull(),
        name: body.name,
        isDeleted: false,
      },
    });

    if (duplicate && duplicate.id !== folder.id) {
      throw new ConflictException({
        message: 'Folder name already exists in destination folder.',
        errorCode: 'FOLDER_NAME_CONFLICT',
        suggestedAction: 'Use a unique folder name and retry.',
      });
    }

    const newPath = folder.parentId
      ? `${(await this.getFolder(folder.parentId, workspaceId)).path}/${body.name}`
      : `/${body.name}`;

    const oldPath = folder.path;

    await this.dataSource.transaction(async (manager) => {
      await manager.update(FolderEntity, { id: folder.id }, { name: body.name, path: newPath, updatedBy: actor.id });
      await manager.query(
        `
          UPDATE folders
          SET path = regexp_replace(path, '^' || $1, $2), updated_by = $3
          WHERE workspace_id = $4
            AND path LIKE $5
            AND id <> $6;
        `,
        [oldPath, newPath, actor.id, workspaceId, `${oldPath}/%`, folder.id],
      );
    });

    const refreshed = await this.getFolder(folderId, workspaceId);

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'folder.rename',
      resourceType: 'folder',
      resourceId: folderId,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        oldName: folder.name,
        newName: body.name,
      },
    });

    return refreshed;
  }

  async move(
    actor: { id: string },
    workspaceId: string,
    folderId: string,
    body: MoveFolderDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<FolderEntity> {
    const folder = await this.getFolder(folderId, workspaceId);
    const targetParent = await this.getFolder(body.targetParentId, workspaceId);

    if (targetParent.path.startsWith(`${folder.path}/`) || targetParent.id === folder.id) {
      throw new BadRequestException({
        message: 'Cannot move folder into itself or a descendant.',
        errorCode: 'FOLDER_MOVE_INVALID',
        suggestedAction: 'Choose a different destination folder.',
      });
    }

    const duplicate = await this.folderRepository.findOne({
      where: {
        workspaceId,
        parentId: targetParent.id,
        name: folder.name,
        isDeleted: false,
      },
    });

    if (duplicate) {
      throw new ConflictException({
        message: 'Destination already contains a folder with the same name.',
        errorCode: 'FOLDER_NAME_CONFLICT',
        suggestedAction: 'Rename before moving or choose another destination.',
      });
    }

    const oldPath = folder.path;
    const newPath = `${targetParent.path}/${folder.name}`;

    await this.dataSource.transaction(async (manager) => {
      await manager.update(
        FolderEntity,
        { id: folder.id },
        { parentId: targetParent.id, path: newPath, updatedBy: actor.id },
      );

      await manager.query(
        `
          UPDATE folders
          SET path = regexp_replace(path, '^' || $1, $2), updated_by = $3
          WHERE workspace_id = $4
            AND path LIKE $5
            AND id <> $6;
        `,
        [oldPath, newPath, actor.id, workspaceId, `${oldPath}/%`, folder.id],
      );
    });

    const refreshed = await this.getFolder(folderId, workspaceId);

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'folder.move',
      resourceType: 'folder',
      resourceId: folderId,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        from: oldPath,
        to: newPath,
      },
    });

    return refreshed;
  }

  private async copyFileIntoFolder(
    actor: { id: string },
    workspaceId: string,
    sourceFile: FileEntity,
    targetFolderId: string,
  ): Promise<number> {
    const sourceVersions = await this.versionRepository.find({
      where: { fileId: sourceFile.id },
      order: { versionNumber: 'ASC' },
    });
    const extension = this.normalizeExtension(sourceFile.name);
    const copiedFile = await this.fileRepository.save(
      this.fileRepository.create({
        workspaceId,
        folderId: targetFolderId,
        name: sourceFile.name,
        extension,
        mimeType: sourceFile.mimeType,
        sizeBytes: sourceFile.sizeBytes,
        createdBy: actor.id,
        updatedBy: actor.id,
      }),
    );

    let currentVersionId: string | null = null;
    let copiedBytes = 0;
    for (const version of sourceVersions) {
      copiedBytes += Number(version.sizeBytes);
      const destinationKey = `${workspaceId}/${randomUUID()}${extension ? `.${extension}` : ''}`;
      await this.storageService.copyObject(version.storageKey, destinationKey);
      const copiedVersion = await this.versionRepository.save(
        this.versionRepository.create({
          fileId: copiedFile.id,
          versionNumber: version.versionNumber,
          storageKey: destinationKey,
          sizeBytes: version.sizeBytes,
          mimeType: version.mimeType,
          checksum: version.checksum,
          comment: version.comment,
          isCurrent: version.id === sourceFile.currentVersionId || version.isCurrent,
          metadataSnapshot: version.metadataSnapshot,
          createdBy: version.createdBy,
        }),
      );

      if (copiedVersion.isCurrent) {
        currentVersionId = copiedVersion.id;
      }
    }

    copiedFile.currentVersionId = currentVersionId;
    await this.fileRepository.save(copiedFile);

    const metadata = await this.metadataRepository.findOne({ where: { fileId: sourceFile.id } });
    const documentMetadata = { ...(metadata?.documentMetadata ?? {}) };
    delete documentMetadata.modelConversion;
    await this.metadataRepository.save(
      this.metadataRepository.create({
        fileId: copiedFile.id,
        customMetadata: metadata?.customMetadata ?? {},
        extractedText: metadata?.extractedText ?? '',
        documentMetadata,
      }),
    );

    return copiedBytes;
  }

  async copy(
    actor: { id: string },
    workspaceId: string,
    folderId: string,
    body: CopyFolderDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<FolderEntity> {
    const source = await this.getFolder(folderId, workspaceId);
    const targetParent = await this.getFolder(body.targetParentId, workspaceId);

    if (source.isDeleted) {
      throw new BadRequestException({
        message: 'Deleted folders cannot be copied.',
        errorCode: 'FOLDER_IN_TRASH',
        suggestedAction: 'Restore the folder before copying it.',
      });
    }

    if (targetParent.path.startsWith(`${source.path}/`) || targetParent.id === source.id) {
      throw new BadRequestException({
        message: 'Cannot copy folder into itself or a descendant.',
        errorCode: 'FOLDER_COPY_INVALID',
        suggestedAction: 'Choose a different destination folder.',
      });
    }

    const targetName = body.name?.trim() || `Copy of ${source.name}`;
    const duplicate = await this.folderRepository.findOne({
      where: {
        workspaceId,
        parentId: targetParent.id,
        name: targetName,
        isDeleted: false,
      },
    });

    if (duplicate) {
      throw new ConflictException({
        message: 'Destination already contains a folder with the same name.',
        errorCode: 'FOLDER_NAME_CONFLICT',
        suggestedAction: 'Choose a different copy name or destination folder.',
      });
    }

    const sourceFolders = await this.folderRepository
      .createQueryBuilder('folder')
      .where('folder.workspace_id = :workspaceId', { workspaceId })
      .andWhere('folder.is_deleted = false')
      .andWhere('(folder.id = :folderId OR folder.path LIKE :descendantPath)', {
        folderId,
        descendantPath: `${source.path}/%`,
      })
      .orderBy('length(folder.path)', 'ASC')
      .getMany();
    const sourceFolderIds = sourceFolders.map((folder) => folder.id);
    const sourceFiles = await this.fileRepository.find({
      where: sourceFolderIds.map((id) => ({ workspaceId, folderId: id, isDeleted: false })),
    });
    const sourceFileIds = sourceFiles.map((file) => file.id);
    const sourceVersions = sourceFileIds.length > 0
      ? await this.versionRepository.find({ where: sourceFileIds.map((fileId) => ({ fileId })) })
      : [];
    const bytesToReserve = sourceVersions.reduce((sum, version) => sum + Number(version.sizeBytes), 0);
    const workspace = await this.getWorkspace(workspaceId);
    await this.storagePoolsService.enforcePersonalPoolQuota(workspace.createdBy, bytesToReserve);
    await this.enforceWorkspaceQuotaLimit(workspace, bytesToReserve);

    const folderMap = new Map<string, FolderEntity>();
    let copiedRoot: FolderEntity | null = null;

    for (const folder of sourceFolders) {
      const parentCopy = folder.parentId ? folderMap.get(folder.parentId) : null;
      const isRoot = folder.id === source.id;
      const parentId = isRoot ? targetParent.id : parentCopy?.id ?? targetParent.id;
      const name = isRoot ? targetName : folder.name;
      const parentPath = isRoot ? targetParent.path : parentCopy?.path ?? targetParent.path;
      const copied = await this.folderRepository.save(
        this.folderRepository.create({
          workspaceId,
          parentId,
          name,
          path: `${parentPath}/${name}`,
          createdBy: actor.id,
          updatedBy: actor.id,
        }),
      );
      folderMap.set(folder.id, copied);
      if (isRoot) {
        copiedRoot = copied;
      }
    }

    let copiedBytes = 0;
    for (const file of sourceFiles) {
      const targetFolder = folderMap.get(file.folderId);
      if (targetFolder) {
        copiedBytes += await this.copyFileIntoFolder(actor, workspaceId, file, targetFolder.id);
      }
    }

    workspace.storageUsedBytes = String(Number(workspace.storageUsedBytes) + copiedBytes);
    await this.workspaceRepository.save(workspace);
    await this.storagePoolsService.increasePersonalUsage(workspace.createdBy, copiedBytes);

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'folder.copy',
      resourceType: 'folder',
      resourceId: copiedRoot?.id ?? folderId,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        sourceFolderId: folderId,
        targetParentId: body.targetParentId,
        foldersCopied: sourceFolders.length,
        filesCopied: sourceFiles.length,
      },
    });

    return copiedRoot as FolderEntity;
  }

  async softDelete(
    actor: { id: string },
    workspaceId: string,
    folderId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    await this.setFolderDeletion(actor, workspaceId, folderId, true, context);
  }

  async restore(
    actor: { id: string },
    workspaceId: string,
    folderId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    await this.setFolderDeletion(actor, workspaceId, folderId, false, context);
  }

  private async setFolderDeletion(
    actor: { id: string }, workspaceId: string, folderId: string, isDeleted: boolean,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    await this.dataSource.transaction(async manager => {
      const folders = manager.getRepository(FolderEntity);
      const root = await folders.findOne({ where: { id: folderId, workspaceId }, lock: { mode: 'pessimistic_write' } });
      if (!root) throw new NotFoundException({ message: 'Folder not found.', errorCode: 'FOLDER_NOT_FOUND' });
      if (!isDeleted && !root.isDeleted) return;
      const escapedPath = root.path.replace(/[\\%_]/g, '\\$&');
      const descendants = await folders.createQueryBuilder('folder')
        .where('folder.workspace_id = :workspaceId', { workspaceId })
        .andWhere('(folder.id = :folderId OR folder.path LIKE :descendantPath)', { folderId, descendantPath: root.path === '/' ? '/%' : `${escapedPath}/%` })
        .orderBy('folder.id', 'ASC').setLock('pessimistic_write').getMany();
      const folderIds = descendants.map(folder => folder.id);
      const files = manager.getRepository(FileEntity);
      const children = await files.createQueryBuilder('file')
        .where('file.workspace_id = :workspaceId', { workspaceId })
        .andWhere('file.folder_id IN (:...folderIds)', { folderIds })
        .orderBy('file.id', 'ASC').setLock('pessimistic_write').getMany();
      if (children.some(file => file.purgeRequestedAt)) throw new BadRequestException({ message: 'Folder contains a file queued for permanent deletion.', errorCode: 'FILE_PURGE_PENDING' });
      const deletedAt = isDeleted ? new Date() : null;
      await folders.update({ id: In(folderIds), workspaceId }, { isDeleted, deletedAt, updatedBy: actor.id });
      if (children.length) await files.update({ id: In(children.map(file => file.id)), workspaceId }, { isDeleted, deletedAt, deletedBy: isDeleted ? actor.id : null, updatedBy: actor.id });
      await this.auditService.log({ workspaceId, userId: actor.id, action: isDeleted ? 'folder.delete' : 'folder.restore', resourceType: 'folder', resourceId: folderId, ipAddress: context?.ipAddress, userAgent: context?.userAgent, details: { path: root.path, folders: folderIds.length, files: children.length } }, manager);
    });
  }

  async listTrash(workspaceId: string): Promise<{ items: FolderEntity[]; total: number }> {
    const [items, total] = await this.folderRepository.findAndCount({
      where: {
        workspaceId,
        isDeleted: true,
      },
      order: {
        deletedAt: 'DESC',
      },
    });
    return { items, total };
  }
}
