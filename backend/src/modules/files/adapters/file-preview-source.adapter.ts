import { Injectable } from '@nestjs/common';
import { FileEntity, FileMetadataEntity, FileVersionEntity } from '@entities/index';
import { CompleteUploadDto, CreateUploadUrlDto } from '../dto-files';
import { ProtectedFileRouteGrant } from '../protected-file-route';
import { WopiAccessToken, ProtectedFileRoute, CompleteUploadResult } from '../file-service.types';
import { FilePreviewSourcePort } from '../ports/file-preview-source.port';
import { FileSecurityService } from '../services/file-security.service';
import { FileQueryService } from '../services/file-query.service';
import { FileUploadService } from '../services/file-upload.service';

@Injectable()
export class FilePreviewSourceAdapter implements FilePreviewSourcePort {
  constructor(private readonly security: FileSecurityService, private readonly query: FileQueryService, private readonly upload: FileUploadService) {}

  isFileAvailableAfterScan(file: Pick<FileEntity, 'antivirusScanStatus'>): boolean {
    return this.security.isFileAvailableAfterScan(file);
  }

  resolveFileWithVersion(fileId: string, workspaceId: string): Promise<FileEntity> {
    return this.query.resolveFileWithVersion(fileId, workspaceId);
  }

  isPendingTempVersion(version: FileVersionEntity): boolean {
    return this.security.isPendingTempVersion(version);
  }

  buildProtectedFileRouteGrant(
    fileId: string,
    workspaceId: string,
    versionId: string,
    userId: string,
    route: ProtectedFileRoute,
    mode: 'view' | 'edit' = 'view',
  ): ProtectedFileRouteGrant & { url: string } {
    return this.security.buildProtectedFileRouteGrant(fileId, workspaceId, versionId, userId, route, mode);
  }

  assertFileCleanForAction(
    actor: { id: string } | null,
    file: FileEntity,
    action: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    return this.security.assertFileCleanForAction(actor, file, action, context);
  }

  assertVersionPromoted(version: FileVersionEntity, action: string): void {
    return this.security.assertVersionPromoted(version, action);
  }

  findVersion(fileId: string, versionId: string): Promise<FileVersionEntity | null> {
    return this.query.findVersion(fileId, versionId);
  }

  findMetadata(fileId: string): Promise<FileMetadataEntity | null> {
    return this.query.findMetadata(fileId);
  }

  verifyWopiAccessToken(fileId: string, accessToken: string): WopiAccessToken {
    return this.security.verifyWopiAccessToken(fileId, accessToken);
  }

  createWopiAccessToken(
    payload: Omit<WopiAccessToken, 'exp'>,
    expiresInSeconds: number,
  ): string {
    return this.security.createWopiAccessToken(payload, expiresInSeconds);
  }

  createUploadUrl(
    actor: { id: string },
    body: CreateUploadUrlDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<{ uploadUrl: string; uploadHeaders: Record<string, string>; objectKey: string; expiresInSeconds: number }> {
    return this.upload.createUploadUrl(actor, body, context);
  }

  completeUpload(
    actor: { id: string },
    body: CompleteUploadDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<CompleteUploadResult> {
    return this.upload.completeUpload(actor, body, context);
  }
}
