import { ForbiddenException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AntivirusScanStatus, FileEntity, FileMetadataEntity, FileVersionEntity } from '@entities/index';
import { AUDIT_SINK, type AuditSink, OBJECT_STORAGE_PORT, type ObjectStoragePort } from '@platform/ports';
import { isAvailableAntivirusScanStatus } from './upload-antivirus-policy';
import { ComparisonService } from './comparison/comparison.service';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { Permission } from '@common/decorators/permissions.decorator';
import { ShareResourceType } from '@entities/enums';
import {
  compareArchiveManifests,
  compareTextLines,
  extractVersionTextSnapshot,
  parseArchiveManifest,
  resolveVersionComparisonPlan,
  VersionComparisonPlan,
} from './file-version-comparison';

type VersionAvailability = 'available' | 'pending_scan' | 'blocked_by_scan' | 'pending_deletion';

export type VersionHistoryItem = {
  id: string;
  fileId: string;
  versionNumber: number;
  sizeBytes: string;
  mimeType: string;
  checksum: string | null;
  comment: string | null;
  status: string;
  isCurrent: boolean;
  createdBy: string;
  createdAt: string;
  availability: VersionAvailability;
  availabilityReason: string | null;
  comparisonEligible: boolean;
  storageState: 'staging' | 'final';
};

type VersionComparisonSide = {
  fileId: string;
  fileName: string;
  versionId: string;
  versionNumber: number;
  sizeBytes: string;
  mimeType: string;
  checksum: string | null;
  isCurrent: boolean;
  createdAt: string;
  extractedTextLength?: number;
};

@Injectable()
export class FileVersionQueryService {
  constructor(
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly versionRepository: Repository<FileVersionEntity>,
    @InjectRepository(FileMetadataEntity)
    private readonly metadataRepository: Repository<FileMetadataEntity>,
    @Inject(OBJECT_STORAGE_PORT) private readonly storageService: ObjectStoragePort,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    @Optional() private readonly comparisons?: ComparisonService,
    @Optional() private readonly access?: WorkspaceAccessService,
  ) {}

  async listVersions(workspaceId: string, fileId: string): Promise<VersionHistoryItem[]> {
    const file = await this.resolveFileWithVersion(fileId, workspaceId);
    const versions = await this.versionRepository.find({
      where: { fileId },
      order: { versionNumber: 'DESC' },
    });
    return versions.map((version) => this.toVersionHistoryItem(file, version));
  }

  async compareVersions(
    actor: { id: string },
    workspaceId: string,
    fileId: string,
    leftVersionId: string,
    rightVersionId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<Record<string, unknown>> {
    const file = await this.resolveFileWithVersion(fileId, workspaceId);
    await this.assertFileCleanForAction(actor, file, 'compared', context);
    if (this.access && !await this.access.hasEffectivePermissions(actor.id, workspaceId, [Permission.VIEW], { type: ShareResourceType.FILE, id: file.id })) throw new ForbiddenException('File comparison permission is required.');
    const versions = await this.versionRepository.find({
      where: [
        { id: leftVersionId, fileId },
        { id: rightVersionId, fileId },
      ],
    });
    const left = versions.find((version) => version.id === leftVersionId);
    const right = versions.find((version) => version.id === rightVersionId);
    if (!left || !right) {
      throw new NotFoundException({
        message: 'One or both versions were not found.',
        errorCode: 'VERSION_NOT_FOUND',
        suggestedAction: 'Choose existing versions and retry.',
      });
    }
    this.assertVersionPromoted(left, 'compared');
    this.assertVersionPromoted(right, 'compared');

    const plan = resolveVersionComparisonPlan({
      leftFileName: file.name,
      leftMimeType: left.mimeType,
      rightFileName: file.name,
      rightMimeType: right.mimeType,
    });
    const typeSpecificDiff = await this.buildVersionTypeSpecificDiff(plan, left, right, actor.id, workspaceId);
    const result = {
      scope: 'version',
      workspaceId,
      fileId,
      fileName: file.name,
      comparison: {
        mode: plan.mode,
        label: plan.label,
        compatible: plan.compatible,
        leftKind: plan.leftKind,
        rightKind: plan.rightKind,
        reason: plan.reason,
        contentLimitBytes: plan.contentLimitBytes,
      },
      left: this.toVersionComparisonSide(file, left),
      right: this.toVersionComparisonSide(file, right),
      diff: {
        ...this.buildVersionMetadataDiff(left, right),
        ...typeSpecificDiff,
      },
    };

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'file.version.compare',
      resourceType: 'file',
      resourceId: fileId,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: { leftVersionId, rightVersionId, comparisonMode: plan.mode },
    });

    return result;
  }

  async compareFiles(
    actor: { id: string },
    workspaceId: string,
    leftFileId: string,
    rightFileId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<Record<string, unknown>> {
    const left = await this.resolveFileWithVersion(leftFileId, workspaceId);
    const right = await this.resolveFileWithVersion(rightFileId, workspaceId);
    if (this.access) {
      const permissions = await Promise.all([left, right].map(file => this.access!.hasEffectivePermissions(actor.id, workspaceId, [Permission.VIEW], { type: ShareResourceType.FILE, id: file.id })));
      if (permissions.some(allowed => !allowed)) throw new ForbiddenException('Both files require view permission for comparison.');
    }
    await this.assertFileCleanForAction(actor, left, 'compared', context);
    await this.assertFileCleanForAction(actor, right, 'compared', context);
    if (!left.currentVersionId || !right.currentVersionId) {
      throw new NotFoundException({
        message: 'Both files must have current versions before comparison.',
        errorCode: 'FILE_VERSION_NOT_FOUND',
        suggestedAction: 'Upload and scan both files before comparing them.',
      });
    }
    const [leftVersion, rightVersion] = await Promise.all([
      this.versionRepository.findOne({ where: { id: left.currentVersionId, fileId: left.id } }),
      this.versionRepository.findOne({ where: { id: right.currentVersionId, fileId: right.id } }),
    ]);
    if (!leftVersion || !rightVersion) {
      throw new NotFoundException({
        message: 'Current version metadata was not found for one or both files.',
        errorCode: 'FILE_VERSION_NOT_FOUND',
        suggestedAction: 'Refresh the file list and retry.',
      });
    }
    this.assertVersionPromoted(leftVersion, 'compared');
    this.assertVersionPromoted(rightVersion, 'compared');

    const [leftMetadata, rightMetadata] = await Promise.all([
      this.metadataRepository.findOne({ where: { fileId: left.id } }),
      this.metadataRepository.findOne({ where: { fileId: right.id } }),
    ]);
    const plan = resolveVersionComparisonPlan({
      leftFileName: left.name,
      leftMimeType: leftVersion.mimeType,
      rightFileName: right.name,
      rightMimeType: rightVersion.mimeType,
    });
    const leftExtractedText = leftMetadata?.extractedText ?? '';
    const rightExtractedText = rightMetadata?.extractedText ?? '';
    const typeSpecificDiff =
      plan.mode === 'document_text' && leftExtractedText && rightExtractedText
        ? {
            text: compareTextLines(leftExtractedText, rightExtractedText),
            documentText: {
              leftExtractedTextLength: leftExtractedText.length,
              rightExtractedTextLength: rightExtractedText.length,
              source: 'file_metadata',
              missing: [],
            },
          }
        : await this.buildVersionTypeSpecificDiff(plan, leftVersion, rightVersion, actor.id, workspaceId);
    const result = {
      scope: 'file',
      workspaceId,
      comparison: {
        mode: plan.mode,
        label: plan.label,
        compatible: plan.compatible,
        leftKind: plan.leftKind,
        rightKind: plan.rightKind,
        reason: plan.reason,
        contentLimitBytes: plan.contentLimitBytes,
      },
      left: {
        fileId: left.id,
        name: left.name,
        versionId: leftVersion.id,
        versionNumber: leftVersion.versionNumber,
        sizeBytes: leftVersion.sizeBytes,
        mimeType: leftVersion.mimeType,
        extension: left.extension,
        checksum: leftVersion.checksum,
        extractedTextLength: leftExtractedText.length,
      },
      right: {
        fileId: right.id,
        name: right.name,
        versionId: rightVersion.id,
        versionNumber: rightVersion.versionNumber,
        sizeBytes: rightVersion.sizeBytes,
        mimeType: rightVersion.mimeType,
        extension: right.extension,
        checksum: rightVersion.checksum,
        extractedTextLength: rightExtractedText.length,
      },
      diff: {
        nameChanged: left.name !== right.name,
        ...this.buildVersionMetadataDiff(leftVersion, rightVersion),
        extensionChanged: left.extension !== right.extension,
        extractedTextLengthDelta: rightExtractedText.length - leftExtractedText.length,
        ...typeSpecificDiff,
      },
    };

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'file.compare',
      resourceType: 'file',
      resourceId: `${leftFileId},${rightFileId}`.slice(0, 128),
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: { comparisonMode: plan.mode },
    });

    return result;
  }

  private async resolveFileWithVersion(fileId: string, workspaceId: string): Promise<FileEntity> {
    const file = await this.fileRepository.findOne({ where: { id: fileId, workspaceId } });
    if (!file) {
      throw new NotFoundException({
        message: 'File not found.',
        errorCode: 'FILE_NOT_FOUND',
        suggestedAction: 'Refresh and retry with an existing file.',
      });
    }
    return file;
  }

  private isPendingTempVersion(version: FileVersionEntity): boolean {
    return version.storageKey.startsWith('staging/');
  }

  private assertVersionPromoted(version: FileVersionEntity, action: string): void {
    if (version.quotaReleasedAt) {
      throw new ForbiddenException({ message: 'Version was rejected by antivirus scanning.', errorCode: 'VERSION_QUARANTINED' });
    }
    if (version.retentionRequestedAt) {
      throw new ForbiddenException({ message: 'Version is queued for retention deletion.', errorCode: 'VERSION_PURGE_PENDING' });
    }
    if (!this.isPendingTempVersion(version)) {
      return;
    }

    throw new ForbiddenException({
      message: `Version cannot be ${action} until antivirus scanning has completed successfully.`,
      errorCode: 'VERSION_PENDING_SCAN',
      suggestedAction: 'Wait for a clean antivirus scan before using this version.',
    });
  }

  private isFileAvailableAfterScan(file: Pick<FileEntity, 'antivirusScanStatus'>): boolean {
    return isAvailableAntivirusScanStatus(file.antivirusScanStatus);
  }

  private getUnsafeFileErrorCode(file: FileEntity): string {
    if (file.antivirusScanStatus === AntivirusScanStatus.PENDING) return 'FILE_PENDING_SCAN';
    if (file.antivirusScanStatus === AntivirusScanStatus.SCANNING) return 'FILE_SCAN_RUNNING';
    if (file.antivirusScanStatus === AntivirusScanStatus.TIMEOUT) return 'FILE_SCAN_TIMEOUT';
    if (file.antivirusScanStatus === AntivirusScanStatus.ERROR) return 'FILE_SCAN_FAILED';
    if (file.antivirusScanStatus === AntivirusScanStatus.INFECTED) return 'FILE_REJECTED_INFECTED';
    return 'FILE_UNAVAILABLE';
  }

  private async assertFileCleanForAction(
    actor: { id: string } | null,
    file: FileEntity,
    action: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    if (this.isFileAvailableAfterScan(file)) {
      return;
    }

    await this.auditService.log({
      workspaceId: file.workspaceId,
      userId: actor?.id ?? null,
      action: `security.antivirus.block.${action}`,
      resourceType: 'file',
      resourceId: file.id,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        antivirusScanStatus: file.antivirusScanStatus,
        antivirusScanResult: file.antivirusScanResult,
      },
    });

    throw new ForbiddenException({
      message: `File cannot be ${action} until antivirus scanning has completed successfully.`,
      errorCode: this.getUnsafeFileErrorCode(file),
      suggestedAction: 'Wait for a clean antivirus scan or upload a clean replacement file.',
    });
  }

  private getVersionAvailability(
    file: FileEntity,
    version: FileVersionEntity,
  ): { availability: VersionAvailability; reason: string | null } {
    if (version.quotaReleasedAt) return { availability: 'blocked_by_scan', reason: 'Version was rejected by antivirus scanning.' };
    if (version.retentionRequestedAt) return { availability: 'pending_deletion', reason: 'Version is queued for retention deletion.' };
    if (this.isPendingTempVersion(version)) {
      return {
        availability: 'pending_scan',
        reason: 'Version is still in staging until antivirus scanning succeeds.',
      };
    }

    if (version.id === file.currentVersionId && !this.isFileAvailableAfterScan(file)) {
      return {
        availability: 'blocked_by_scan',
        reason: file.antivirusScanResult ?? 'Current version is blocked by antivirus status.',
      };
    }

    return { availability: 'available', reason: null };
  }

  private toVersionHistoryItem(file: FileEntity, version: FileVersionEntity): VersionHistoryItem {
    const availability = this.getVersionAvailability(file, version);
    const isAvailable = availability.availability === 'available';

    return {
      id: version.id,
      fileId: version.fileId,
      versionNumber: version.versionNumber,
      sizeBytes: version.sizeBytes,
      mimeType: version.mimeType,
      checksum: version.checksum,
      comment: version.comment,
      status: version.status,
      isCurrent: version.id === file.currentVersionId || version.isCurrent,
      createdBy: version.createdBy,
      createdAt: version.createdAt.toISOString(),
      availability: availability.availability,
      availabilityReason: availability.reason,
      comparisonEligible: isAvailable,
      storageState: this.isPendingTempVersion(version) ? 'staging' : 'final',
    };
  }

  private toVersionComparisonSide(
    file: FileEntity,
    version: FileVersionEntity,
  ): VersionComparisonSide {
    const textSnapshot = extractVersionTextSnapshot(version.metadataSnapshot);
    return {
      fileId: file.id,
      fileName: file.name,
      versionId: version.id,
      versionNumber: version.versionNumber,
      sizeBytes: version.sizeBytes,
      mimeType: version.mimeType,
      checksum: version.checksum,
      isCurrent: version.id === file.currentVersionId || version.isCurrent,
      createdAt: version.createdAt.toISOString(),
      extractedTextLength: textSnapshot?.length ?? 0,
    };
  }

  private buildVersionMetadataDiff(
    left: FileVersionEntity,
    right: FileVersionEntity,
  ): Record<string, unknown> {
    const checksumChanged =
      left.checksum && right.checksum ? left.checksum !== right.checksum : null;

    return {
      sizeBytes: Number(right.sizeBytes) - Number(left.sizeBytes),
      mimeTypeChanged: left.mimeType !== right.mimeType,
      checksumChanged,
      metadataChanged:
        JSON.stringify(left.metadataSnapshot ?? {}) !==
        JSON.stringify(right.metadataSnapshot ?? {}),
    };
  }

  private async readVersionPrefix(
    version: FileVersionEntity,
    maxBytes: number,
  ): Promise<{ buffer: Buffer; truncated: boolean; bytesRead: number }> {
    const sizeBytes = Number(version.sizeBytes);
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || maxBytes <= 0) {
      return { buffer: Buffer.alloc(0), truncated: false, bytesRead: 0 };
    }

    const bytesToRead = Math.min(sizeBytes, maxBytes);
    const buffer = await this.storageService.readObjectRange(
      version.storageKey,
      `bytes=0-${bytesToRead - 1}`,
    );
    return {
      buffer,
      truncated: sizeBytes > bytesToRead,
      bytesRead: buffer.byteLength,
    };
  }

  private async buildVersionTypeSpecificDiff(
    plan: VersionComparisonPlan,
    left: FileVersionEntity,
    right: FileVersionEntity,
    audience?: string,
    workspaceId?: string,
  ): Promise<Record<string, unknown>> {
    if (['visual_content', 'geometric_content', 'rar_manifest'].includes(plan.mode)) {
      if (!this.comparisons || !audience || !workspaceId) return { processing: { status: 'FAILED', message: 'Content comparison worker is unavailable.' } };
      return this.comparisons.compare(audience, workspaceId, plan.mode === 'visual_content' ? 'visual' : plan.mode === 'geometric_content' ? 'geometric' : 'rar', left, right, plan.leftContentType ?? left.mimeType, plan.rightContentType ?? right.mimeType);
    }
    if (plan.mode === 'text_line') {
      const [leftContent, rightContent] = await Promise.all([
        this.readVersionPrefix(left, plan.contentLimitBytes),
        this.readVersionPrefix(right, plan.contentLimitBytes),
      ]);

      return {
        text: compareTextLines(
          leftContent.buffer.toString('utf8').replace(/\0/g, ''),
          rightContent.buffer.toString('utf8').replace(/\0/g, ''),
          leftContent.truncated || rightContent.truncated,
        ),
        contentRead: {
          leftBytes: leftContent.bytesRead,
          rightBytes: rightContent.bytesRead,
          limitBytes: plan.contentLimitBytes,
        },
      };
    }

    if (plan.mode === 'archive_manifest') {
      const [leftContent, rightContent] = await Promise.all([
        this.readVersionPrefix(left, plan.contentLimitBytes),
        this.readVersionPrefix(right, plan.contentLimitBytes),
      ]);
      const leftManifest = parseArchiveManifest(leftContent.buffer);
      const rightManifest = parseArchiveManifest(rightContent.buffer);

      return {
        archive: compareArchiveManifests(
          { ...leftManifest, truncated: leftManifest.truncated || leftContent.truncated },
          { ...rightManifest, truncated: rightManifest.truncated || rightContent.truncated },
        ),
        contentRead: {
          leftBytes: leftContent.bytesRead,
          rightBytes: rightContent.bytesRead,
          limitBytes: plan.contentLimitBytes,
        },
      };
    }

    if (plan.mode === 'document_text') {
      const leftText = extractVersionTextSnapshot(left.metadataSnapshot);
      const rightText = extractVersionTextSnapshot(right.metadataSnapshot);
      const leftLength = leftText?.length ?? 0;
      const rightLength = rightText?.length ?? 0;

      if (leftText && rightText) {
        const leftContent =
          leftText.text.length > plan.contentLimitBytes
            ? leftText.text.slice(0, plan.contentLimitBytes)
            : leftText.text;
        const rightContent =
          rightText.text.length > plan.contentLimitBytes
            ? rightText.text.slice(0, plan.contentLimitBytes)
            : rightText.text;

        return {
          text: compareTextLines(
            leftContent,
            rightContent,
            leftText.text.length > plan.contentLimitBytes ||
              rightText.text.length > plan.contentLimitBytes,
          ),
          documentText: {
            leftExtractedTextLength: leftLength,
            rightExtractedTextLength: rightLength,
            source: 'version_metadata_snapshot',
            missing: [],
          },
        };
      }

      return {
        documentText: {
          leftExtractedTextLength: leftLength,
          rightExtractedTextLength: rightLength,
          source: 'version_metadata_snapshot',
          missing: [...(leftText ? [] : ['left']), ...(rightText ? [] : ['right'])],
        },
        note:
          'Extracted text is not available for one or both versions yet; metadata comparison is returned.',
      };
    }

    return {
      note: plan.reason,
    };
  }
}
