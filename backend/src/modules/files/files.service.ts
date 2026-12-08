import { Injectable } from '@nestjs/common';
import { AntivirusScanStatus, FileEntity, FileMetadataEntity, FileVersionEntity } from '@entities/index';
import { BulkFileOperation, BulkFileOperationDto, CompleteChunkUploadDto, CompleteUploadDto, CopyFileDto, CreateUploadUrlDto, DownloadQueryDto, InitChunkUploadDto, MoveFileDto, RenameFileDto, UpdateMetadataDto, UpdateLegalHoldDto } from './dto-files';
import { Readable } from 'node:stream';
import { PreviewKind } from './file-capabilities';
import { VersionHistoryItem } from './file-version-query.service';
import { ProtectedFileRouteGrant } from './protected-file-route';
import { Inject } from '@nestjs/common';
import { RouteGrantResponse, PreviewStatusResponse, CompleteUploadResult, FileListItem } from './file-service.types';
import { FILE_PREVIEW_PORT, FilePreviewPort } from './ports/file-preview.port';
import type { FileLockOperation, FileLockResult } from '@common/file-edit-locks.service';
import { FileDownloadService } from './services/file-download.service';
import { FileUploadService } from './services/file-upload.service';
import { FileChunkUploadService, InitChunkUploadResult } from './services/file-chunk-upload.service';
import { FileQueryService } from './services/file-query.service';
import { FileVersionService } from './services/file-version.service';
import { FileLifecycleService } from './services/file-lifecycle.service';
import { FileBulkService } from './services/file-bulk.service';
import { FileRetentionService } from './services/file-retention.service';
import { FileReservationService } from './services/file-reservation.service';

/** Stable controller-facing contract; lifecycle logic belongs to the focused services. */
@Injectable()
export class FilesService {
  constructor(private readonly download: FileDownloadService, private readonly upload: FileUploadService, private readonly chunkUpload: FileChunkUploadService, private readonly query: FileQueryService, @Inject(FILE_PREVIEW_PORT) private readonly preview: FilePreviewPort, private readonly version: FileVersionService, private readonly lifecycle: FileLifecycleService, private readonly bulkService: FileBulkService, private readonly retention: FileRetentionService, private readonly reservation: FileReservationService) {}

  getInlineContentDisposition(fileName: string): string {
    return this.download.getInlineContentDisposition(fileName);
  }

  getAttachmentContentDisposition(fileName: string): string {
    return this.download.getAttachmentContentDisposition(fileName);
  }

  createUploadUrl(
    actor: { id: string },
    body: CreateUploadUrlDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<{ uploadUrl: string; uploadHeaders: Record<string, string>; objectKey: string; expiresInSeconds: number }> {
    return this.upload.createUploadUrl(actor, body, context);
  }

  putProtectedUpload(
    accessToken: string,
    buffer: Buffer,
    contentType: string | undefined,
  ): Promise<void> {
    return this.upload.putProtectedUpload(accessToken, buffer, contentType);
  }

  putProtectedUploadStream(
    accessToken: string,
    stream: Readable,
    contentType: string | undefined,
    contentLength?: number,
  ): Promise<void> {
    return this.upload.putProtectedUploadStream(accessToken, stream, contentType, contentLength);
  }

  completeUpload(
    actor: { id: string },
    body: CompleteUploadDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<CompleteUploadResult> {
    return this.upload.completeUpload(actor, body, context);
  }

  initChunkUpload(
    actor: { id: string },
    body: InitChunkUploadDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<InitChunkUploadResult> {
    return this.chunkUpload.initChunkUpload(actor, body, context);
  }

  putChunkPart(
    accessToken: string,
    chunkIndex: number,
    totalChunks: number,
    buffer: Buffer,
  ): Promise<{ partNumber: number; etag: string; size: number }> {
    return this.chunkUpload.putChunkPart(accessToken, chunkIndex, totalChunks, buffer);
  }

  completeChunkUpload(
    actor: { id: string },
    body: CompleteChunkUploadDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<CompleteUploadResult> {
    return this.chunkUpload.completeChunkUpload(actor, body, context);
  }

  listByFolder(
    workspaceId: string,
    folderId: string,
    options?: { take?: number; skip?: number; actorId?: string },
  ): Promise<{ items: FileListItem[]; total: number }> {
    return this.query.listByFolder(workspaceId, folderId, options);
  }

  getNextSequenceNumber(input: {
    workspaceId: string;
    folderId?: string;
    prefix: string;
    extension: string;
  }): Promise<{ nextSequence: string; currentMax: number; suggestedFileName: string }> {
    return this.query.getNextSequenceNumber(input);
  }

  getDownloadUrl(
    actor: { id: string },
    fileId: string,
    query: DownloadQueryDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<{ downloadUrl: string; expiresInSeconds: number; fileName: string } & RouteGrantResponse> {
    return this.download.getDownloadUrl(actor, fileId, query, context);
  }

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
    return this.preview.getWopiFileInfo(fileId, accessToken);
  }

  processWopiLock(fileId: string, accessToken: string, operation: FileLockOperation, lock?: string, oldLock?: string): Promise<FileLockResult> {
    return this.preview.processWopiLock(fileId, accessToken, operation, lock, oldLock);
  }

  getWopiFileContents(
    fileId: string,
    accessToken: string,
  ): Promise<{ buffer: Buffer; fileName: string; mimeType: string; sizeBytes: string }> {
    return this.preview.getWopiFileContents(fileId, accessToken);
  }

  putWopiFileContents(
    fileId: string,
    accessToken: string,
    stream: Readable,
    contentLength?: number,
    lock?: string,
  ): Promise<Record<string, unknown>> {
    return this.preview.putWopiFileContents(fileId, accessToken, stream, contentLength, lock);
  }

  getProtectedFileContents(
    fileId: string,
    accessToken: string,
  ): Promise<{
    buffer: Buffer;
    fileName: string;
    mimeType: string;
    contentType: string;
    sizeBytes: string;
  }> {
    return this.download.getProtectedFileContents(fileId, accessToken);
  }

  getProtectedFileStream(
    fileId: string,
    accessToken: string,
    rangeHeader?: string,
  ): Promise<{
    stream: Readable;
    fileName: string;
    mimeType: string;
    contentType: string;
    sizeBytes: string;
    range?: { start: number; end: number; contentLength: number; contentRange: string };
  }> {
    return this.download.getProtectedFileStream(fileId, accessToken, rangeHeader);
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
    return this.preview.getProtectedModelContents(fileId, accessToken);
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
    return this.preview.getProtectedModelStream(fileId, accessToken);
  }

  getOfficeDocumentUrl(fileId: string, accessToken: string): string {
    return this.preview.getOfficeDocumentUrl(fileId, accessToken);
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
    return this.preview.getProtectedThumbnailContents(fileId, accessToken);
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
    return this.preview.getProtectedThumbnailStream(fileId, accessToken);
  }

  compareVersions(
    actor: { id: string },
    workspaceId: string,
    fileId: string,
    leftVersionId: string,
    rightVersionId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<Record<string, unknown>> {
    return this.version.compareVersions(actor, workspaceId, fileId, leftVersionId, rightVersionId, context);
  }

  compareFiles(
    actor: { id: string },
    workspaceId: string,
    leftFileId: string,
    rightFileId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<Record<string, unknown>> {
    return this.version.compareFiles(actor, workspaceId, leftFileId, rightFileId, context);
  }

  rename(
    actor: { id: string },
    workspaceId: string,
    fileId: string,
    body: RenameFileDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<FileEntity> {
    return this.lifecycle.rename(actor, workspaceId, fileId, body, context);
  }

  move(
    actor: { id: string },
    workspaceId: string,
    fileId: string,
    body: MoveFileDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<FileEntity> {
    return this.lifecycle.move(actor, workspaceId, fileId, body, context);
  }

  copy(
    actor: { id: string },
    workspaceId: string,
    fileId: string,
    body: CopyFileDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<FileEntity> {
    return this.lifecycle.copy(actor, workspaceId, fileId, body, context);
  }

  bulk(
    actor: { id: string },
    body: BulkFileOperationDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<{
    operation: BulkFileOperation;
    total: number;
    succeeded: Array<{ fileId: string; result?: unknown }>;
    failed: Array<{ fileId: string; error: string }>;
    warning?: string;
  }> {
    return this.bulkService.bulk(actor, body, context);
  }

  softDelete(
    actor: { id: string },
    workspaceId: string,
    fileId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    return this.lifecycle.softDelete(actor, workspaceId, fileId, context);
  }

  updateLegalHold(
    actor: { id: string },
    workspaceId: string,
    fileId: string,
    body: UpdateLegalHoldDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<FileEntity> {
    return this.retention.updateLegalHold(actor, workspaceId, fileId, body, context);
  }

  restore(
    actor: { id: string },
    workspaceId: string,
    fileId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<FileEntity> {
    return this.lifecycle.restore(actor, workspaceId, fileId, context);
  }

  updateMetadata(
    actor: { id: string },
    workspaceId: string,
    fileId: string,
    body: UpdateMetadataDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<FileMetadataEntity> {
    return this.lifecycle.updateMetadata(actor, workspaceId, fileId, body, context);
  }

  lock(
    actor: { id: string },
    workspaceId: string,
    fileId: string,
    lock: boolean,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<FileEntity> {
    return this.lifecycle.lock(actor, workspaceId, fileId, lock, context);
  }

  async releaseExpiredLocks(): Promise<void> {
    return this.lifecycle.releaseExpiredLocks();
  }

  async releaseExpiredUploadReservations(): Promise<void> {
    return this.reservation.releaseExpiredUploadReservations();
  }

  async enforceVersionRetention(): Promise<void> {
    return this.retention.enforceVersionRetention();
  }

  listVersions(workspaceId: string, fileId: string): Promise<VersionHistoryItem[]> {
    return this.version.listVersions(workspaceId, fileId);
  }

  rollbackVersion(
    actor: { id: string },
    workspaceId: string,
    fileId: string,
    versionId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<FileVersionEntity> {
    return this.version.rollbackVersion(actor, workspaceId, fileId, versionId, context);
  }

  previewTrashPurge(workspaceId: string, early = false) {
    return this.retention.previewTrashPurge(workspaceId, early);
  }

  emptyTrash(
    actor: { id: string | null },
    workspaceId: string,
    early = false,
  ) {
    return this.retention.emptyTrash(actor, workspaceId, early);
  }

  async enforceTrashRetention(): Promise<void> {
    return this.retention.enforceTrashRetention();
  }

  listTrash(
    workspaceId: string,
    options?: { take?: number; skip?: number; actorId?: string },
  ): Promise<{ items: FileListItem[]; total: number }> {
    return this.query.listTrash(workspaceId, options);
  }
}
