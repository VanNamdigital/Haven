import { AntivirusScanStatus, FileEntity } from '@entities/index';
import { PreviewKind } from './file-capabilities';
import { ProtectedFileRouteGrant } from './protected-file-route';

export type FileTypeModule = {
  fileTypeFromBuffer: (input: Uint8Array | ArrayBuffer) => Promise<{ mime: string } | undefined>;
};

export type WopiAccessToken = {
  fileId: string;
  workspaceId: string;
  versionId: string;
  userId: string;
  mode?: 'view' | 'edit';
  exp: number;
};

export type UploadAccessToken = {
  objectKey: string;
  workspaceId: string;
  userId: string;
  contentType: string;
  exp: number;
};

export type ChunkUploadAccessToken = {
  objectKey: string;
  uploadId: string;
  workspaceId: string;
  userId: string;
  contentType: string;
  exp: number;
};

export type ModelConversionMetadata = {
  format: string;
  versionId: string;
  outputStorageKey: string;
  outputContentType: string;
  outputSize: number;
};

export type ProtectedFileRoute = 'content' | 'model-content' | 'thumbnail' | 'download' | 'office-viewer';

export type RouteGrantResponse = {
  _routeGrants?: ProtectedFileRouteGrant[];
};

export type PreviewRuntimeStatus =
  | 'not_required'
  | 'pending'
  | 'processing'
  | 'ready'
  | 'unsupported'
  | 'failed'
  | 'blocked_by_scan'
  | 'blocked_by_permission';

export type PreviewStatusResponse = {
  fileId: string;
  fileName: string;
  workspaceId: string;
  versionId: string | null;
  kind: PreviewKind;
  previewStatus: PreviewRuntimeStatus;
  previewSupported: boolean;
  conversionSupported: boolean;
  conversionStatus: string;
  antivirusScanStatus: AntivirusScanStatus;
  reason: string | null;
  canRetry: boolean;
  canOpen: boolean;
  canDownload: boolean;
  openUrl?: string;
  downloadUrl?: string;
  expiresInSeconds?: number;
  _routeGrants?: ProtectedFileRouteGrant[];
};

export type CompleteUploadResult = {
  fileId: string;
  versionId: string;
  createdVersion: boolean;
  antivirusScanStatus: AntivirusScanStatus;
  processingQueued: boolean;
  /** Phase 1 non-blocking required-metadata warnings (severity WARNING). */
  metadataWarnings?: Array<{ fieldKey: string; code: string; message: string }>;
};

export type FileListItem = FileEntity & {
  currentVersionNumber: number | null;
  versionNumber: number | null;
};
