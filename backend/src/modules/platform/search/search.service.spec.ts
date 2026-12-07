import { describe, expect, it } from '@jest/globals';
import { SearchService } from './search.service';
import type { DataSource } from 'typeorm';

describe('SearchService', () => {
  it('returns hits and facets from index rows', async () => {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const dataSource = {
      query: async (sql: string, params: unknown[]) => {
        queries.push({ sql, params });
        if (sql.includes('jsonb_each_text')) {
          return [
            { key: 'discipline', value: 'Architecture', count: '2' },
            { key: 'document_type', value: 'Drawing', count: '1' },
          ];
        }
        if (sql.includes('count(*)')) {
          return [{ count: '2' }];
        }
        return [
          {
            file_id: 'f1',
            file_name: 'A-01.pdf',
            workspace_id: 'ws1',
            metadata_json: { discipline: 'Architecture' },
            score: 1.5,
          },
          {
            file_id: 'f2',
            file_name: 'A-02.pdf',
            workspace_id: 'ws1',
            metadata_json: { discipline: 'Architecture' },
            score: 0.5,
          },
        ];
      },
    } as unknown as DataSource;

    const service = new SearchService(dataSource);
    const result = await service.search({
      q: 'Architecture',
      workspaceId: 'ws1',
      facets: { discipline: 'Architecture' },
    });

    expect(result.total).toBe(2);
    expect(result.hits).toHaveLength(2);
    expect(result.hits[0].fileName).toBe('A-01.pdf');
    expect(result.facets.discipline?.[0].value).toBe('Architecture');
  });
});
