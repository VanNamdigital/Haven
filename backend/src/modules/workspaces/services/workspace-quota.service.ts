import { StoragePoolType } from '@entities/enums';
import { FileEntity } from '@entities/file.entity';
import { FileVersionEntity } from '@entities/index';
import {
WorkspaceEntity
} from '@entities/workspace.entity';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import { BadRequestException,ForbiddenException,Inject,Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AUDIT_SINK, AuditSink } from '@platform/ports';
import { Repository } from 'typeorm';
import { WorkspaceQueryService } from './workspace-query.service';
@Injectable()
export class WorkspaceQuotaService {

constructor(@InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
@InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
@InjectRepository(FileVersionEntity)
    private readonly versionRepository: Repository<FileVersionEntity>,
@Inject(AUDIT_SINK) private readonly auditService: AuditSink,
private readonly storagePoolsService: StoragePoolsService,
private readonly queryService: WorkspaceQueryService) {}
async summaryForUser(userId: string): Promise<Record<string, unknown>> {
    const items = await this.queryService.listForUser(userId);
    const pool = await this.storagePoolsService.getOrCreatePersonalPool(userId);
    const ownedWorkspaceIds = items
      .filter((item) => item.owner && (item.owner as { id?: string }).id === userId)
      .map((item) => String(item.id));
    const [trashSize, versionsSize] = await Promise.all([
      this.sumTrashBytes(ownedWorkspaceIds),
      this.sumVersionHistoryBytes(ownedWorkspaceIds),
    ]);
    const inactiveCutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;

    return {
      total_workspaces: items.length,
      owned_workspaces: items.filter((item) => item.type === 'owned').length,
      shared_workspaces: items.filter((item) => item.type === 'shared').length,
      organization_workspaces: items.filter((item) => item.type === 'organization').length,
      total_files: items.reduce((sum, item) => sum + Number(item.file_count ?? 0), 0),
      account_storage_used: pool.usedBytes,
      account_storage_quota: pool.quotaBytes,
      account_storage_used_bytes: pool.usedBytes,
      account_storage_quota_bytes: pool.quotaBytes,
      account_storage_remaining_bytes: String(Math.max(0, Number(pool.quotaBytes) - Number(pool.usedBytes))),
      trash_size: trashSize,
      trash_size_bytes: trashSize,
      versions_size: versionsSize,
      versions_size_bytes: versionsSize,
      near_quota_count: items.filter((item) => ['warning', 'danger', 'exceeded'].includes(String(item.quota_status))).length,
      inactive_workspace_count: items.filter((item) => {
        const lastActivityAt = item.last_activity_at ? new Date(String(item.last_activity_at)).getTime() : Date.now();
        return lastActivityAt < inactiveCutoff;
      }).length,
      storage_pool_type: StoragePoolType.PERSONAL,
      quota_note: 'All owned workspaces share the account personal storage pool.',
    };
  }

async storageDetail(userId: string, workspaceId: string): Promise<Record<string, unknown>> {
    const workspace = await this.queryService.getById(workspaceId);
    const ownerPool = await this.storagePoolsService.getOrCreatePersonalPool(workspace.createdBy);
    const [largestFiles, typeRows, trashSize, versionHistorySize] = await Promise.all([
      this.fileRepository.find({
        where: { workspaceId, isDeleted: false },
        order: { sizeBytes: 'DESC' },
        take: 10,
      }),
      this.fileRepository
        .createQueryBuilder('file')
        .select('file.extension', 'extension')
        .addSelect('file.mime_type', 'mimeType')
        .addSelect('COALESCE(SUM(file.size_bytes), 0)', 'bytes')
        .where('file.workspace_id = :workspaceId', { workspaceId })
        .andWhere('file.is_deleted = false')
        .groupBy('file.extension')
        .addGroupBy('file.mime_type')
        .getRawMany<{ extension: string; mimeType: string; bytes: string }>(),
      this.sumTrashBytes([workspaceId]),
      this.sumVersionHistoryBytes([workspaceId]),
    ]);
    const details = await this.queryService.serializeWorkspaceForUser(userId, workspace);
    return {
      workspace: details,
      workspace_used_storage_bytes: workspace.storageUsedBytes,
      account_storage_used_bytes: ownerPool.usedBytes,
      account_storage_quota_bytes: ownerPool.quotaBytes,
      workspace_quota_limit_bytes: workspace.quotaLimitBytes,
      storage_pool_type: StoragePoolType.PERSONAL,
      storage_pool_owner_id: workspace.createdBy,
      largest_files: largestFiles.map((file) => ({
        id: file.id,
        name: file.name,
        size_bytes: file.sizeBytes,
        updated_at: file.updatedAt,
      })),
      by_file_type: this.groupStorageByFileType(typeRows),
      trash_size_bytes: trashSize,
      version_history_size_bytes: versionHistorySize,
      cleanup_actions: ['empty_trash', 'delete_old_versions', 'find_large_files', 'export_storage_report'],
    };
  }

async updateQuotaLimit(
    actor: { id: string; roles?: string[] },
    workspaceId: string,
    quotaLimitBytes: number | null,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<Record<string, unknown>> {
    const workspace = await this.queryService.getById(workspaceId);
    const isSuperAdmin = actor.roles?.includes('super_admin') ?? false;
    if (workspace.createdBy !== actor.id && !isSuperAdmin) {
      throw new ForbiddenException({
        message: 'Chỉ người tạo Workspace hoặc Super Admin mới có quyền điều chỉnh Quota.',
        errorCode: 'WORKSPACE_QUOTA_FORBIDDEN',
      });
    }
    const pool = await this.storagePoolsService.getOrCreatePersonalPool(workspace.createdBy);
    const ownerWorkspaces = await this.workspaceRepository.find({ where: { createdBy: workspace.createdBy } });
    const otherAllocated = ownerWorkspaces
      .filter((item) => item.id !== workspaceId && item.quotaLimitBytes !== null)
      .reduce((sum, item) => sum + Number(item.quotaLimitBytes), 0);
    const maxAvailable = Math.max(0, Number(pool.quotaBytes) - otherAllocated);
    const effectiveQuotaLimitBytes = quotaLimitBytes ?? maxAvailable;
    if (effectiveQuotaLimitBytes > maxAvailable) {
      throw new BadRequestException({
        message: 'Tổng Quota các Workspace vượt quá hạn mức tài khoản của bạn.',
        errorCode: 'INSUFFICIENT_ACCOUNT_QUOTA',
        details: { maxAvailableBytes: String(maxAvailable) },
      });
    }
    if (effectiveQuotaLimitBytes < Number(workspace.storageUsedBytes)) {
      throw new BadRequestException({
        message: 'Hạn mức Quota không thể nhỏ hơn dung lượng thực tế đang sử dụng.',
        errorCode: 'WORKSPACE_QUOTA_LIMIT_TOO_LOW',
      });
    }

    workspace.quotaLimitBytes = String(effectiveQuotaLimitBytes);
    workspace.lastActivityAt = new Date();
    const saved = await this.workspaceRepository.save(workspace);

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.quota.update',
      resourceType: 'workspace',
      resourceId: workspaceId,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        quotaLimitBytes: saved.quotaLimitBytes,
      },
    });

    return this.queryService.serializeWorkspaceForUser(actor.id, saved);
  }

async sumTrashBytes(workspaceIds: string[]): Promise<string> {
    if (workspaceIds.length === 0) {
      return '0';
    }
    const raw = await this.versionRepository
      .createQueryBuilder('version')
      .innerJoin(FileEntity, 'file', 'file.id = version.file_id')
      .select('COALESCE(SUM(version.size_bytes), 0)', 'bytes')
      .where('file.workspace_id IN (:...workspaceIds)', { workspaceIds })
      .andWhere('file.is_deleted = true')
      .getRawOne<{ bytes: string }>();
    return raw?.bytes ?? '0';
  }

async sumVersionHistoryBytes(workspaceIds: string[]): Promise<string> {
    if (workspaceIds.length === 0) {
      return '0';
    }
    const raw = await this.versionRepository
      .createQueryBuilder('version')
      .innerJoin(FileEntity, 'file', 'file.id = version.file_id')
      .select('COALESCE(SUM(version.size_bytes), 0)', 'bytes')
      .where('file.workspace_id IN (:...workspaceIds)', { workspaceIds })
      .andWhere('version.is_current = false')
      .getRawOne<{ bytes: string }>();
    return raw?.bytes ?? '0';
  }

groupStorageByFileType(rows: Array<{ extension: string; mimeType: string; bytes: string }>): Record<string, string> {
    const result: Record<string, number> = {
      office: 0,
      pdf: 0,
      image: 0,
      video: 0,
      cad_3d: 0,
      other: 0,
    };
    for (const row of rows) {
      const extension = String(row.extension ?? '').toLowerCase();
      const mimeType = String(row.mimeType ?? '').toLowerCase();
      const bytes = Number(row.bytes ?? 0);
      if (['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp'].includes(extension)) {
        result.office += bytes;
      } else if (extension === 'pdf' || mimeType === 'application/pdf') {
        result.pdf += bytes;
      } else if (mimeType.startsWith('image/')) {
        result.image += bytes;
      } else if (mimeType.startsWith('video/')) {
        result.video += bytes;
      } else if (['ifc', 'xkt', 'glb', 'gltf', 'obj', 'stl', 'dwg', 'dxf', 'dgn', 'step', 'stp', 'iges', 'igs'].includes(extension)) {
        result.cad_3d += bytes;
      } else {
        result.other += bytes;
      }
    }
    return Object.fromEntries(Object.entries(result).map(([key, bytes]) => [key, String(bytes)]));
  }
}
