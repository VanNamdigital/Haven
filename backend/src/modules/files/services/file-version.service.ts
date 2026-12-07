import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { FileEntity, FileVersionEntity, StorageReservationStatus, WorkspaceEntity } from '@entities/index';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import { FileVersionQueryService, VersionHistoryItem } from '../file-version-query.service';
import { Inject } from '@nestjs/common';
import {
  AUDIT_SINK,
  AuditSink,
  EVENT_PUBLISHER_PORT,
  type EventPublisherPort,
  OBJECT_STORAGE_PORT,
  ObjectStoragePort,
} from '@platform/ports';
import { createFileAvailabilityEvents } from '@platform/events/file-availability-events';
import { FileQueryService } from './file-query.service';
import { FileSecurityService } from './file-security.service';
import { FileReservationService } from './file-reservation.service';

@Injectable()
export class FileVersionService {
  constructor(
    private readonly fileVersionQueryService: FileVersionQueryService,
    private readonly query: FileQueryService,
    private readonly security: FileSecurityService,
    @InjectRepository(FileVersionEntity)
    private readonly versionRepository: Repository<FileVersionEntity>,
    private readonly storagePoolsService: StoragePoolsService,
    private readonly reservation: FileReservationService,
    @Inject(OBJECT_STORAGE_PORT) private readonly storageService: ObjectStoragePort,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    private readonly dataSource: DataSource,
    @Inject(EVENT_PUBLISHER_PORT)
    private readonly eventPublisher: EventPublisherPort,
  ) {}

  async compareVersions(
      actor: { id: string },
      workspaceId: string,
      fileId: string,
      leftVersionId: string,
      rightVersionId: string,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<Record<string, unknown>> {
      return this.fileVersionQueryService.compareVersions(
        actor,
        workspaceId,
        fileId,
        leftVersionId,
        rightVersionId,
        context,
      );
    }
  
  async compareFiles(
      actor: { id: string },
      workspaceId: string,
      leftFileId: string,
      rightFileId: string,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<Record<string, unknown>> {
      return this.fileVersionQueryService.compareFiles(
        actor,
        workspaceId,
        leftFileId,
        rightFileId,
        context,
      );
    }
  
  async listVersions(workspaceId: string, fileId: string): Promise<VersionHistoryItem[]> {
      return this.fileVersionQueryService.listVersions(workspaceId, fileId);
    }
  
  async rollbackVersion(
      actor: { id: string },
      workspaceId: string,
      fileId: string,
      versionId: string,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<FileVersionEntity> {
      const file = await this.query.resolveFileWithVersion(fileId, workspaceId);
      await this.security.assertFileCleanForAction(actor, file, 'versioned', context);
      await this.security.assertFileWritable(actor, workspaceId, file, 'rolled back');
      const sourceVersion = await this.versionRepository.findOne({
        where: {
          id: versionId,
          fileId,
        },
      });
  
      if (!sourceVersion) {
        throw new NotFoundException({
          message: 'Version to rollback from was not found.',
          errorCode: 'VERSION_NOT_FOUND',
          suggestedAction: 'Use an existing version ID and retry.',
        });
      }
      this.security.assertVersionPromoted(sourceVersion, 'promoted');
  
      const extension = this.security.normalizeExtension(file.name);
      const newStorageKey = `${workspaceId}/${randomUUID()}${extension ? `.${extension}` : ''}`;
      const workspace = await this.query.getWorkspace(workspaceId);
      // Record compensation before COPY, so a crash after COPY cannot orphan it.
      await this.storageService.scheduleObjectCleanup('original', newStorageKey, 'rollback-compensation', fileId, 15 * 60_000);
      await this.reservation.reserveUploadQuota({ actorId: actor.id, workspace, objectKey: newStorageKey, sizeBytes: Number(sourceVersion.sizeBytes), expiresInSeconds: 3600 });

      let saved: FileVersionEntity;
      try {
        await this.storageService.copyObject(sourceVersion.storageKey, newStorageKey);
        saved = await this.dataSource.transaction(async (manager) => {
          const versionRepository = manager.getRepository(FileVersionEntity);
          const fileRepository = manager.getRepository(FileEntity);
          const workspaceRepository = manager.getRepository(WorkspaceEntity);
          const lockedFile = await fileRepository.findOne({ where: { id: fileId, workspaceId }, lock: { mode: 'pessimistic_write' } });
          if (!lockedFile || lockedFile.purgeRequestedAt) throw new BadRequestException({ message: 'File is being permanently deleted.', errorCode: 'FILE_PURGE_PENDING' });
          const lockedSource = await versionRepository.findOne({ where: { id: versionId, fileId }, lock: { mode: 'pessimistic_write' } });
          if (!lockedSource) throw new NotFoundException({ message: 'Rollback source was deleted by retention.', errorCode: 'VERSION_NOT_FOUND' });
          this.security.assertVersionPromoted(lockedSource, 'promoted');
          const latest = await versionRepository.findOne({ where: { fileId }, order: { versionNumber: 'DESC' } });
          const nextVersionNumber = (latest?.versionNumber ?? 0) + 1;

          await versionRepository.update({ fileId, isCurrent: true }, { isCurrent: false });
          const rollbackVersion = versionRepository.create({
            fileId,
            versionNumber: nextVersionNumber,
            storageKey: newStorageKey,
            sizeBytes: sourceVersion.sizeBytes,
            mimeType: sourceVersion.mimeType,
            checksum: sourceVersion.checksum,
            isCurrent: true,
            metadataSnapshot: sourceVersion.metadataSnapshot,
            comment: `Rollback from version ${sourceVersion.versionNumber}`,
            createdBy: actor.id,
          });
          const createdVersion = await versionRepository.save(rollbackVersion);
          await this.reservation.attachReservationToFile({ objectKey: newStorageKey, fileId, versionId: createdVersion.id, actorId: actor.id, sizeBytes: Number(sourceVersion.sizeBytes), status: StorageReservationStatus.PROMOTED, releasedAt: new Date(), manager });

          lockedFile.currentVersionId = createdVersion.id;
          lockedFile.sizeBytes = sourceVersion.sizeBytes;
          lockedFile.mimeType = sourceVersion.mimeType;
          lockedFile.updatedBy = actor.id;
          await fileRepository.save(lockedFile);

          await workspaceRepository.createQueryBuilder().update(WorkspaceEntity).set({ storageUsedBytes: () => 'storage_used_bytes + :bytes' }).where('id = :id', { id: workspaceId, bytes: sourceVersion.sizeBytes }).execute();
          await this.storagePoolsService.increasePersonalUsage(
            workspace.createdBy,
            BigInt(sourceVersion.sizeBytes),
            manager,
          );

          await Promise.all(
            createFileAvailabilityEvents({
              workspaceId,
              actorId: actor.id,
              fileId,
              fileVersionId: createdVersion.id,
              folderId: file.folderId,
              fileName: file.name,
              versionNumber: createdVersion.versionNumber,
              mimeType: createdVersion.mimeType,
              sizeBytes: createdVersion.sizeBytes,
              isNewFile: false,
            }).map((event) => this.eventPublisher.publish(event, manager)),
          );

          await this.auditService.log({ workspaceId, userId: actor.id, action: 'file.version.rollback', resourceType: 'file_version', resourceId: createdVersion.id, details: { rolledBackFrom: sourceVersion.id, versionNumber: createdVersion.versionNumber } }, manager);
          return createdVersion;
        });
      } catch (error) {
        await this.reservation.releaseUploadReservation(newStorageKey, StorageReservationStatus.FAILED);
        // Object storage is outside PostgreSQL; remove a failed rollback copy.
        await this.storageService.scheduleObjectCleanup('original', newStorageKey, 'rollback-compensation', fileId);
        throw error;
      }
  
      return saved;
    }
}
