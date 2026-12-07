import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import { FileEntity, FileMetadataEntity, FileVersionEntity, FolderEntity, WorkspaceEntity } from '@entities/index';
import { CopyFileDto, MoveFileDto, RenameFileDto, UpdateMetadataDto } from '../dto-files';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { WorkspaceRole } from '@common/guards/workspace-role.enum';
import { Inject } from '@nestjs/common';
import { OBJECT_STORAGE_PORT, ObjectStoragePort, AUDIT_SINK, AuditSink, JOB_DISPATCH_PORT, JobDispatchPort } from '@platform/ports';
import { FileQueryService } from './file-query.service';
import { FileSecurityService } from './file-security.service';
import { FileReservationService } from './file-reservation.service';

@Injectable()
export class FileLifecycleService {
  constructor(
    private readonly query: FileQueryService,
    private readonly security: FileSecurityService,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    @InjectRepository(FileMetadataEntity)
    private readonly metadataRepository: Repository<FileMetadataEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly versionRepository: Repository<FileVersionEntity>,
    private readonly storagePoolsService: StoragePoolsService,
    private readonly reservation: FileReservationService,
    @Inject(OBJECT_STORAGE_PORT) private readonly storageService: ObjectStoragePort,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    @Inject(JOB_DISPATCH_PORT) private readonly jobsService: JobDispatchPort,
    @InjectRepository(FolderEntity)
    private readonly folderRepository: Repository<FolderEntity>,
    private readonly workspaceAccessService: WorkspaceAccessService,
    private readonly configService: ConfigService,
  ) {}

  async rename(
      actor: { id: string },
      workspaceId: string,
      fileId: string,
      body: RenameFileDto,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<FileEntity> {
      const file = await this.query.resolveFileWithVersion(fileId, workspaceId);
      await this.security.assertFileCleanForAction(actor, file, 'renamed', context);
      await this.security.assertFileWritable(actor, workspaceId, file, 'renamed');
  
      const duplicate = await this.fileRepository.findOne({
        where: {
          workspaceId,
          folderId: file.folderId,
          name: body.name,
          isDeleted: false,
        },
      });
  
      if (duplicate && duplicate.id !== file.id) {
        throw new ConflictException({
          message: 'A file with the same name already exists in this folder.',
          errorCode: 'FILE_NAME_CONFLICT',
          suggestedAction: 'Choose a different name and retry.',
        });
      }
  
      file.name = body.name;
      file.extension = this.security.normalizeExtension(body.name);
      file.updatedBy = actor.id;
      const saved = await this.fileRepository.save(file);
  
      await this.auditService.log({
        workspaceId,
        userId: actor.id,
        action: 'file.rename',
        resourceType: 'file',
        resourceId: fileId,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: { name: body.name },
      });
  
      return saved;
    }
  
  async move(
      actor: { id: string },
      workspaceId: string,
      fileId: string,
      body: MoveFileDto,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<FileEntity> {
      const file = await this.query.resolveFileWithVersion(fileId, workspaceId);
      await this.security.assertFileCleanForAction(actor, file, 'moved', context);
      await this.security.assertFileWritable(actor, workspaceId, file, 'moved');
      await this.query.getFolder(workspaceId, body.targetFolderId);
  
      const duplicate = await this.fileRepository.findOne({
        where: {
          workspaceId,
          folderId: body.targetFolderId,
          name: file.name,
          isDeleted: false,
        },
      });
  
      if (duplicate) {
        throw new ConflictException({
          message: 'Destination folder already contains file with the same name.',
          errorCode: 'FILE_NAME_CONFLICT',
          suggestedAction: 'Rename before moving or choose another folder.',
        });
      }
  
      file.folderId = body.targetFolderId;
      file.updatedBy = actor.id;
      const saved = await this.fileRepository.save(file);
  
      await this.auditService.log({
        workspaceId,
        userId: actor.id,
        action: 'file.move',
        resourceType: 'file',
        resourceId: fileId,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: {
          targetFolderId: body.targetFolderId,
        },
      });
  
      return saved;
    }
  
  async nextAvailableCopyName(
      workspaceId: string,
      folderId: string,
      originalName: string,
    ): Promise<string> {
      const parsed = path.parse(originalName);
      let candidate = `Copy of ${originalName}`;
      let counter = 2;
  
      while (
        await this.fileRepository.findOne({
          where: {
            workspaceId,
            folderId,
            name: candidate,
            isDeleted: false,
          },
        })
      ) {
        candidate = `Copy ${counter} of ${parsed.name}${parsed.ext}`;
        counter += 1;
      }
  
      return candidate;
    }
  
  async cloneMetadata(sourceFileId: string, targetFileId: string): Promise<void> {
      const metadata = await this.metadataRepository.findOne({ where: { fileId: sourceFileId } });
      if (!metadata) {
        await this.metadataRepository.save(
          this.metadataRepository.create({
            fileId: targetFileId,
            customMetadata: {},
            extractedText: '',
            documentMetadata: {},
          }),
        );
        return;
      }
  
      const documentMetadata = { ...(metadata.documentMetadata ?? {}) };
      delete documentMetadata.modelConversion;
  
      await this.metadataRepository.save(
        this.metadataRepository.create({
          fileId: targetFileId,
          customMetadata: metadata.customMetadata ?? {},
          extractedText: metadata.extractedText ?? '',
          documentMetadata,
        }),
      );
    }
  
  async copy(
      actor: { id: string },
      workspaceId: string,
      fileId: string,
      body: CopyFileDto,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<FileEntity> {
      const source = await this.query.resolveFileWithVersion(fileId, workspaceId);
      await this.security.assertFileCleanForAction(actor, source, 'copied', context);
      if (source.isDeleted) {
        throw new NotFoundException({
          message: 'Deleted files cannot be copied.',
          errorCode: 'FILE_IN_TRASH',
          suggestedAction: 'Restore the file before copying it.',
        });
      }
  
      await this.query.getFolder(workspaceId, body.targetFolderId);
      const targetName =
        body.name?.trim() ||
        (await this.nextAvailableCopyName(workspaceId, body.targetFolderId, source.name));
      const duplicate = await this.fileRepository.findOne({
        where: {
          workspaceId,
          folderId: body.targetFolderId,
          name: targetName,
          isDeleted: false,
        },
      });
  
      if (duplicate) {
        throw new ConflictException({
          message: 'Destination folder already contains file with the same name.',
          errorCode: 'FILE_NAME_CONFLICT',
          suggestedAction: 'Choose a different copy name or destination folder.',
        });
      }
  
      const sourceVersions = (
        await this.versionRepository.find({
          where: { fileId: source.id },
          order: { versionNumber: 'ASC' },
        })
      ).filter((version) => !version.quotaReleasedAt && !version.retentionRequestedAt && !this.security.isPendingTempVersion(version));
      if (sourceVersions.length === 0) {
        throw new NotFoundException({
          message: 'No versions were found for the source file.',
          errorCode: 'FILE_VERSION_NOT_FOUND',
          suggestedAction: 'Upload a file version before copying.',
        });
      }
  
      const bytesToReserve = sourceVersions.reduce(
        (sum, version) => sum + Number(version.sizeBytes),
        0,
      );
      const workspace = await this.query.getWorkspace(workspaceId);
      await this.storagePoolsService.enforcePersonalPoolQuota(workspace.createdBy, bytesToReserve);
      await this.reservation.enforceWorkspaceQuotaLimit(workspace, bytesToReserve);
      await this.reservation.enforceUserAndTeamQuota(actor.id, bytesToReserve);
  
      const targetExtension = this.security.normalizeExtension(targetName);
      const copiedFile = await this.fileRepository.save(
        this.fileRepository.create({
          workspaceId,
          folderId: body.targetFolderId,
          name: targetName,
          extension: targetExtension,
          mimeType: source.mimeType,
          sizeBytes: source.sizeBytes,
          createdBy: actor.id,
          updatedBy: actor.id,
        }),
      );
  
      let currentCopyVersionId: string | null = null;
      let currentCopyStorageKey: string | null = null;
      let currentCopyMimeType = source.mimeType;
  
      for (const version of sourceVersions) {
        const destinationKey = `${workspaceId}/${randomUUID()}${targetExtension ? `.${targetExtension}` : ''}`;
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
            isCurrent: version.id === source.currentVersionId || version.isCurrent,
            metadataSnapshot: version.metadataSnapshot,
            createdBy: actor.id,
          }),
        );
  
        if (copiedVersion.isCurrent) {
          currentCopyVersionId = copiedVersion.id;
          currentCopyStorageKey = copiedVersion.storageKey;
          currentCopyMimeType = copiedVersion.mimeType;
        }
      }
  
      copiedFile.currentVersionId = currentCopyVersionId;
      await this.fileRepository.save(copiedFile);
      await this.cloneMetadata(source.id, copiedFile.id);
  
      workspace.storageUsedBytes = String(Number(workspace.storageUsedBytes) + bytesToReserve);
      await this.workspaceRepository.save(workspace);
      await this.reservation.increaseUserStorageUsage(workspace.createdBy, bytesToReserve);
  
      if (targetExtension === 'ifc' && currentCopyVersionId && currentCopyStorageKey) {
        await this.jobsService.enqueueFileProcessingJobs({
          workspaceId,
          fileId: copiedFile.id,
          versionId: currentCopyVersionId,
          storageKey: currentCopyStorageKey,
          fileName: copiedFile.name,
          mimeType: currentCopyMimeType,
        });
      }
  
      await this.auditService.log({
        workspaceId,
        userId: actor.id,
        action: 'file.copy',
        resourceType: 'file',
        resourceId: copiedFile.id,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: {
          sourceFileId: source.id,
          targetFolderId: body.targetFolderId,
          copiedVersions: sourceVersions.length,
        },
      });
  
      return copiedFile;
    }
  
  async softDelete(
      actor: { id: string },
      workspaceId: string,
      fileId: string,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<void> {
      const file = await this.query.resolveFileWithVersion(fileId, workspaceId);
      await this.security.assertFileWritable(actor, workspaceId, file, 'deleted');
      file.isDeleted = true;
      file.deletedAt = new Date();
      file.deletedBy = actor.id;
      file.updatedBy = actor.id;
      await this.fileRepository.save(file);
  
      await this.auditService.log({
        workspaceId,
        userId: actor.id,
        action: 'file.delete',
        resourceType: 'file',
        resourceId: fileId,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
      });
    }
  
  async restore(
      actor: { id: string },
      workspaceId: string,
      fileId: string,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<FileEntity> {
      return this.fileRepository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(FileEntity);
      const file = await repository.findOne({
        where: { id: fileId, workspaceId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!file) {
        throw new NotFoundException({ message: 'File not found.', errorCode: 'FILE_NOT_FOUND' });
      }
      if (file.purgeRequestedAt) {
        throw new BadRequestException({ message: 'This file is queued for permanent deletion.', errorCode: 'FILE_PURGE_PENDING' });
      }
      await this.security.assertFileWritable(actor, workspaceId, file, 'restored');
  
      if (file.folderId) {
        const existingFolder = await this.folderRepository.findOne({
          where: {
            id: file.folderId,
            workspaceId,
            isDeleted: false,
          },
        });
  
        if (!existingFolder) {
          const root = await this.folderRepository.findOne({
            where: {
              workspaceId,
              parentId: IsNull(),
              isDeleted: false,
            },
          });
          if (!root) {
            throw new NotFoundException({
              message: 'Workspace root folder is missing.',
              errorCode: 'WORKSPACE_ROOT_MISSING',
              suggestedAction: 'Create a root folder before restoring files.',
            });
          }
          file.folderId = root.id;
        }
      }
  
      file.isDeleted = false;
      file.deletedAt = null;
      file.deletedBy = null;
      file.updatedBy = actor.id;
      const saved = await repository.save(file);
  
      await this.auditService.log({
        workspaceId,
        userId: actor.id,
        action: 'file.restore',
        resourceType: 'file',
        resourceId: fileId,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
      }, manager);
  
      return saved;
      });
    }
  
  async updateMetadata(
      actor: { id: string },
      workspaceId: string,
      fileId: string,
      body: UpdateMetadataDto,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<FileMetadataEntity> {
      const file = await this.query.resolveFileWithVersion(fileId, workspaceId);
      await this.security.assertFileCleanForAction(actor, file, 'updated', context);
      await this.security.assertFileWritable(actor, workspaceId, file, 'updated');
  
      const metadata = await this.metadataRepository.findOne({ where: { fileId } });
      if (!metadata) {
        throw new NotFoundException({
          message: 'File metadata row not found.',
          errorCode: 'FILE_METADATA_NOT_FOUND',
          suggestedAction: 'Retry after upload completion.',
        });
      }
  
      metadata.customMetadata = body.customMetadata ?? {};
      const saved = await this.metadataRepository.save(metadata);
  
      const currentVersion = await this.versionRepository.findOne({
        where: {
          fileId,
          isCurrent: true,
        },
      });
  
      if (currentVersion) {
        currentVersion.metadataSnapshot = saved.customMetadata;
        await this.versionRepository.save(currentVersion);
      }
  
      await this.auditService.log({
        workspaceId,
        userId: actor.id,
        action: 'file.metadata.update',
        resourceType: 'file_metadata',
        resourceId: saved.id,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: {
          fileId,
        },
      });
  
      return saved;
    }
  
  async lock(
      actor: { id: string },
      workspaceId: string,
      fileId: string,
      lock: boolean,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<FileEntity> {
      const file = await this.query.resolveFileWithVersion(fileId, workspaceId);
  
      if (lock) {
        if (file.lockedBy && file.lockedBy !== actor.id) {
          throw new ConflictException({
            message: 'File is already locked by another user.',
            errorCode: 'FILE_LOCKED',
            suggestedAction: 'Wait for lock release or request admin override.',
          });
        }
  
        file.lockedBy = actor.id;
        file.lockedAt = new Date();
      } else {
        if (file.lockedBy && file.lockedBy !== actor.id) {
          const role = await this.workspaceAccessService.getRole(actor.id, workspaceId);
          if (
            role !== WorkspaceRole.OWNER &&
            role !== WorkspaceRole.MANAGER &&
            role !== WorkspaceRole.WORKSPACE_ADMIN &&
            role !== WorkspaceRole.SUPER_ADMIN
          ) {
            throw new ForbiddenException({
              message: 'Only lock owner or workspace admin can unlock this file.',
              errorCode: 'LOCK_OVERRIDE_FORBIDDEN',
              suggestedAction: 'Ask lock owner or workspace admin to unlock.',
            });
          }
        }
        file.lockedBy = null;
        file.lockedAt = null;
      }
  
      const saved = await this.fileRepository.save(file);
  
      await this.auditService.log({
        workspaceId,
        userId: actor.id,
        action: lock ? 'file.lock' : 'file.unlock',
        resourceType: 'file',
        resourceId: fileId,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
      });
  
      return saved;
    }
  
  @Cron('*/15 * * * *')
    async releaseExpiredLocks(): Promise<void> {
      const timeoutHours = this.configService.getOrThrow<number>('app.lockTimeoutHours');
      const threshold = new Date(Date.now() - timeoutHours * 60 * 60 * 1000);
  
      await this.fileRepository
        .createQueryBuilder()
        .update(FileEntity)
        .set({
          lockedBy: null,
          lockedAt: null,
        })
        .where('locked_at IS NOT NULL')
        .andWhere('locked_at <= :threshold', { threshold: threshold.toISOString() })
        .execute();
    }
}
