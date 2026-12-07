export type WorkspaceListQuery = {
  search?: string;
  type?: string;
  owner?: string;
  sort?: string;
  page?: string;
  limit?: string;
  status?: string;
  quota_status?: string;
};
export type WorkspaceQuotaStatus = 'normal' | 'warning' | 'danger' | 'exceeded';
