import { BadRequestException, ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import { AntivirusScanStatus, FileEntity, FileMetadataEntity, FileVersionEntity, StorageReservationEntity, StorageReservationStatus, JobType } from '@entities/index';
import { CompleteUploadDto, CreateUploadUrlDto } from '../dto-files';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import { Readable } from 'node:stream';
import { isUnknownMimeType, normalizeMimeType } from '../file-capabilities';
import { Inject } from '@nestjs/common';
import { OBJECT_STORAGE_PORT, ObjectStoragePort, AUDIT_SINK, AuditSink, JOB_DISPATCH_PORT, JobDispatchPort, UPLOAD_POLICY_PORT, UploadPolicyPort } from '@platform/ports';
import { FileTypeModule, UploadAccessToken, CompleteUploadResult } from '../file-service.types';
import { FileReservationService } from './file-reservation.service';
import { FileQueryService } from './file-query.service';
import { FileSecurityService } from './file-security.service';
import { MetadataValueService } from '@modules/platform/metadata-schema/metadata-value.service';
import { getVerifiedUploadObjectKey } from '../verified-upload-object';
import { createUploadChecksum, doesChecksumMatch, isValidSha256 } from '../upload-checksum';

@Injectable()
export class FileUploadService {
  private static fileTypeModulePromise: Promise<FileTypeModule> | null = null;

  constructor(
    private readonly reservation: FileReservationService,
    @Inject(OBJECT_STORAGE_PORT) private readonly storageService: ObjectStoragePort,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    @Inject(JOB_DISPATCH_PORT) private readonly jobsService: JobDispatchPort,
    private readonly query: FileQueryService,
    private readonly configService: ConfigService,
    private readonly security: FileSecurityService,
    @InjectRepository(StorageReservationEntity)
    private readonly reservationRepository: Repository<StorageReservationEntity>,
    private readonly storagePoolsService: StoragePoolsService,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    private readonly dataSource: DataSource,
    private readonly metadataValues: MetadataValueService,
    @Inject(UPLOAD_POLICY_PORT) private readonly uploadPolicy: UploadPolicyPort,
  ) {}

  async failUploadQueueing(input: {
      workspaceId: string;
      actorId: string;
      fileId: string;
      versionId: string;
      objectKey: string;
      queueType: JobType;
      cleanup: () => Promise<void>;
      error: unknown;
      context?: { ipAddress?: string; userAgent?: string };
    }): Promise<never> {
      const errorMessage = input.error instanceof Error ? input.error.message : String(input.error);
      await input.cleanup().catch(() => undefined);
      await this.reservation.releaseUploadReservation(input.objectKey, StorageReservationStatus.FAILED).catch(
        () => undefined,
      );
      await this.storageService.scheduleObjectCleanup('temp', input.objectKey);
      await this.auditService.log({
        workspaceId: input.workspaceId,
        userId: input.actorId,
        action: 'job.enqueue.failed',
        resourceType: 'file',
        resourceId: input.fileId,
        ipAddress: input.context?.ipAddress,
        userAgent: input.context?.userAgent,
        details: {
          versionId: input.versionId,
          jobType: input.queueType,
          error: errorMessage,
        },
      });
  
      throw new ServiceUnavailableException({
        message: 'Upload could not be queued for antivirus scanning.',
        errorCode: 'UPLOAD_SCAN_QUEUE_UNAVAILABLE',
        suggestedAction: 'Retry the upload after the queue service recovers.',
      });
    }
  
  async enqueueUploadAntivirusScan(input: {
      workspaceId: string;
      actorId: string;
      fileId: string;
      versionId: string;
      objectKey: string;
      scanObjectKey: string;
      finalStorageKey: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      checksum: string | null;
      cleanup: () => Promise<void>;
      context?: { ipAddress?: string; userAgent?: string };
    }): Promise<boolean> {
      try {
        await this.jobsService.enqueueAntivirusScanJob({
          workspaceId: input.workspaceId,
          fileId: input.fileId,
          versionId: input.versionId,
          tempStorageKey: input.scanObjectKey,
          reservationKey: input.objectKey,
          finalStorageKey: input.finalStorageKey,
          fileName: input.fileName,
          mimeType: input.mimeType,
          userId: input.actorId,
          sizeBytes: input.sizeBytes,
          checksum: input.checksum,
        });
        return true;
      } catch (error) {
        await this.storageService.scheduleObjectCleanup('temp', input.scanObjectKey);
        await this.storageService.scheduleObjectCleanup('temp', input.objectKey);
        return await this.failUploadQueueing({
          workspaceId: input.workspaceId,
          actorId: input.actorId,
          fileId: input.fileId,
          versionId: input.versionId,
          objectKey: input.objectKey,
          queueType: JobType.ANTIVIRUS_SCAN,
          context: input.context,
          error,
          cleanup: input.cleanup,
        });
      }
    }
  
  async createUploadUrl(
      actor: { id: string },
      body: CreateUploadUrlDto,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<{ uploadUrl: string; uploadHeaders: Record<string, string>; objectKey: string; expiresInSeconds: number }> {
      const workspace = await this.query.getWorkspace(body.workspaceId);
      await this.query.getFolder(body.workspaceId, body.folderId);
  
      const maxFileSize = this.configService.getOrThrow<number>('app.maxFileSizeBytes');
      if (body.sizeBytes > maxFileSize) {
        throw new BadRequestException({
          message: `File size exceeds the maximum allowed value of ${maxFileSize} bytes.`,
          errorCode: 'FILE_TOO_LARGE',
          suggestedAction: 'Upload a smaller file or split it into chunks.',
        });
      }
  
      const extension = this.security.normalizeExtension(body.fileName);
      const objectKey = `staging/${body.workspaceId}/${randomUUID()}${extension ? `.${extension}` : ''}`;
      const expiresInSeconds = this.configService.getOrThrow<number>('app.presignedUrlExpirySeconds');
      this.security.validateTypeRestrictions(workspace, body.fileName, body.mimeType);
      await this.reservation.reserveUploadQuota({
        actorId: actor.id,
        workspace,
        objectKey,
        sizeBytes: body.sizeBytes,
        expiresInSeconds,
      });
  
      const apiPublicUrl = this.configService.getOrThrow<string>('app.apiPublicUrl');
      const uploadToken = this.security.createSignedRouteToken<UploadAccessToken>({
        objectKey,
        contentType: body.mimeType,
        workspaceId: body.workspaceId,
        userId: actor.id,
        exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
      });
      const uploadUrl = `${apiPublicUrl.replace(/\/$/, '')}/files/upload/content`;
      const uploadHeaders = { Authorization: `Bearer ${uploadToken}` };
  
      await this.auditService.log({
        workspaceId: body.workspaceId,
        userId: actor.id,
        action: 'file.upload.url.generate',
        resourceType: 'file',
        resourceId: objectKey,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: {
          fileName: body.fileName,
          mimeType: body.mimeType,
          sizeBytes: body.sizeBytes,
        },
      });
  
      return { uploadUrl, uploadHeaders, objectKey, expiresInSeconds };
    }
  
  async putProtectedUpload(
      accessToken: string,
      buffer: Buffer,
      contentType: string | undefined,
    ): Promise<void> {
      const token = this.security.verifySignedRouteToken<UploadAccessToken>(
        accessToken,
        'INVALID_UPLOAD_TOKEN',
      );
      const requestContentType = normalizeMimeType(contentType);
      const tokenContentType = normalizeMimeType(token.contentType);
      if (
        requestContentType &&
        tokenContentType &&
        !isUnknownMimeType(requestContentType) &&
        !isUnknownMimeType(tokenContentType) &&
        requestContentType !== tokenContentType
      ) {
        throw new BadRequestException({
          message: 'Upload content type does not match the requested upload.',
          errorCode: 'UPLOAD_CONTENT_TYPE_MISMATCH',
          suggestedAction: 'Restart the upload from the application.',
        });
      }
  
      await this.reservation.assertUploadWritable({
        objectKey: token.objectKey,
        workspaceId: token.workspaceId,
        actorId: token.userId,
      });
      await this.storageService.putTempObject(token.objectKey, buffer, token.contentType);
    }
  
  async putProtectedUploadStream(
      accessToken: string,
      stream: Readable,
      contentType: string | undefined,
      contentLength?: number,
    ): Promise<void> {
      const token = this.security.verifySignedRouteToken<UploadAccessToken>(
        accessToken,
        'INVALID_UPLOAD_TOKEN',
      );
      const requestContentType = normalizeMimeType(contentType);
      const tokenContentType = normalizeMimeType(token.contentType);
      if (
        requestContentType &&
        tokenContentType &&
        !isUnknownMimeType(requestContentType) &&
        !isUnknownMimeType(tokenContentType) &&
        requestContentType !== tokenContentType
      ) {
        throw new BadRequestException({
          message: 'Upload content type does not match the requested upload.',
          errorCode: 'UPLOAD_CONTENT_TYPE_MISMATCH',
          suggestedAction: 'Restart the upload from the application.',
        });
      }
  
      await this.reservation.assertUploadWritable({
        objectKey: token.objectKey,
        workspaceId: token.workspaceId,
        actorId: token.userId,
      });
      await this.storageService.putTempObjectStream(
        token.objectKey,
        stream,
        token.contentType,
        contentLength,
      );
    }
  
  async loadFileTypeModule(): Promise<FileTypeModule> {
      if (!FileUploadService.fileTypeModulePromise) {
        // @ts-expect-error â€” ESM/CJS interop; module exists at runtime
        FileUploadService.fileTypeModulePromise = import('file-type') as Promise<FileTypeModule>;
      }
  
      return FileUploadService.fileTypeModulePromise;
    }
  
  async detectTempMimeType(objectKey: string): Promise<string | undefined> {
      const rangeBuffer = await this.storageService.readTempObjectRange(objectKey, 'bytes=0-511');
      const { fileTypeFromBuffer } = await this.loadFileTypeModule();
      const detected = await fileTypeFromBuffer(rangeBuffer);
      return detected?.mime;
    }

  async computeTempObjectChecksum(objectKey: string, expectedSize: number): Promise<string> {
    const checksum = createUploadChecksum();
    await this.storageService.streamTempObject(objectKey, async (chunk) => checksum.update(chunk));
    return checksum.finish(expectedSize);
  }
  
  buildFinalStorageKey(
      workspaceId: string,
      tempObjectKey: string,
      fileName: string,
    ): string {
      const extension = this.security.normalizeExtension(fileName);
      const candidate = path.basename(tempObjectKey);
      return `${workspaceId}/${candidate || randomUUID()}${extension && !candidate.endsWith(`.${extension}`) ? `.${extension}` : ''}`;
    }
  
  async completeUpload(
      actor: { id: string },
      body: CompleteUploadDto,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<CompleteUploadResult> {
      const workspace = await this.query.getWorkspace(body.workspaceId);
      await this.query.getFolder(body.workspaceId, body.folderId);
  
      let objectMetadata: Awaited<ReturnType<ObjectStoragePort['headTempObject']>>;
      try {
        objectMetadata = await this.storageService.headTempObject(body.objectKey);
      } catch (error) {
        await this.storageService.scheduleObjectCleanup('temp', body.objectKey);
        await this.reservation.releaseUploadReservation(body.objectKey, StorageReservationStatus.FAILED).catch(() => undefined);
        throw error;
      }
      if (objectMetadata.size !== body.sizeBytes) {
        await this.storageService.scheduleObjectCleanup('temp', body.objectKey);
        await this.reservation.releaseUploadReservation(body.objectKey, StorageReservationStatus.FAILED).catch(() => undefined);
        throw new BadRequestException({
          message: 'Uploaded object size does not match the declared size.',
          errorCode: 'UPLOAD_SIZE_MISMATCH',
          suggestedAction: 'Re-upload the file and submit completion again.',
        });
      }

      await this.reservation.sealUploadForVerification({
        objectKey: body.objectKey,
        workspaceId: body.workspaceId,
        actorId: actor.id,
      });
      const verifiedObjectKey = getVerifiedUploadObjectKey(body.workspaceId, body.objectKey);
      try {
        await this.storageService.copyTempObject(body.objectKey, verifiedObjectKey);
      } catch (error) {
        await this.storageService.scheduleObjectCleanup('temp', body.objectKey);
        await this.reservation.releaseUploadReservation(body.objectKey, StorageReservationStatus.FAILED).catch(() => undefined);
        throw error;
      }

      if (body.checksum !== undefined && !isValidSha256(body.checksum)) {
        await this.storageService.scheduleObjectCleanup('temp', verifiedObjectKey);
        await this.storageService.scheduleObjectCleanup('temp', body.objectKey);
        await this.reservation.releaseUploadReservation(body.objectKey, StorageReservationStatus.REJECTED).catch(() => undefined);
        throw new BadRequestException({
          message: 'Checksum must be a 64-character SHA-256 hexadecimal digest.',
          errorCode: 'UPLOAD_CHECKSUM_INVALID',
          suggestedAction: 'Restart the upload and submit a valid SHA-256 checksum.',
        });
      }

      const checksum = await this.computeTempObjectChecksum(verifiedObjectKey, body.sizeBytes).catch(async (error: unknown) => {
        await this.storageService.scheduleObjectCleanup('temp', verifiedObjectKey);
        await this.storageService.scheduleObjectCleanup('temp', body.objectKey);
        await this.reservation.releaseUploadReservation(body.objectKey, StorageReservationStatus.FAILED).catch(() => undefined);
        throw error;
      });
      if (!doesChecksumMatch(body.checksum, checksum)) {
        await this.storageService.scheduleObjectCleanup('temp', verifiedObjectKey);
        await this.storageService.scheduleObjectCleanup('temp', body.objectKey);
        await this.reservation.releaseUploadReservation(body.objectKey, StorageReservationStatus.REJECTED).catch(() => undefined);
        throw new BadRequestException({
          message: 'Client checksum does not match the uploaded content.',
          errorCode: 'UPLOAD_CHECKSUM_MISMATCH',
          suggestedAction: 'Restart the upload from the original file.',
        });
      }
  
      const detectedMimeType = await this.detectTempMimeType(verifiedObjectKey).catch(() => undefined);
  
      if (!this.security.mimeSignatureMatches(body.fileName, body.mimeType, detectedMimeType)) {
        await this.storageService.scheduleObjectCleanup('temp', verifiedObjectKey);
        await this.storageService.scheduleObjectCleanup('temp', body.objectKey);
        await this.reservation.releaseUploadReservation(body.objectKey, StorageReservationStatus.REJECTED).catch(() => undefined);
        throw new BadRequestException({
          message: 'Declared MIME type does not match file content signature.',
          errorCode: 'MIME_SIGNATURE_MISMATCH',
          suggestedAction: 'Upload the file with its real MIME type.',
        });
      }
  
      const capabilities = this.security.validateTypeRestrictions(
        workspace,
        body.fileName,
        body.mimeType,
        detectedMimeType,
      );
      const persistedMimeType = capabilities.effectiveMimeType || body.mimeType;
      const uploadScanStatus = AntivirusScanStatus.PENDING;
      const existingReservation = await this.reservationRepository.findOne({
        where: { objectKey: body.objectKey },
      });
      if (!existingReservation) {
        await this.storagePoolsService.enforcePersonalPoolQuota(workspace.createdBy, body.sizeBytes);
        await this.reservation.enforceWorkspaceQuotaLimit(workspace, body.sizeBytes);
        await this.reservation.enforceUserAndTeamQuota(actor.id, body.sizeBytes);
      }
  
      const extension = this.security.normalizeExtension(body.fileName);
      const existing = await this.fileRepository.findOne({
        where: {
          workspaceId: body.workspaceId,
          folderId: body.folderId,
          name: body.fileName,
          isDeleted: false,
        },
      });
  
      if (existing && !body.createVersion) {
        await this.storageService.scheduleObjectCleanup('temp', verifiedObjectKey);
        await this.storageService.scheduleObjectCleanup('temp', body.objectKey);
        await this.reservation.releaseUploadReservation(body.objectKey, StorageReservationStatus.REJECTED).catch(() => undefined);
        throw new ConflictException({
          message: 'A file with the same name already exists.',
          errorCode: 'FILE_NAME_EXISTS',
          suggestedAction: 'Retry with createVersion=true or rename the file.',
          existingFileId: existing.id,
        });
      }
  
      const policyCheck = await this.uploadPolicy.check({
        workspaceId: body.workspaceId,
        fileId: 'pending',
        fileName: body.fileName,
        extension,
        mimeType: persistedMimeType,
        sizeBytes: body.sizeBytes,
        metadata: {},
        actorId: actor.id,
        action: 'create',
      });
      if (!policyCheck.ok) {
        const blocked = policyCheck.violations.filter((v) => v.severity === 'BLOCK');
        if (blocked.length > 0) {
          await this.storageService.scheduleObjectCleanup('temp', verifiedObjectKey);
          await this.storageService.scheduleObjectCleanup('temp', body.objectKey);
          await this.reservation.releaseUploadReservation(body.objectKey, StorageReservationStatus.REJECTED).catch(() => undefined);
          throw new BadRequestException({
            message: blocked[0]?.message ?? 'Upload blocked by validation rules.',
            errorCode: 'UPLOAD_POLICY_BLOCKED',
            violations: blocked,
            suggestedAction: 'Fix the file name or metadata and retry.',
          });
        }
      }
      if (!existing) {
        const finalStorageKey = this.buildFinalStorageKey(
          body.workspaceId,
          verifiedObjectKey,
          body.fileName,
        );
        const { savedFile, savedVersion } = await this.dataSource.transaction(async (manager) => {
          const fileRepository = manager.getRepository(FileEntity);
          const versionRepository = manager.getRepository(FileVersionEntity);
          const metadataRepository = manager.getRepository(FileMetadataEntity);
  
          const file = fileRepository.create({
            workspaceId: body.workspaceId,
            folderId: body.folderId,
            name: body.fileName,
            extension,
            mimeType: persistedMimeType,
            sizeBytes: String(body.sizeBytes),
            antivirusScanStatus: AntivirusScanStatus.PENDING,
            antivirusScanResult: 'Queued for antivirus scan.',
            antivirusScanEngine: null,
            antivirusScannedAt: null,
            quarantineStorageKey: null,
            createdBy: actor.id,
            updatedBy: actor.id,
          });
          const savedFile = await fileRepository.save(file);
  
          const version = versionRepository.create({
            fileId: savedFile.id,
            versionNumber: 1,
            storageKey: verifiedObjectKey,
            sizeBytes: String(body.sizeBytes),
            mimeType: persistedMimeType,
            isCurrent: false,
            comment: body.versionComment ?? null,
            checksum,
            createdBy: actor.id,
          });
          const savedVersion = await versionRepository.save(version);
          await this.reservation.attachReservationToPendingScan({
            objectKey: body.objectKey,
            fileId: savedFile.id,
            versionId: savedVersion.id,
            actorId: actor.id,
            sizeBytes: body.sizeBytes,
            manager,
          });
  
          const metadata = metadataRepository.create({
            fileId: savedFile.id,
            customMetadata: {},
            extractedText: '',
            documentMetadata: {},
          });
          await metadataRepository.save(metadata);
  
          return { savedFile, savedVersion };
        });
  
        const processingQueued = await this.enqueueUploadAntivirusScan({
          workspaceId: body.workspaceId,
          actorId: actor.id,
          fileId: savedFile.id,
          versionId: savedVersion.id,
          objectKey: body.objectKey,
          scanObjectKey: verifiedObjectKey,
          finalStorageKey,
          fileName: savedFile.name,
          mimeType: savedVersion.mimeType,
          sizeBytes: body.sizeBytes,
          checksum: savedVersion.checksum,
          context,
          cleanup: async () => {
            await this.dataSource.transaction(async (manager) => {
              await manager.getRepository(FileMetadataEntity).delete({ fileId: savedFile.id });
              await manager
                .getRepository(FileVersionEntity)
                .delete({ id: savedVersion.id, fileId: savedFile.id });
              await manager
                .getRepository(FileEntity)
                .delete({ id: savedFile.id, workspaceId: body.workspaceId });
            });
          },
        });
  
        await this.auditService.log({
          workspaceId: body.workspaceId,
          userId: actor.id,
          action: 'file.upload.complete',
          resourceType: 'file',
          resourceId: savedFile.id,
          ipAddress: context?.ipAddress,
          userAgent: context?.userAgent,
          details: {
            version: 1,
            mimeType: persistedMimeType,
            sizeBytes: body.sizeBytes,
            antivirusScanStatus: uploadScanStatus,
          },
        });
  
        const metadataWarnings = await this.metadataValues.checkRequiredOnUpload(
          body.workspaceId,
          savedFile.id,
        );
        return {
          fileId: savedFile.id,
          versionId: savedVersion.id,
          createdVersion: false,
          antivirusScanStatus: uploadScanStatus,
          processingQueued,
          ...(metadataWarnings.length > 0 ? { metadataWarnings } : {}),
        };
      }
  
      await this.security.assertFileCleanForAction(actor, existing, 'versioned', context);
      await this.security.assertFileWritable(actor, body.workspaceId, existing, 'versioned', context);
  
      const finalStorageKey = this.buildFinalStorageKey(
        body.workspaceId,
        verifiedObjectKey,
        body.fileName,
      );
  
      const { savedVersion, nextVersion } = await this.dataSource.transaction(async (manager) => {
        const versionRepository = manager.getRepository(FileVersionEntity);
        const latestVersion = await versionRepository.findOne({
          where: {
            fileId: existing.id,
          },
          order: {
            versionNumber: 'DESC',
          },
        });
        const nextVersion = (latestVersion?.versionNumber ?? 0) + 1;
  
        const createdVersion = versionRepository.create({
          fileId: existing.id,
          versionNumber: nextVersion,
          storageKey: verifiedObjectKey,
          sizeBytes: String(body.sizeBytes),
          mimeType: persistedMimeType,
          isCurrent: false,
          comment: body.versionComment ?? null,
          checksum,
          createdBy: actor.id,
        });
  
        const savedVersion = await versionRepository.save(createdVersion);
        await this.reservation.attachReservationToPendingScan({
          objectKey: body.objectKey,
          fileId: existing.id,
          versionId: savedVersion.id,
          actorId: actor.id,
          sizeBytes: body.sizeBytes,
          manager,
        });
  
        return { savedVersion, nextVersion };
      });
  
      const processingQueued = await this.enqueueUploadAntivirusScan({
        workspaceId: body.workspaceId,
        actorId: actor.id,
        fileId: existing.id,
        versionId: savedVersion.id,
        objectKey: body.objectKey,
        scanObjectKey: verifiedObjectKey,
        finalStorageKey,
        fileName: existing.name,
        mimeType: savedVersion.mimeType,
        sizeBytes: body.sizeBytes,
        checksum: savedVersion.checksum,
        context,
        cleanup: async () => {
          await this.dataSource.transaction(async (manager) => {
            await manager
              .getRepository(FileVersionEntity)
              .delete({ id: savedVersion.id, fileId: existing.id });
          });
        },
      });
  
      await this.auditService.log({
        workspaceId: body.workspaceId,
        userId: actor.id,
        action: 'file.version.create',
        resourceType: 'file_version',
        resourceId: savedVersion.id,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: {
          fileId: existing.id,
          versionNumber: nextVersion,
          antivirusScanStatus: uploadScanStatus,
        },
      });
  
      const metadataWarnings = await this.metadataValues.checkRequiredOnUpload(
        body.workspaceId,
        existing.id,
      );
      return {
        fileId: existing.id,
        versionId: savedVersion.id,
        createdVersion: true,
        antivirusScanStatus: uploadScanStatus,
        processingQueued,
        ...(metadataWarnings.length > 0 ? { metadataWarnings } : {}),
      };
    }
}
