import { Injectable } from '@nestjs/common';
import { AntivirusScanStatus } from '@entities/index';
import { DownloadQueryDto } from '@modules/files/dto-files';
import { Readable } from 'node:stream';
import { PreviewKind } from '@modules/files/file-capabilities';
import { ProtectedFileRouteGrant } from '@modules/files/protected-file-route';
import { PreviewStatusResponse } from '@modules/files/file-service.types';
import { FilePreviewPort } from '@modules/files/ports/file-preview.port';
import { FilePreviewService } from './file-preview.service';
import { FilePreviewContentService } from './file-preview-content.service';
import { FileWopiService } from './file-wopi.service';
import type { FileLockOperation, FileLockResult } from '@common/file-edit-locks.service';

@Injectable()
export class FilePreviewAdapter implements FilePreviewPort {
  constructor(private readonly preview: FilePreviewService, private readonly model: FilePreviewContentService, private readonly wopi: FileWopiService) {}

  getPreviewStatus(
    actor: { id: string },
    fileId: string,
    query: DownloadQueryDto,
  ): Promise<PreviewStatusResponse> {
    return this.preview.getPreviewStatus(actor, fileId, query);
  }

  retryPreview(
    actor: { id: string },
    fileId: string,
    body: DownloadQueryDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<PreviewStatusResponse> {
    return this.preview.retryPreview(actor, fileId, body, context);
  }

  getPreviewOpenTabUrl(
    actor: { id: string },
    fileId: string,
    query: DownloadQueryDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<{
    fileId: string;
    fileName: string;
    versionId: string;
    openUrl: string;
    downloadUrl: string;
    expiresInSeconds: number;
    previewStatus: 'supported' | 'unsupported';
    previewUnsupportedReason?: string;
    _routeGrants?: ProtectedFileRouteGrant[];
  }> {
    return this.preview.getPreviewOpenTabUrl(actor, fileId, query, context);
  }

  getPreviewInfo(
    actor: { id: string },
    fileId: string,
    query: DownloadQueryDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<{
    fileId: string;
    fileName: string;
    mimeType: string;
    extension: string;
    sizeBytes: string;
    uploadedAt: string;
    uploadedBy: string;
    antivirusScanStatus: AntivirusScanStatus;
    antivirusScanResult: string | null;
    antivirusScanEngine: string | null;
    antivirusScannedAt: string | null;
    workspaceId: string;
    kind: PreviewKind;
    previewStatus: 'supported' | 'unsupported';
    previewUnsupportedReason?: string;
    previewUrl: string;
    openUrl: string;
    downloadUrl: string;
    thumbnailUrl: string;
    expiresInSeconds: number;
    versionId: string;
    permissions: {
      canEdit: boolean;
      canDownload: boolean;
    };
    capabilities: Record<string, unknown>;
    processing?: Record<string, unknown>;
    _routeGrants?: ProtectedFileRouteGrant[];
  }> {
    return this.preview.getPreviewInfo(actor, fileId, query, context);
  }

  getWopiFileInfo(fileId: string, accessToken: string): Promise<Record<string, unknown>> {
    return this.wopi.getWopiFileInfo(fileId, accessToken);
  }

  processWopiLock(fileId: string, accessToken: string, operation: FileLockOperation, lock?: string, oldLock?: string): Promise<FileLockResult> {
    return this.wopi.processWopiLock(fileId, accessToken, operation, lock, oldLock);
  }

  getWopiFileContents(
    fileId: string,
    accessToken: string,
  ): Promise<{ buffer: Buffer; fileName: string; mimeType: string; sizeBytes: string }> {
    return this.wopi.getWopiFileContents(fileId, accessToken);
  }

  putWopiFileContents(
    fileId: string,
    accessToken: string,
    stream: Readable,
    contentLength?: number,
    lock?: string,
  ): Promise<Record<string, unknown>> {
    return this.wopi.putWopiFileContents(fileId, accessToken, stream, contentLength, lock);
  }

  getProtectedModelContents(
    fileId: string,
    accessToken: string,
  ): Promise<{
    buffer: Buffer;
    fileName: string;
    mimeType: string;
    contentType: string;
    sizeBytes: string;
  }> {
    return this.model.getProtectedModelContents(fileId, accessToken);
  }

  getProtectedModelStream(
    fileId: string,
    accessToken: string,
  ): Promise<{
    stream: Readable;
    fileName: string;
    mimeType: string;
    contentType: string;
    sizeBytes: string;
  }> {
    return this.model.getProtectedModelStream(fileId, accessToken);
  }

  getOfficeDocumentUrl(fileId: string, accessToken: string): string {
    return this.wopi.getOfficeDocumentUrl(fileId, accessToken);
  }

  getProtectedThumbnailContents(
    fileId: string,
    accessToken: string,
  ): Promise<{
    buffer: Buffer;
    fileName: string;
    mimeType: string;
    contentType: string;
    sizeBytes: string;
  }> {
    return this.model.getProtectedThumbnailContents(fileId, accessToken);
  }

  getProtectedThumbnailStream(
    fileId: string,
    accessToken: string,
  ): Promise<{
    stream: Readable;
    fileName: string;
    mimeType: string;
    contentType: string;
    sizeBytes: string;
  }> {
    return this.model.getProtectedThumbnailStream(fileId, accessToken);
  }
}
