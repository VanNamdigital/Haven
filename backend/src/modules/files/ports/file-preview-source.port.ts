import { FileEntity, FileMetadataEntity, FileVersionEntity } from '@entities/index';
import { CompleteUploadDto, CreateUploadUrlDto } from '../dto-files';
import { ProtectedFileRouteGrant } from '../protected-file-route';
import { WopiAccessToken, ProtectedFileRoute, CompleteUploadResult } from '../file-service.types';

export const FILE_PREVIEW_SOURCE_PORT = Symbol('drive-core.file-preview-source-port');

/** Core-owned preview access; Platform never receives a repository or the Files facade. */
export interface FilePreviewSourcePort {
  isFileAvailableAfterScan(file: Pick<FileEntity, 'antivirusScanStatus'>): boolean;
  resolveFileWithVersion(fileId: string, workspaceId: string): Promise<FileEntity>;
  isPendingTempVersion(version: FileVersionEntity): boolean;
  buildProtectedFileRouteGrant(
    fileId: string,
    workspaceId: string,
    versionId: string,
    userId: string,
    route: ProtectedFileRoute,
    mode?: 'view' | 'edit',
  ): ProtectedFileRouteGrant & { url: string };
  assertFileCleanForAction(
    actor: { id: string } | null,
    file: FileEntity,
    action: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void>;
  assertVersionPromoted(version: FileVersionEntity, action: string): void;
  findVersion(fileId: string, versionId: string): Promise<FileVersionEntity | null>;
  findMetadata(fileId: string): Promise<FileMetadataEntity | null>;
  verifyWopiAccessToken(fileId: string, accessToken: string): WopiAccessToken;
  createWopiAccessToken(
    payload: Omit<WopiAccessToken, 'exp'>,
    expiresInSeconds: number,
  ): string;
  createUploadUrl(
    actor: { id: string },
    body: CreateUploadUrlDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<{ uploadUrl: string; uploadHeaders: Record<string, string>; objectKey: string; expiresInSeconds: number }>;
  completeUpload(
    actor: { id: string },
    body: CompleteUploadDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<CompleteUploadResult>;
}
