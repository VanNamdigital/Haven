import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AntivirusScanStatus, FileEntity, FileVersionEntity, ShareResourceType, JobStatus } from '@entities/index';
import { DownloadQueryDto } from '@modules/files/dto-files';
import { JobsService } from '@modules/jobs/jobs.service';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { Permission } from '@common/decorators/permissions.decorator';
import { PreviewKind, resolveFileCapabilities } from '@modules/files/file-capabilities';
import { ProtectedFileRouteGrant } from '@modules/files/protected-file-route';
import { Inject } from '@nestjs/common';
import { AUDIT_SINK, AuditSink } from '@platform/ports';
import { PreviewStatusResponse } from '@modules/files/file-service.types';
import { FILE_PREVIEW_SOURCE_PORT, FilePreviewSourcePort } from '@modules/files/ports/file-preview-source.port';
import { FilePreviewContentService } from './file-preview-content.service';
import { PdfDeliveryService } from '@platform/delivery/pdf-delivery.service';

@Injectable()
export class FilePreviewService {
  constructor(
    @Inject(FILE_PREVIEW_SOURCE_PORT) private readonly files: FilePreviewSourcePort,
    private readonly workspaceAccessService: WorkspaceAccessService,
    private readonly configService: ConfigService,
    private readonly model: FilePreviewContentService,
    private readonly jobsService: JobsService,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    private readonly delivery: PdfDeliveryService,
  ) {}

  async getPreviewVersionOrNull(
      file: FileEntity,
      versionId?: string | null,
    ): Promise<FileVersionEntity | null> {
      const resolvedVersionId = versionId ?? file.currentVersionId;
      if (!resolvedVersionId) {
        return null;
      }
  
      return this.files.findVersion(file.id, resolvedVersionId);
    }
  
  getScanBlockedReason(file: FileEntity): string | null {
      if (this.files.isFileAvailableAfterScan(file)) {
        return null;
      }
  
      return (
        file.antivirusScanResult ?? `File is ${file.antivirusScanStatus} and cannot be previewed.`
      );
    }
  
  async getPreviewStatus(
      actor: { id: string },
      fileId: string,
      query: DownloadQueryDto,
    ): Promise<PreviewStatusResponse> {
      const file = await this.files.resolveFileWithVersion(fileId, query.workspaceId);
      const capabilities = resolveFileCapabilities({ fileName: file.name, mimeType: file.mimeType });
      const canView = await this.workspaceAccessService.hasEffectivePermissions(
        actor.id,
        query.workspaceId,
        [Permission.VIEW],
        { type: ShareResourceType.FILE, id: file.id },
      );
      const canDownload = await this.workspaceAccessService.hasEffectivePermissions(
        actor.id,
        query.workspaceId,
        [Permission.DOWNLOAD],
        { type: ShareResourceType.FILE, id: file.id },
      );
      const version = await this.getPreviewVersionOrNull(file, query.versionId);
      const base: Omit<PreviewStatusResponse, 'previewStatus' | 'reason' | 'canRetry' | 'canOpen'> = {
        fileId: file.id,
        fileName: file.name,
        workspaceId: query.workspaceId,
        versionId: version?.id ?? query.versionId ?? file.currentVersionId ?? null,
        kind: capabilities.previewKind,
        previewSupported: capabilities.previewSupported,
        conversionSupported: capabilities.conversionSupported,
        conversionStatus: capabilities.conversionStatus,
        antivirusScanStatus: file.antivirusScanStatus,
        canDownload,
      };
  
      if (!canView) {
        return {
          ...base,
          previewStatus: 'blocked_by_permission',
          reason: 'You do not have permission to preview this file.',
          canRetry: false,
          canOpen: false,
        };
      }
  
      if (file.isDeleted) {
        return {
          ...base,
          previewStatus: 'failed',
          reason: 'Deleted files cannot be previewed.',
          canRetry: false,
          canOpen: false,
        };
      }
  
      const scanBlockedReason = this.getScanBlockedReason(file);
      if (scanBlockedReason) {
        return {
          ...base,
          previewStatus: 'blocked_by_scan',
          reason: scanBlockedReason,
          canRetry: false,
          canOpen: false,
        };
      }
  
      if (!version) {
        return {
          ...base,
          previewStatus: 'failed',
          reason: 'No previewable version found for this file.',
          canRetry: false,
          canOpen: false,
        };
      }
  
      if (this.files.isPendingTempVersion(version)) {
        return {
          ...base,
          versionId: version.id,
          previewStatus: 'blocked_by_scan',
          reason: 'Version cannot be previewed until antivirus scanning has completed successfully.',
          canRetry: false,
          canOpen: false,
        };
      }
  
      try {
        await this.delivery.resolve(file, version, actor.id);
      } catch (error) {
        if (!(error instanceof HttpException)) throw error;
        const response = error.getResponse() as { errorCode?: string; message?: string };
        if (!response.errorCode?.startsWith('WATERMARK_')) throw error;
        return {
          ...base,
          canDownload: false,
          previewStatus: response.errorCode === 'WATERMARK_PENDING' ? 'processing' : 'failed',
          reason: response.message ?? 'PDF watermark is unavailable.',
          canRetry: response.errorCode === 'WATERMARK_PENDING',
          canOpen: false,
        };
      }
      const expiresInSeconds = this.configService.getOrThrow<number>('app.presignedUrlExpirySeconds');
      const contentGrant = this.files.buildProtectedFileRouteGrant(
        file.id,
        query.workspaceId,
        version.id,
        actor.id,
        'content',
      );
      const previewGrant = this.files.buildProtectedFileRouteGrant(
        file.id,
        query.workspaceId,
        version.id,
        actor.id,
        capabilities.previewKind === 'office'
          ? 'office-viewer'
          : capabilities.previewKind === 'model'
            ? 'model-content'
            : 'content',
      );
      const contentOpenUrl = contentGrant.url;
      const openUrl = capabilities.previewKind === 'office' ? previewGrant.url : contentOpenUrl;
      const downloadGrant = this.files.buildProtectedFileRouteGrant(
        file.id,
        query.workspaceId,
        version.id,
        actor.id,
        'download',
      );
      const downloadUrl = downloadGrant.url;
      const routeGrants = [contentGrant, previewGrant, downloadGrant];
  
      if (!capabilities.previewSupported) {
        return {
          ...base,
          versionId: version.id,
          previewStatus: 'unsupported',
          reason: capabilities.previewUnsupportedReason ?? 'File nÃ y chÆ°a há»— trá»£ xem trÆ°á»›c.',
          canRetry: false,
          canOpen: true,
          openUrl,
          downloadUrl,
          expiresInSeconds,
          _routeGrants: routeGrants,
        };
      }
  
      if (capabilities.previewKind === 'model' && file.extension !== 'xkt') {
        const conversion = await this.model.getReadyModelConversion(file.id, version.id).catch(() => null);
        if (!conversion) {
          const conversionJob = await this.model.getLatestModelConversionJob(query.workspaceId, file.id);
          if (conversionJob?.status === JobStatus.FAILED) {
            return {
              ...base,
              versionId: version.id,
              previewStatus: 'failed',
              reason: conversionJob.error ?? 'Model conversion failed.',
              canRetry: true,
              canOpen: true,
              openUrl,
              downloadUrl,
              expiresInSeconds,
              _routeGrants: routeGrants,
            };
          }
  
          return {
            ...base,
            versionId: version.id,
            previewStatus: 'processing',
            reason:
              conversionJob?.status === JobStatus.RUNNING
                ? 'Model conversion is running.'
                : 'Model conversion is queued.',
            canRetry: true,
            canOpen: true,
            openUrl,
            downloadUrl,
            expiresInSeconds,
            _routeGrants: routeGrants,
          };
        }
      }
  
      return {
        ...base,
        versionId: version.id,
        previewStatus: 'ready',
        reason: null,
        canRetry: true,
        canOpen: true,
        openUrl,
        downloadUrl,
        expiresInSeconds,
        _routeGrants: routeGrants,
      };
    }
  
  async retryPreview(
      actor: { id: string },
      fileId: string,
      body: DownloadQueryDto,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<PreviewStatusResponse> {
      const file = await this.files.resolveFileWithVersion(fileId, body.workspaceId);
      if (file.isDeleted) {
        throw new NotFoundException({
          message: 'Deleted files cannot be reprocessed for preview.',
          errorCode: 'FILE_IN_TRASH',
          suggestedAction: 'Restore the file before retrying preview.',
        });
      }
      await this.files.assertFileCleanForAction(actor, file, 'preview retried', context);
  
      const version = await this.getPreviewVersionOrNull(file, body.versionId);
      if (!version) {
        throw new NotFoundException({
          message: 'No previewable version found for this file.',
          errorCode: 'FILE_VERSION_NOT_FOUND',
          suggestedAction: 'Upload a file version before retrying preview.',
        });
      }
      this.files.assertVersionPromoted(version, 'preview retried');
  
      const capabilities = resolveFileCapabilities({
        fileName: file.name,
        mimeType: version.mimeType || file.mimeType,
      });
      if (!capabilities.previewSupported) {
        return this.getPreviewStatus(actor, fileId, {
          workspaceId: body.workspaceId,
          versionId: version.id,
        });
      }
  
      await this.jobsService.enqueueFileProcessingJobs({
        workspaceId: body.workspaceId,
        fileId: file.id,
        versionId: version.id,
        storageKey: version.storageKey,
        fileName: file.name,
        mimeType: version.mimeType || file.mimeType,
      });
  
      await this.auditService.log({
        workspaceId: body.workspaceId,
        userId: actor.id,
        action: 'file.preview.retry',
        resourceType: 'file',
        resourceId: file.id,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: {
          versionId: version.id,
          previewKind: capabilities.previewKind,
          conversionSupported: capabilities.conversionSupported,
        },
      });
  
      return this.getPreviewStatus(actor, fileId, {
        workspaceId: body.workspaceId,
        versionId: version.id,
      });
    }
  
  async getPreviewOpenTabUrl(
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
      const preview = await this.getPreviewInfo(actor, fileId, query, context);
      return {
        fileId: preview.fileId,
        fileName: preview.fileName,
        versionId: preview.versionId,
        openUrl: preview.openUrl,
        downloadUrl: preview.downloadUrl,
        expiresInSeconds: preview.expiresInSeconds,
        previewStatus: preview.previewStatus,
        _routeGrants: preview._routeGrants,
        ...(preview.previewUnsupportedReason
          ? { previewUnsupportedReason: preview.previewUnsupportedReason }
          : {}),
      };
    }
  
  async getPreviewInfo(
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
      const file = await this.files.resolveFileWithVersion(fileId, query.workspaceId);
      if (file.isDeleted) {
        throw new NotFoundException({
          message: 'Deleted files cannot be previewed.',
          errorCode: 'FILE_IN_TRASH',
          suggestedAction: 'Restore the file before previewing it.',
        });
      }
      await this.files.assertFileCleanForAction(actor, file, 'previewed', context);
  
      const versionId = query.versionId ?? file.currentVersionId;
      if (!versionId) {
        throw new NotFoundException({
          message: 'No previewable version found for this file.',
          errorCode: 'FILE_VERSION_NOT_FOUND',
          suggestedAction: 'Upload a file version before previewing.',
        });
      }
  
      const version = await this.files.findVersion(file.id, versionId);
  
      if (!version) {
        throw new NotFoundException({
          message: 'Requested file version does not exist.',
          errorCode: 'FILE_VERSION_NOT_FOUND',
          suggestedAction: 'Use an existing version ID and retry.',
        });
      }
      this.files.assertVersionPromoted(version, 'previewed');
  
      const expiresInSeconds = this.configService.getOrThrow<number>('app.presignedUrlExpirySeconds');
      const capabilities = resolveFileCapabilities({
        fileName: file.name,
        mimeType: version.mimeType || file.mimeType,
      });
      const previewKind = capabilities.previewKind;
      const canEdit = await this.workspaceAccessService.hasEffectivePermissions(
        actor.id,
        query.workspaceId,
        [Permission.EDIT],
        { type: ShareResourceType.FILE, id: file.id },
      );
      const canDownload = await this.workspaceAccessService.hasEffectivePermissions(
        actor.id,
        query.workspaceId,
        [Permission.DOWNLOAD],
        { type: ShareResourceType.FILE, id: file.id },
      );
      let modelConversionStatus: Record<string, unknown> | null = null;
      if (previewKind === 'model' && file.extension !== 'xkt') {
        const conversion = await this.model.getReadyModelConversion(file.id, version.id);
        if (conversion) {
          modelConversionStatus = { ...conversion, status: 'ready' };
        } else {
          const conversionJob = await this.model.getLatestModelConversionJob(query.workspaceId, file.id);
          modelConversionStatus =
            conversionJob?.status === JobStatus.FAILED
              ? {
                  status: 'failed',
                  format: 'xkt',
                  sourceFormat: file.extension || 'model',
                  versionId: version.id,
                  error: conversionJob.error ?? 'Model conversion failed.',
                }
              : {
                  status: 'queued',
                  format: 'xkt',
                  sourceFormat: file.extension || 'model',
                  versionId: version.id,
                  message:
                    conversionJob?.status === JobStatus.RUNNING
                      ? 'Model conversion is running.'
                      : 'Model conversion is queued.',
                };
        }
      } else if (previewKind === 'model') {
        modelConversionStatus = {
          status: 'ready',
          format: 'xkt',
          sourceFormat: 'xkt',
          versionId: version.id,
        };
      } else if (
        !capabilities.conversionSupported &&
        capabilities.conversionStatus === 'unsupported'
      ) {
        modelConversionStatus = capabilities.conversionEngine
          ? {
              status: 'unsupported',
              sourceFormat: file.extension || 'unknown',
              engine: capabilities.conversionEngine,
              message: capabilities.conversionUnsupportedReason,
            }
          : null;
      }
      const previewGrant = this.files.buildProtectedFileRouteGrant(
        file.id,
        query.workspaceId,
        version.id,
        actor.id,
        previewKind === 'office'
          ? 'office-viewer'
          : previewKind === 'model'
            ? 'model-content'
            : 'content',
      );
      const contentGrant = this.files.buildProtectedFileRouteGrant(
        file.id,
        query.workspaceId,
        version.id,
        actor.id,
        'content',
      );
      const downloadGrant = this.files.buildProtectedFileRouteGrant(
        file.id,
        query.workspaceId,
        version.id,
        actor.id,
        'download',
      );
      const thumbnailGrant = this.files.buildProtectedFileRouteGrant(
        file.id,
        query.workspaceId,
        version.id,
        actor.id,
        'thumbnail',
      );
      const previewUrl = previewGrant.url;
      const contentOpenUrl = contentGrant.url;
      const openUrl = previewKind === 'office' ? previewUrl : contentOpenUrl;
      const downloadUrl = downloadGrant.url;
      const thumbnailUrl = thumbnailGrant.url;
      const routeGrants: ProtectedFileRouteGrant[] = [previewGrant, contentGrant, downloadGrant, thumbnailGrant];
      const metadata = await this.files.findMetadata(file.id);
      const documentMetadata = metadata?.documentMetadata;
      const processing = {
        ...((documentMetadata?.processing ?? {}) as Record<string, unknown>),
        ...(documentMetadata?.modelConversion
          ? { modelConversion: { status: 'ready', ...documentMetadata.modelConversion } }
          : {}),
        ...(modelConversionStatus ? { modelConversion: modelConversionStatus } : {}),
        capability: {
          previewSupported: capabilities.previewSupported,
          previewKind: capabilities.previewKind,
          conversionSupported: capabilities.conversionSupported,
          conversionStatus: capabilities.conversionStatus,
          conversionEngine: capabilities.conversionEngine ?? null,
        },
        ...(previewKind === 'office'
          ? {
              office: {
                viewerMode: 'read',
                canEdit,
                openEditorUrl: canEdit
                  ? (() => {
                      const editorGrant = this.files.buildProtectedFileRouteGrant(
                        file.id,
                        query.workspaceId,
                        version.id,
                        actor.id,
                        'office-viewer',
                        'edit',
                      );
                      routeGrants.push(editorGrant);
                      return editorGrant.url;
                    })()
                  : null,
              },
            }
          : {}),
      };
  
      await this.auditService.log({
        workspaceId: query.workspaceId,
        userId: actor.id,
        action: 'file.preview',
        resourceType: 'file',
        resourceId: file.id,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: {
          versionId: version.id,
          kind: previewKind,
        },
      });
  
      return {
        fileId: file.id,
        fileName: file.name,
        mimeType: version.mimeType,
        extension: file.extension,
        sizeBytes: version.sizeBytes,
        uploadedAt: version.createdAt.toISOString(),
        uploadedBy: version.createdBy,
        antivirusScanStatus: file.antivirusScanStatus,
        antivirusScanResult: file.antivirusScanResult,
        antivirusScanEngine: file.antivirusScanEngine,
        antivirusScannedAt: file.antivirusScannedAt ? file.antivirusScannedAt.toISOString() : null,
        kind: previewKind,
        previewStatus: capabilities.previewSupported ? 'supported' : 'unsupported',
        ...(capabilities.previewUnsupportedReason
          ? { previewUnsupportedReason: capabilities.previewUnsupportedReason }
          : {}),
        previewUrl,
        openUrl,
        downloadUrl,
        thumbnailUrl,
        expiresInSeconds,
        versionId: version.id,
        workspaceId: query.workspaceId,
        permissions: {
          canEdit,
          canDownload,
        },
        capabilities: {
          uploadAllowed: capabilities.uploadAllowed,
          previewSupported: capabilities.previewSupported,
          previewKind: capabilities.previewKind,
          conversionSupported: capabilities.conversionSupported,
          conversionStatus: capabilities.conversionStatus,
          conversionEngine: capabilities.conversionEngine ?? null,
          previewUnsupportedReason: capabilities.previewUnsupportedReason ?? null,
          conversionUnsupportedReason: capabilities.conversionUnsupportedReason ?? null,
        },
        ...(Object.keys(processing).length > 0 ? { processing } : {}),
        _routeGrants: routeGrants,
      };
    }
}
