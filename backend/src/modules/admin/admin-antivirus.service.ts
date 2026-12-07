import { Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { FileEntity } from '@entities/file.entity'
import { ScanStorageTransferEntity } from '@entities/scan-storage-transfer.entity'
import { AntivirusScanStatus } from '@entities/enums'
import { JobsService } from '@modules/jobs/jobs.service'
import { QuarantineCleanupService } from '@modules/files/services/quarantine-cleanup.service'
import { AuditService } from '@modules/audit/audit.service'
import { AdminGovernanceService } from './admin-governance.service'

@Injectable()
export class AdminAntivirusService {
  constructor(
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    private readonly jobsService: JobsService,
    private readonly cleanup: QuarantineCleanupService,
    private readonly auditService: AuditService,
    private readonly governanceService: AdminGovernanceService,
  ) {}

  async listQuarantinedFiles(filters?: {
    workspaceId?: string
    limit?: number
    offset?: number
  }): Promise<{ items: FileEntity[]; total: number }> {
    return this.jobsService.getQuarantinedFiles(filters)
  }

  async listStorageTransfers(actor: { roles: string[] }): Promise<unknown> {
    this.governanceService.assertCanManage(actor)
    return this.fileRepository.manager.getRepository(ScanStorageTransferEntity).find({
      select: ['id', 'fileId', 'versionId', 'workspaceId', 'sourceArea', 'targetArea', 'sourceKey', 'targetKey', 'sizeBytes', 'status', 'attempts', 'lastError', 'createdAt', 'targetPurgedAt'],
      order: { createdAt: 'DESC' }, take: 100,
    })
  }

  async requestRescan(
    actor: { id: string; roles: string[] },
    fileId: string,
  ): Promise<unknown> {
    this.governanceService.assertCanManage(actor)

    const file = await this.fileRepository.findOne({ where: { id: fileId } })
    if (!file) {
      throw new NotFoundException({
        message: 'File not found.',
        errorCode: 'FILE_NOT_FOUND',
        suggestedAction: 'Check the file ID and retry.',
      })
    }

    const job = await this.jobsService.requestManualRescan(fileId)

    await this.auditService.log({
      workspaceId: file.workspaceId,
      userId: actor.id,
      action: 'admin.antivirus.rescan',
      resourceType: 'file',
      resourceId: fileId,
      details: {
        previousStatus: file.antivirusScanStatus,
        jobId: job.id,
      },
    })

    return {
      fileId: file.id,
      antivirusScanStatus: AntivirusScanStatus.PENDING,
      jobId: job.id,
      message: 'Manual rescan queued successfully.',
    }
  }

  async deleteQuarantinedFile(
    actor: { id: string; roles: string[] },
    fileId: string,
  ): Promise<unknown> {
    this.governanceService.assertCanManage(actor)

    return this.cleanup.request(actor.id, fileId)
  }

  async getScanStats(): Promise<{
    totalScanned: number
    cleanFiles: number
    infectedFiles: number
    pendingFiles: number
    scanningFiles: number
    errorFiles: number
    timeoutFiles: number
    deferredFiles: number
  }> {
    const stats = await this.fileRepository
      .createQueryBuilder('file')
      .select('file.antivirus_scan_status', 'status')
      .addSelect('COUNT(file.id)', 'count')
      .groupBy('file.antivirus_scan_status')
      .getRawMany<{ status: string; count: string }>()

    const map = new Map(stats.map((row) => [row.status, Number(row.count)]))
    return {
      totalScanned: map.get(AntivirusScanStatus.CLEAN) ?? 0,
      cleanFiles: map.get(AntivirusScanStatus.CLEAN) ?? 0,
      infectedFiles: map.get(AntivirusScanStatus.INFECTED) ?? 0,
      pendingFiles: map.get(AntivirusScanStatus.PENDING) ?? 0,
      scanningFiles: map.get(AntivirusScanStatus.SCANNING) ?? 0,
      errorFiles: map.get(AntivirusScanStatus.ERROR) ?? 0,
      timeoutFiles: map.get(AntivirusScanStatus.TIMEOUT) ?? 0,
      deferredFiles: map.get(AntivirusScanStatus.DEFERRED) ?? 0,
    }
  }
}
