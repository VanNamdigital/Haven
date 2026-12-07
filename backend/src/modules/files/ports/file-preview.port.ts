import { AntivirusScanStatus } from '@entities/index';
import { DownloadQueryDto } from '../dto-files';
import { Readable } from 'node:stream';
import { PreviewKind } from '../file-capabilities';
import { ProtectedFileRouteGrant } from '../protected-file-route';
import { PreviewStatusResponse } from '../file-service.types';
import type { FileLockOperation, FileLockResult } from '@common/file-edit-locks.service';

export const FILE_PREVIEW_PORT = Symbol('platform.file-preview-port');

export interface FilePreviewPort {
  getPreviewStatus(
    actor: { id: string },
    fileId: string,
    query: DownloadQueryDto,
  ): Promise<PreviewStatusResponse>;
  retryPreview(
    actor: { id: string },
    fileId: string,
    body: DownloadQueryDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<PreviewStatusResponse>;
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
  }>;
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
  }>;
  getWopiFileInfo(fileId: string, accessToken: string): Promise<Record<string, unknown>>;
  processWopiLock(fileId: string, accessToken: string, operation: FileLockOperation, lock?: string, oldLock?: string): Promise<FileLockResult>;
  getWopiFileContents(
    fileId: string,
    accessToken: string,
  ): Promise<{ buffer: Buffer; fileName: string; mimeType: string; sizeBytes: string }>;
  putWopiFileContents(
    fileId: string,
    accessToken: string,
    stream: Readable,
    contentLength?: number,
    lock?: string,
  ): Promise<Record<string, unknown>>;
  getProtectedModelContents(
    fileId: string,
    accessToken: string,
  ): Promise<{
    buffer: Buffer;
    fileName: string;
    mimeType: string;
    contentType: string;
    sizeBytes: string;
  }>;
  getProtectedModelStream(
    fileId: string,
    accessToken: string,
  ): Promise<{
    stream: Readable;
    fileName: string;
    mimeType: string;
    contentType: string;
    sizeBytes: string;
  }>;
  getOfficeDocumentUrl(fileId: string, accessToken: string): string;
  getProtectedThumbnailContents(
    fileId: string,
    accessToken: string,
  ): Promise<{
    buffer: Buffer;
    fileName: string;
    mimeType: string;
    contentType: string;
    sizeBytes: string;
  }>;
  getProtectedThumbnailStream(
    fileId: string,
    accessToken: string,
  ): Promise<{
    stream: Readable;
    fileName: string;
    mimeType: string;
    contentType: string;
    sizeBytes: string;
  }>;
}
