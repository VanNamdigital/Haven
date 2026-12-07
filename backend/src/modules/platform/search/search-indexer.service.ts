import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FileEntity } from '@entities/file.entity';
import { isAvailableAntivirusScanStatus } from '@modules/files/upload-antivirus-policy';

export type SearchDocumentRow = {
  file_id: string;
  workspace_id: string;
  file_name: string;
  extension: string | null;
  tags: string[];
  extracted_text: string;
  metadata_json: Record<string, unknown>;
};

/**
 * Keeps `search_documents` in sync with file + metadata events.
 * Only files with antivirusScanStatus = available are indexed.
 */
@Injectable()
export class SearchIndexerService {
  private readonly logger = new Logger(SearchIndexerService.name);

  constructor(
    @InjectRepository(FileEntity)
    private readonly fileRepo: Repository<FileEntity>,
  ) {}

  async indexFile(fileId: string): Promise<void> {
    const file = await this.fileRepo.findOne({ where: { id: fileId } });
    if (!file) {
      await this.removeFromIndex(fileId);
      return;
    }
    if (!isAvailableAntivirusScanStatus(file.antivirusScanStatus) || file.isDeleted || file.purgeRequestedAt) {
      await this.removeFromIndex(fileId);
      return;
    }

    const metadata = await this.loadMetadata(fileId);
    const indexed: Array<{ file_id: string }> = await this.fileRepo.query(
      `
      INSERT INTO search_documents (file_id, workspace_id, file_name, extension, tags, extracted_text, metadata_json)
      SELECT $1, $2, $3, $4, $5::text[], $6, $7::jsonb
      FROM files AS source_file
      JOIN file_versions AS source_version ON source_version.id = source_file.current_version_id
      WHERE source_file.id = $1 AND source_file.workspace_id = $2
        AND source_version.file_id = source_file.id
        AND source_file.antivirus_scan_status = 'clean'
        AND source_file.is_deleted = false
        AND source_file.purge_requested_at IS NULL
        AND source_version.retention_requested_at IS NULL
        AND source_version.quota_released_at IS NULL
        AND source_version.storage_key NOT LIKE 'staging/%'
      ON CONFLICT (file_id) DO UPDATE SET
        workspace_id = EXCLUDED.workspace_id,
        file_name = EXCLUDED.file_name,
        extension = EXCLUDED.extension,
        tags = EXCLUDED.tags,
        extracted_text = EXCLUDED.extracted_text,
        metadata_json = EXCLUDED.metadata_json,
        updated_at = now()
      RETURNING file_id
      `,
      [
        file.id,
        file.workspaceId,
        file.name,
        file.extension,
        [],
        '',
        JSON.stringify(metadata),
      ],
    );
    if (!indexed.length) await this.removeFromIndex(fileId);
  }

  async removeFromIndex(fileId: string): Promise<void> {
    await this.fileRepo.query(`DELETE FROM search_documents WHERE file_id = $1`, [fileId]);
  }

  /** Called on `file.metadata.updated` */
  async onMetadataUpdated(fileId: string, values: Record<string, unknown>): Promise<void> {
    await this.fileRepo.query(
      `UPDATE search_documents SET metadata_json = $2::jsonb, updated_at = now() WHERE file_id = $1`,
      [fileId, JSON.stringify(values)],
    );
  }

  private async loadMetadata(fileId: string): Promise<Record<string, unknown>> {
    try {
      const rows: Array<{ field_key: string; value_text: string | null; value_number: string | null; value_json: unknown }> =
        await this.fileRepo.query(
          `
          SELECT s.field_key, v.value_text, v.value_number, v.value_json
          FROM file_metadata_values v
          JOIN metadata_schemas s ON s.id = v.schema_field_id
          WHERE v.file_id = $1
          `,
          [fileId],
        );
      const map: Record<string, unknown> = {};
      for (const row of rows) {
        map[row.field_key] =
          row.value_text ??
          (row.value_number !== null ? Number(row.value_number) : null) ??
          row.value_json ??
          null;
      }
      return map;
    } catch (err) {
      this.logger.warn(`loadMetadata failed for ${fileId}: ${String(err)}`);
      return {};
    }
  }
}
