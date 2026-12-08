import { Injectable, Optional, Inject } from '@nestjs/common';
import { FILE_POLICY_PORT, type FilePolicyPort } from '@platform/ports';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FileEntity } from '@entities/file.entity';
import { AVAILABLE_ANTIVIRUS_SCAN_STATUSES } from '@modules/files/upload-antivirus-policy';
import { SearchQueryDto } from './dto-search';

@Injectable()
export class SearchService {
  constructor(
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @Optional() @Inject(FILE_POLICY_PORT) private readonly filePolicy?: FilePolicyPort,
  ) {}

  async search(query: SearchQueryDto, actorId?: string): Promise<{ total: number; items: FileEntity[] }> {
    const qb = this.fileRepository
      .createQueryBuilder('file')
      .leftJoinAndSelect('file.metadataEntries', 'metadata')
      .where('file.workspace_id = :workspaceId', { workspaceId: query.workspaceId })
      .andWhere('file.is_deleted = false')
      .andWhere('file.antivirus_scan_status IN (:...availableScanStatuses)', {
        availableScanStatuses: AVAILABLE_ANTIVIRUS_SCAN_STATUSES,
      });

    if (this.filePolicy?.visibilityCondition) qb.andWhere(this.filePolicy.visibilityCondition('file', ':policyActor'), { policyActor: actorId ?? null });
    if (query.folderId) {
      qb.andWhere('file.folder_id = :folderId', { folderId: query.folderId });
    }

    if (query.mimeType) {
      qb.andWhere('file.mime_type = :mimeType', { mimeType: query.mimeType });
    }

    if (query.sizeMin !== undefined) {
      qb.andWhere('file.size_bytes::bigint >= :sizeMin', { sizeMin: query.sizeMin });
    }

    if (query.sizeMax !== undefined) {
      qb.andWhere('file.size_bytes::bigint <= :sizeMax', { sizeMax: query.sizeMax });
    }

    if (query.q && query.q.trim().length > 0) {
      qb.andWhere(
        `(
          file.name ILIKE :pattern
          OR to_tsvector('english', coalesce(file.name, '') || ' ' || coalesce(metadata.extracted_text, '')) @@ plainto_tsquery('english', :plainQuery)
        )`,
        {
          pattern: `%${query.q.trim()}%`,
          plainQuery: query.q.trim(),
        },
      );
      qb.addSelect(
        `ts_rank(to_tsvector('english', coalesce(file.name, '') || ' ' || coalesce(metadata.extracted_text, '')), plainto_tsquery('english', :plainQuery))`,
        'relevance_score',
      );
      qb.orderBy('relevance_score', 'DESC', 'NULLS LAST');
    } else {
      qb.orderBy('file.updatedAt', 'DESC');
    }

    qb.take(query.limit ?? 50);
    qb.skip(query.offset ?? 0);

    const [items, total] = await qb.getManyAndCount();
    return { total, items };
  }

  async suggest(workspaceId: string, q: string, actorId?: string): Promise<Array<{ name: string; score: number }>> {
    if (q.trim().length < 2) {
      return [];
    }

    const rows = await this.fileRepository.query(
      `
        SELECT name, similarity(name, $1) AS score
        FROM files file
        WHERE workspace_id = $2
          AND is_deleted = false
          AND antivirus_scan_status = ANY($4::varchar[])
          AND name ILIKE $3
          ${this.filePolicy?.visibilityCondition ? `AND ${this.filePolicy.visibilityCondition('file', '$5')}` : ''}
        ORDER BY score DESC, name ASC
        LIMIT 10
      `,
      [q, workspaceId, `%${q}%`, AVAILABLE_ANTIVIRUS_SCAN_STATUSES, ...(this.filePolicy?.visibilityCondition ? [actorId ?? null] : [])],
    );

    return rows.map((row: { name: string; score: string | number }) => ({
      name: row.name,
      score: Number(row.score),
    }));
  }
}
