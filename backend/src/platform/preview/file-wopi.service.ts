import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { FileEditLocksService, type FileLockOperation, type FileLockResult } from '@common/file-edit-locks.service';
import { ConfigService } from '@nestjs/config';
import { ShareResourceType } from '@entities/index';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { Permission } from '@common/decorators/permissions.decorator';
import { Readable } from 'node:stream';
import { Inject } from '@nestjs/common';
import { OBJECT_STORAGE_PORT, ObjectStoragePort } from '@platform/ports';
import { FILE_PREVIEW_SOURCE_PORT, FilePreviewSourcePort } from '@modules/files/ports/file-preview-source.port';
import { PdfDeliveryService } from '@platform/delivery/pdf-delivery.service';

@Injectable()
export class FileWopiService {
  constructor(
    private readonly configService: ConfigService,
    @Inject(FILE_PREVIEW_SOURCE_PORT) private readonly files: FilePreviewSourcePort,
    private readonly workspaceAccessService: WorkspaceAccessService,
    @Inject(OBJECT_STORAGE_PORT) private readonly storageService: ObjectStoragePort,
    private readonly delivery: PdfDeliveryService,
    @Optional() private readonly editLocks?: FileEditLocksService,
  ) {}

  private async authorizedFile(fileId: string, accessToken: string, edit = false) {
    const token = this.files.verifyWopiAccessToken(fileId, accessToken);
    if (edit && token.mode !== 'edit') throw new ForbiddenException({ message: 'This Office token is read-only.', errorCode: 'WOPI_READ_ONLY_TOKEN' });
    const file = await this.files.resolveFileWithVersion(fileId, token.workspaceId);
    if (file.isDeleted || file.purgeRequestedAt) throw new NotFoundException({ message: 'The Office file is unavailable.', errorCode: 'FILE_IN_TRASH' });
    const allowed = await this.workspaceAccessService.hasEffectivePermissions(token.userId, token.workspaceId, [edit ? Permission.EDIT : Permission.VIEW], { type: ShareResourceType.FILE, id: file.id });
    if (!allowed) throw new ForbiddenException({ message: 'Office access has been revoked.', errorCode: 'WOPI_PERMISSION_DENIED' });
    await this.files.assertFileCleanForAction({ id: token.userId }, file, edit ? 'versioned' : 'previewed');
    const version = await this.files.findVersion(file.id, token.versionId);
    if (!version) throw new NotFoundException({ message: 'Requested file version does not exist.', errorCode: 'FILE_VERSION_NOT_FOUND' });
    this.files.assertVersionPromoted(version, 'previewed');
    if (edit) {
      if (file.lockedBy && file.lockedBy !== token.userId) throw new ConflictException({ message: 'The file is locked by another user.', errorCode: 'FILE_LOCKED' });
      if (await this.delivery.isRequired(file, version)) throw new ForbiddenException({ message: 'Watermarked PDFs cannot be edited through WOPI.', errorCode: 'WATERMARK_WOPI_READ_ONLY' });
    }
    return { token, file, version };
  }

  async processWopiLock(fileId: string, accessToken: string, operation: FileLockOperation, lock?: string, oldLock?: string): Promise<FileLockResult> {
    await this.authorizedFile(fileId, accessToken, operation !== 'GET_LOCK');
    if (!this.editLocks) throw new ServiceUnavailableException('Office locking is unavailable.');
    return this.editLocks.operate(fileId, operation, lock, oldLock);
  }

  buildOfficeDocumentFrameUrl(
      fileId: string,
      workspaceId: string,
      versionId: string,
      userId: string,
      mode: 'view' | 'edit' = 'view',
    ): string {
      const expiresInSeconds = this.configService.getOrThrow<number>('app.presignedUrlExpirySeconds');
      const collaboraPublicUrl = this.configService.getOrThrow<string>('app.collaboraPublicUrl');
      const collaboraBrowserPath = this.configService.getOrThrow<string>('app.collaboraBrowserPath');
      const wopiBaseUrl = this.configService.getOrThrow<string>('app.wopiBaseUrl');
      const accessToken = this.files.createWopiAccessToken(
        { fileId, workspaceId, versionId, userId, mode },
        expiresInSeconds,
      );
      const wopiSrc = `${wopiBaseUrl.replace(/\/$/, '')}/wopi/files/${fileId}`;
  
      return `${collaboraPublicUrl.replace(/\/$/, '')}${collaboraBrowserPath}?WOPISrc=${encodeURIComponent(
        wopiSrc,
      )}&access_token=${encodeURIComponent(accessToken)}`;
    }
  
  async getWopiFileInfo(fileId: string, accessToken: string): Promise<Record<string, unknown>> {
      const { token, file, version } = await this.authorizedFile(fileId, accessToken);
      const object = await this.delivery.resolve(file, version, token.userId);
      const protectedPdf = await this.delivery.isRequired(file, version);
  
      const userCanWrite =
        !protectedPdf && token.mode === 'edit' && (!file.lockedBy || file.lockedBy === token.userId) &&
        (await this.workspaceAccessService.hasEffectivePermissions(
          token.userId,
          token.workspaceId,
          [Permission.EDIT],
          { type: ShareResourceType.FILE, id: file.id },
        ));
  
      return {
        BaseFileName: file.name,
        OwnerId: file.createdBy,
        Size: Number(object.sizeBytes),
        UserId: token.userId,
        UserFriendlyName: 'DMS Preview',
        Version: version.id,
        UserCanWrite: userCanWrite,
        ReadOnly: !userCanWrite,
        SupportsLocks: userCanWrite && Boolean(this.editLocks),
        SupportsUpdate: userCanWrite,
        SupportsGetLock: userCanWrite && Boolean(this.editLocks),
        SupportsExtendedLockLength: true,
      };
    }
  
  async getWopiFileContents(
      fileId: string,
      accessToken: string,
    ): Promise<{ buffer: Buffer; fileName: string; mimeType: string; sizeBytes: string }> {
      const { token, file, version } = await this.authorizedFile(fileId, accessToken);
      const object = await this.delivery.resolve(file, version, token.userId);
  
      return {
        buffer: object.processed ? await this.storageService.readProcessedObject(object.storageKey) : await this.storageService.readObject(object.storageKey),
        fileName: file.name,
        mimeType: object.processed ? 'application/pdf' : version.mimeType,
        sizeBytes: object.sizeBytes,
      };
    }
  
  async putWopiFileContents(
      fileId: string,
      accessToken: string,
      stream: Readable,
      contentLength?: number,
      lock?: string,
    ): Promise<Record<string, unknown>> {
      const { token, file, version } = await this.authorizedFile(fileId, accessToken, true);
  
      if (!Number.isSafeInteger(contentLength) || !contentLength || contentLength <= 0) {
        throw new BadRequestException({
          message: 'WOPI save request did not include a valid content length.',
          errorCode: 'WOPI_CONTENT_LENGTH_REQUIRED',
          suggestedAction: 'Retry the save from the Office editor.',
        });
      }
  
      if (!this.editLocks) throw new ServiceUnavailableException('Office locking is unavailable.');
      return this.editLocks.withLock(file.id, lock, async () => {
      const upload = await this.files.createUploadUrl(
        { id: token.userId },
        {
          workspaceId: token.workspaceId,
          folderId: file.folderId,
          fileName: file.name,
          mimeType: file.mimeType,
          sizeBytes: contentLength,
        },
      );
      const uploadObjectKey = String((upload as { objectKey: string }).objectKey);
  
      await this.storageService.putTempObjectStream(
        uploadObjectKey,
        stream,
        file.mimeType,
        contentLength,
      );
      const completed = await this.files.completeUpload(
        { id: token.userId },
        {
          workspaceId: token.workspaceId,
          folderId: file.folderId,
          fileName: file.name,
          objectKey: uploadObjectKey,
          mimeType: file.mimeType,
          sizeBytes: contentLength,
          createVersion: true,
        },
      );
  
      return {
        ...completed,
        wopiSave: 'accepted_pending_antivirus_scan',
      };
      }, version.sizeBytes === '0');
    }
  
  getOfficeDocumentUrl(fileId: string, accessToken: string): string {
      const token = this.files.verifyWopiAccessToken(fileId, accessToken);
      return this.buildOfficeDocumentFrameUrl(
        fileId,
        token.workspaceId,
        token.versionId,
        token.userId,
        token.mode === 'edit' ? 'edit' : 'view',
      );
    }
}
