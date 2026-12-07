import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FileEntity } from '@entities/file.entity';
import { AntivirusScanStatus } from '@entities/enums';
import { isAvailableAntivirusScanStatus, isBlockedAntivirusScanStatus } from './upload-antivirus-policy';
import { AUDIT_SINK, type AuditSink } from '@platform/ports';

@Injectable()
export class FileScanGateService {
  constructor(
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
  ) {}

  private getBlockedErrorCode(file: FileEntity): string {
    switch (file.antivirusScanStatus) {
      case AntivirusScanStatus.PENDING:
        return 'FILE_PENDING_SCAN';
      case AntivirusScanStatus.SCANNING:
        return 'FILE_SCAN_RUNNING';
      case AntivirusScanStatus.INFECTED:
        return 'FILE_REJECTED_INFECTED';
      case AntivirusScanStatus.ERROR:
        return 'FILE_SCAN_FAILED';
      case AntivirusScanStatus.TIMEOUT:
        return 'FILE_SCAN_TIMEOUT';
      case AntivirusScanStatus.DEFERRED:
        return 'FILE_SCAN_DEFERRED';
      default:
        return 'FILE_UNAVAILABLE';
    }
  }

  private throwForbidden(file: FileEntity, action: string): never {
    const suggestedAction =
      file.antivirusScanStatus === AntivirusScanStatus.INFECTED
        ? 'This file has been quarantined. Upload a clean replacement or contact an administrator.'
        : 'Wait for antivirus scanning to complete before using this file.';

    throw new ForbiddenException({
      message: `File cannot be ${action} because its antivirus scan status is "${file.antivirusScanStatus}".`,
      errorCode: this.getBlockedErrorCode(file),
      suggestedAction,
      antivirusScanStatus: file.antivirusScanStatus,
      antivirusScanResult: file.antivirusScanResult ?? null,
    });
  }

  async assertFileScannableOrThrow(fileId: string, workspaceId: string): Promise<FileEntity> {
    const file = await this.fileRepository.findOne({
      where: { id: fileId, workspaceId },
    });
    if (!file) {
      throw new NotFoundException({
        message: 'File not found.',
        errorCode: 'FILE_NOT_FOUND',
        suggestedAction: 'Refresh and retry with an existing file.',
      });
    }
    return file;
  }

  async assertFileCleanOrThrow(
    file: FileEntity,
    action: string,
    actorId?: string | null,
  ): Promise<void> {
    if (isAvailableAntivirusScanStatus(file.antivirusScanStatus)) {
      return;
    }

    if (actorId) {
      await this.auditService.log({
        workspaceId: file.workspaceId,
        userId: actorId,
        action: `security.antivirus.block.${action}`,
        resourceType: 'file',
        resourceId: file.id,
        details: {
          antivirusScanStatus: file.antivirusScanStatus,
          antivirusScanResult: file.antivirusScanResult,
        },
      });
    }

    this.throwForbidden(file, action);
  }

  async blockByScanStatus(
    file: FileEntity,
    action: string,
    actorId?: string | null,
  ): Promise<void> {
    await this.assertFileCleanOrThrow(file, action, actorId);
  }

  async blockByScanStatusOrThrow(
    file: FileEntity,
    action: string,
    actorId?: string | null,
  ): Promise<void> {
    await this.assertFileCleanOrThrow(file, action, actorId);
  }

  assertVersionPromoted(versionStorageKey: string, action: string): void {
    if (!versionStorageKey.startsWith('staging/')) {
      return;
    }

    throw new ForbiddenException({
      message: `Version cannot be ${action} until antivirus scanning has completed successfully.`,
      errorCode: 'VERSION_PENDING_SCAN',
      suggestedAction: 'Wait for a clean antivirus scan before using this version.',
    });
  }

  blockByScanStatusSync(file: Pick<FileEntity, 'antivirusScanStatus'>): boolean {
    return isBlockedAntivirusScanStatus(file.antivirusScanStatus);
  }

  isClean(file: Pick<FileEntity, 'antivirusScanStatus'>): boolean {
    return isAvailableAntivirusScanStatus(file.antivirusScanStatus);
  }
}
