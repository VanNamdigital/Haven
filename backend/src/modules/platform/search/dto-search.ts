export type SearchHit = {
  fileId: string;
  fileName: string;
  workspaceId: string;
  workspaceName?: string;
  score: number;
  highlights?: Record<string, string>;
  metadata?: Record<string, unknown>;
};

export type FacetBucket = {
  value: string;
  count: number;
};

export type SearchResponse = {
  total: number;
  hits: SearchHit[];
  facets: Record<string, FacetBucket[]>;
};

export type SearchQuery = {
  q: string;
  workspaceId?: string;
  facets?: Record<string, string | string[]>;
  size?: number;
  offset?: number;
  actorWorkspaceIds?: string[];
};
