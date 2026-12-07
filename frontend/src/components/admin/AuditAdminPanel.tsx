import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/i18n';
import type { AuditLog } from '../../lib/types';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  DownloadIcon,
  RefreshIcon,
  ShieldIcon,
} from '../icons';

function unwrap<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

export function AuditAdminPanel({
  showToast,
  onLoading,
  onError,
}: {
  showToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; message?: string }) => void;
  onLoading: (loading: boolean) => void;
  onError: (error: string | null) => void;
}): JSX.Element {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchUser, setSearchUser] = useState('');
  const [searchAction, setSearchAction] = useState('');
  const [searchWorkspace, setSearchWorkspace] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [expandedLog, setExpandedLog] = useState<string | null>(null);
  const onLoadingRef = useRef(onLoading);
  const onErrorRef = useRef(onError);
  onLoadingRef.current = onLoading;
  onErrorRef.current = onError;

  const loadLogs = useCallback(async () => {
    setLoading(true);
    onLoadingRef.current(true);
    onErrorRef.current(null);
    try {
      const params: Record<string, string | number> = { limit: 100 };
      if (searchUser) params.userId = searchUser;
      if (searchAction) params.action = searchAction;
      if (searchWorkspace) params.workspaceId = searchWorkspace;
      if (fromDate) params.from = fromDate;
      if (toDate) params.to = toDate;
      const response = await api.get('/admin/audit-logs', { params });
      const data = unwrap<{ total: number; items: AuditLog[] } | AuditLog[]>(response.data);
      const items = Array.isArray(data) ? data : data.items;
      setLogs(Array.isArray(items) ? items : []);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load audit logs.';
      onErrorRef.current(message);
    } finally {
      setLoading(false);
      onLoadingRef.current(false);
    }
  }, [searchUser, searchAction, searchWorkspace, fromDate, toDate]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const exportCsv = useCallback(async () => {
    try {
      const params: Record<string, string> = { format: 'csv' };
      if (searchWorkspace) params.workspaceId = searchWorkspace;
      const response = await api.get('/admin/audit/export', {
        params,
        responseType: 'text',
      });
      const csvContent = String(response.data ?? '');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `audit-export-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      showToast({ tone: 'success', title: 'Exported', message: 'Audit log exported as CSV.' });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Export failed',
        message: err instanceof Error ? err.message : 'Failed to export audit logs.',
      });
    }
  }, [searchWorkspace, showToast]);

  if (loading && logs.length === 0) return <></>;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-slate-100 p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <input
              value={searchUser}
              onChange={(e) => setSearchUser(e.target.value)}
              placeholder="Filter by user..."
              className="dms-focus h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
            />
            <input
              value={searchAction}
              onChange={(e) => setSearchAction(e.target.value)}
              placeholder="Filter by action..."
              className="dms-focus h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
            />
            <input
              value={searchWorkspace}
              onChange={(e) => setSearchWorkspace(e.target.value)}
              placeholder="Filter by workspace..."
              className="dms-focus h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
            />
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="dms-focus h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
              aria-label="From date"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="dms-focus h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
              aria-label="To date"
            />
          </div>
          <div className="flex gap-2">
            <button type="button" className="dms-button-secondary h-9" onClick={() => void loadLogs()}>
              <RefreshIcon size={14} />
              Refresh
            </button>
            <button type="button" className="dms-button-secondary h-9" onClick={() => void exportCsv()}>
              <DownloadIcon size={14} />
              Export CSV
            </button>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 text-slate-500">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
              <ShieldIcon size={22} />
            </div>
            <p className="text-sm font-semibold text-slate-950">No audit entries found</p>
            <p className="mt-1 text-sm text-slate-500">Try adjusting your filters.</p>
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="min-w-[800px] w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-8 px-3 py-3" />
                  <th className="px-3 py-3 font-semibold">Timestamp</th>
                  <th className="px-3 py-3 font-semibold">User</th>
                  <th className="px-3 py-3 font-semibold">Action</th>
                  <th className="px-3 py-3 font-semibold">Resource</th>
                  <th className="px-3 py-3 font-semibold">Workspace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => {
                  const expanded = expandedLog === log.id;
                  return (
                    <Fragment key={log.id}>
                      <tr
                        className="cursor-pointer hover:bg-slate-50"
                        onClick={() =>
                          setExpandedLog(expanded ? null : log.id)
                        }
                      >
                        <td className="px-3 py-2">
                          {expanded ? (
                            <ChevronDownIcon size={14} className="text-slate-400" />
                          ) : (
                            <ChevronRightIcon size={14} className="text-slate-400" />
                          )}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">
                          {formatDateTime(log.createdAt, 'en', 'UTC')}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">
                          {log.userId ?? '-'}
                        </td>
                        <td className="px-3 py-2 text-xs">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                            {log.action}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">
                          {log.resourceType}:{log.resourceId.length > 8
                            ? `${log.resourceId.slice(0, 8)}...`
                            : log.resourceId}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">
                          {log.workspaceId ?? '-'}
                        </td>
                      </tr>
                      {expanded && (
                        <tr>
                          <td colSpan={6} className="bg-slate-50/50 px-8 py-3">
                            <div className="grid gap-2 text-xs">
                              <div className="flex gap-3">
                                <span className="font-semibold text-slate-500">ID:</span>
                                <span className="text-slate-700">{log.id}</span>
                              </div>
                              <div className="flex gap-3">
                                <span className="font-semibold text-slate-500">User:</span>
                                <span className="text-slate-700">{log.userId ?? '-'}</span>
                              </div>
                              <div className="flex gap-3">
                                <span className="font-semibold text-slate-500">Action:</span>
                                <span className="text-slate-700">{log.action}</span>
                              </div>
                              <div className="flex gap-3">
                                <span className="font-semibold text-slate-500">Resource:</span>
                                <span className="text-slate-700">{log.resourceType}:{log.resourceId}</span>
                              </div>
                              <div className="flex gap-3">
                                <span className="font-semibold text-slate-500">Workspace:</span>
                                <span className="text-slate-700">{log.workspaceId ?? '-'}</span>
                              </div>
                              <div className="flex gap-3">
                                <span className="font-semibold text-slate-500">Timestamp:</span>
                                <span className="text-slate-700">
                                  {formatDateTime(log.createdAt, 'en', 'UTC')}
                                </span>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
