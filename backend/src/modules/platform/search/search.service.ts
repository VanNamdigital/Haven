import { Injectable, Optional, Inject } from '@nestjs/common';
import { FILE_POLICY_PORT, type FilePolicyPort } from '@platform/ports';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type {
  FacetBucket,
  SearchQuery,
  SearchResponse,
} from './dto-search';

@Injectable()
export class SearchService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource, @Optional() @Inject(FILE_POLICY_PORT) private readonly filePolicy?: FilePolicyPort) {}

  async search(query: SearchQuery, actorId?: string): Promise<SearchResponse> {
    const size = Math.min(Math.max(query.size ?? 20, 1), 100);
    const offset = Math.max(query.offset ?? 0, 0);
    const q = (query.q ?? '').trim();
    const workspaceIds =
      query.actorWorkspaceIds ?? (query.workspaceId ? [query.workspaceId] : []);

    if (workspaceIds.length === 0) {
      return { total: 0, hits: [], facets: {} };
    }

    // Consult live state for hits, counts and facets: indexing is asynchronous.
    const conditions: string[] = [`EXISTS (
      SELECT 1 FROM files AS live_file
      JOIN file_versions AS live_version ON live_version.id = live_file.current_version_id
      WHERE live_file.id = search_documents.file_id
        AND live_file.workspace_id = search_documents.workspace_id
        AND live_version.file_id = live_file.id
        AND live_file.antivirus_scan_status = 'clean'
        AND live_file.is_deleted = false
        AND live_file.purge_requested_at IS NULL
        AND live_version.retention_requested_at IS NULL
        AND live_version.quota_released_at IS NULL
        AND live_version.storage_key NOT LIKE 'staging/%'
    )`];
    const params: unknown[] = [];
    if (this.filePolicy?.visibilityCondition) {
      params.push(actorId ?? null);
      conditions.push(`EXISTS (SELECT 1 FROM files visible_file WHERE visible_file.id=search_documents.file_id AND ${this.filePolicy.visibilityCondition('visible_file', '$1')})`);
    }

    if (workspaceIds.length > 0) {
      params.push(workspaceIds);
      conditions.push(`workspace_id = ANY($${params.length}::uuid[])`);
    }
    if (q) {
      params.push(q);
      conditions.push(`tsv @@ plainto_tsquery('simple', $${params.length})`);
    }
    for (const [key, raw] of Object.entries(query.facets ?? {})) {
      const values = Array.isArray(raw) ? raw : [raw];
      for (const value of values) {
        params.push(key, String(value));
        conditions.push(
          `metadata_json->>$${params.length - 1} = $${params.length}`,
        );
      }
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const totalRows = await this.dataSource.query(
      `SELECT count(*)::text AS count FROM search_documents ${whereSql}`,
      params,
    );

    const rankParams = q ? [q] : [''];
    const hitSql = `
      SELECT file_id, file_name, workspace_id, metadata_json,
             ts_rank(tsv, plainto_tsquery('simple', $${params.length + 1})) AS score
      FROM search_documents
      ${whereSql}
      ORDER BY score DESC, updated_at DESC
      LIMIT $${params.length + 2} OFFSET $${params.length + 3}
    `;
    const hits = await this.dataSource.query(hitSql, [
      ...params,
      ...rankParams,
      size,
      offset,
    ]);

    const facets = await this.loadFacets(whereSql, params);

    return {
      total: Number(totalRows?.[0]?.count ?? 0),
      hits: (hits as Array<Record<string, unknown>>).map((row) => ({
        fileId: String(row.file_id),
        fileName: String(row.file_name),
        workspaceId: String(row.workspace_id),
        score: Number(row.score ?? 0),
        metadata: (row.metadata_json as Record<string, unknown>) ?? {},
      })),
      facets,
    };
  }

  private async loadFacets(
    whereSql: string,
    params: unknown[],
  ): Promise<Record<string, FacetBucket[]>> {
    const rows = await this.dataSource.query(
      `
      SELECT key, value, count(*)::text AS count
      FROM search_documents,
           LATERAL jsonb_each_text(metadata_json) AS kv(key, value)
      ${whereSql}
      GROUP BY key, value
      ORDER BY count(*) DESC
      LIMIT 200
      `,
      params,
    );
    const facets: Record<string, FacetBucket[]> = {};
    for (const row of rows as Array<{ key: string; value: string; count: string }>) {
      if (!facets[row.key]) facets[row.key] = [];
      facets[row.key].push({ value: row.value, count: Number(row.count) });
    }
    return facets;
  }
}
