import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/i18n';
import {
  AlertTriangleIcon,
  CheckIcon,
  ClockIcon,
  RefreshIcon,
  ShieldIcon,
  TrashIcon,
} from '../icons';

function unwrap<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

type QuarantinedFile = {
  id: string;
  name?: string;
  fileName?: string;
  file_name?: string;
  uploaderId?: string;
  uploader_id?: string;
  uploaderName?: string;
  uploader_name?: string;
  workspaceId?: string;
  workspace_id?: string;
  workspaceName?: string;
  workspace_name?: string;
  scannedAt?: string;
  scanned_at?: string;
  scanDate?: string;
  scan_date?: string;
  reason?: string;
  scanResult?: string;
  scan_result?: string;
};

type AvStats = {
  cleanFiles?: number;
  infectedFiles?: number;
  pendingFiles?: number;
  totalScanned?: number;
  total_scanned?: number;
  cleanCount?: number;
  clean_count?: number;
  infectedCount?: number;
  infected_count?: number;
  pendingCount?: number;
  pending_count?: number;
};

type ScanTransfer = { id: string; fileId: string; versionId: string; targetArea: string; targetKey: string; status: string; attempts: number; lastError: string | null; targetPurgedAt: string | null };

type Dialogs = {
  prompt: (options: {
    title: string;
    description?: string;
    submitLabel?: string;
    fields: Array<
      | { name: string; label: string; defaultValue?: string; placeholder?: string; required?: boolean; type?: 'text' | 'email' | 'password' | 'number' | 'textarea' }
      | { name: string; label: string; defaultValue?: string; required?: boolean; type: 'select'; options: Array<{ value: string; label: string }> }
    >;
  }) => Promise<Record<string, string> | null>;
  confirm: (options: {
    title: string;
    description?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    destructive?: boolean;
  }) => Promise<boolean>;
};

export function AntivirusAdminPanel({
  dialog,
  showToast,
  onLoading,
  onError,
}: {
  dialog: Dialogs;
  showToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; message?: string }) => void;
  onLoading: (loading: boolean) => void;
  onError: (error: string | null) => void;
}): JSX.Element {
  const [files, setFiles] = useState<QuarantinedFile[]>([]);
  const [stats, setStats] = useState<AvStats | null>(null);
  const [transfers, setTransfers] = useState<ScanTransfer[]>([]);
  const [loading, setLoading] = useState(true);
  const onLoadingRef = useRef(onLoading);
  const onErrorRef = useRef(onError);
  onLoadingRef.current = onLoading;
  onErrorRef.current = onError;

  const loadData = useCallback(async () => {
    setLoading(true);
    onLoadingRef.current(true);
    onErrorRef.current(null);
    try {
      const [quarantineResponse, statsResponse, transfersResponse] = await Promise.all([
        api.get('/admin/antivirus/quarantine', { params: { limit: 100 } }),
        api.get('/admin/antivirus/stats'),
        api.get('/admin/antivirus/storage-transfers'),
      ]);
      const q = unwrap<QuarantinedFile[] | { items: QuarantinedFile[] }>(quarantineResponse.data);
      const s = unwrap<AvStats>(statsResponse.data);
      setFiles(Array.isArray(q) ? q : q.items ?? []);
      setStats(s);
      setTransfers(unwrap<ScanTransfer[]>(transfersResponse.data));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load antivirus data.';
      onErrorRef.current(message);
    } finally {
      setLoading(false);
      onLoadingRef.current(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const rescanFile = useCallback(
    async (fileId: string) => {
      try {
        await api.post(`/admin/antivirus/rescan/${fileId}`);
        showToast({ tone: 'success', title: 'Rescan triggered', message: `File ${fileId}` });
        await loadData();
      } catch (err) {
        showToast({
          tone: 'error',
          title: 'Rescan failed',
          message: err instanceof Error ? err.message : 'Failed to trigger rescan.',
        });
      }
    },
    [showToast, loadData],
  );

  const deleteFile = useCallback(
    async (file: QuarantinedFile) => {
      const name = file.name ?? file.fileName ?? file.file_name ?? file.id;
      const confirmed = await dialog.confirm({
        title: 'Delete permanently',
        description: `Permanently delete ${name}? This cannot be undone.`,
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (!confirmed) return;
      try {
        const response = await api.delete(`/admin/antivirus/quarantine/${file.id}`);
        const result = unwrap<{ pending?: boolean; message?: string }>(response.data);
        showToast({ tone: 'success', title: result.pending ? 'Deletion queued' : 'File deleted', message: result.pending ? result.message ?? name : name });
        await loadData();
      } catch (err) {
        showToast({
          tone: 'error',
          title: 'Delete failed',
          message: err instanceof Error ? err.message : 'Failed to delete file.',
        });
      }
    },
    [dialog, showToast, loadData],
  );

  const getFileName = (file: QuarantinedFile): string => {
    return file.name ?? file.fileName ?? file.file_name ?? file.id;
  };

  const getUploader = (file: QuarantinedFile): string => {
    return file.uploaderName ?? file.uploader_name ?? file.uploaderId ?? file.uploader_id ?? '-';
  };

  const getWorkspace = (file: QuarantinedFile): string => {
    return file.workspaceName ?? file.workspace_name ?? file.workspaceId ?? file.workspace_id ?? '-';
  };

  const getScanDate = (file: QuarantinedFile): string => {
    const date = file.scannedAt ?? file.scanned_at ?? file.scanDate ?? file.scan_date;
    return date ? formatDateTime(date, 'en', 'UTC') : '-';
  };

  const getReason = (file: QuarantinedFile): string => {
    return file.reason ?? file.scanResult ?? file.scan_result ?? 'Infected';
  };

  if (loading) return <></>;

  return (
    <div className="p-4 space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="font-semibold">Scan storage transfers</h3>
        <p className="mb-3 text-sm text-slate-500">Latest 100 transfers. Pending cleanup retries automatically; retained quarantine destinations remain tracked for reconciliation.</p>
        {transfers.length === 0 ? <p className="text-sm text-slate-500">No transfers recorded.</p> : <ul className="space-y-2">{transfers.map(transfer => <li key={transfer.id} className="rounded border p-2 text-xs">
          <p className="font-medium">{transfer.status} · {transfer.targetArea} · Retry {transfer.attempts}</p>
          <p className="break-all">File {transfer.fileId} · Version {transfer.versionId}</p>
          <p className="break-all font-mono">{transfer.targetKey}</p>
          {transfer.lastError && <p className="text-amber-700">{transfer.lastError}</p>}
          {transfer.status === 'PREPARED' && <button className="dms-button-secondary mt-2" onClick={() => { void api.post(`/admin/operations/scan/${transfer.id}/retry`).then(loadData).catch(err => onErrorRef.current(String(err.message))); }}>Retry failed scan</button>}
          {transfer.targetPurgedAt ? <p>Candidate purged</p> : transfer.status === 'CLEANED' && transfer.targetArea === 'quarantine' && <button className="dms-button-secondary mt-2" onClick={async () => { if (!await dialog.confirm({ title: 'Purge retained scan candidate?', description: 'The server checks active version references, legal hold and cleanup ownership before deleting this candidate.', destructive: true })) return; try { await api.post(`/admin/operations/quarantine-candidates/${transfer.id}/purge`); await loadData(); } catch (err) { onErrorRef.current(err instanceof Error ? err.message : String(err)); } }}>Purge unreferenced candidate</button>}
        </li>)}</ul>}
      </section>
      {stats && (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Antivirus stats</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <div className="flex items-center gap-2">
                <ShieldIcon size={14} className="text-sky-600" />
                <p className="text-xs font-medium text-slate-500">Total Scanned</p>
              </div>
              <p className="mt-1 text-lg font-semibold text-slate-950">
                {stats.totalScanned ?? stats.total_scanned ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <div className="flex items-center gap-2">
                <CheckIcon size={14} className="text-emerald-600" />
                <p className="text-xs font-medium text-slate-500">Clean</p>
              </div>
              <p className="mt-1 text-lg font-semibold text-slate-950">
                {stats.cleanFiles ?? stats.cleanCount ?? stats.clean_count ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <div className="flex items-center gap-2">
                <AlertTriangleIcon size={14} className="text-red-600" />
                <p className="text-xs font-medium text-slate-500">Infected</p>
              </div>
              <p className="mt-1 text-lg font-semibold text-slate-950">
                {stats.infectedFiles ?? stats.infectedCount ?? stats.infected_count ?? 0}
              </p>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <div className="flex items-center gap-2">
                <ClockIcon size={14} className="text-amber-600" />
                <p className="text-xs font-medium text-slate-500">Pending</p>
              </div>
              <p className="mt-1 text-lg font-semibold text-slate-950">
                {stats.pendingFiles ?? stats.pendingCount ?? stats.pending_count ?? 0}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Quarantined files</p>
            <p className="mt-0.5 text-sm text-slate-500">
              {files.length} file{files.length !== 1 ? 's' : ''} in quarantine
            </p>
          </div>
          <button
            type="button"
            className="dms-button-secondary h-9"
            onClick={() => void loadData()}
          >
            <RefreshIcon size={14} />
            Refresh
          </button>
        </div>

        {files.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-8 text-slate-500">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
              <ShieldIcon size={22} />
            </div>
            <p className="text-sm font-semibold text-slate-950">No quarantined files</p>
            <p className="mt-1 text-sm text-slate-500">All clear.</p>
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="min-w-[800px] w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Filename</th>
                  <th className="px-4 py-3 font-semibold">Uploader</th>
                  <th className="px-4 py-3 font-semibold">Workspace</th>
                  <th className="px-4 py-3 font-semibold">Scan Date</th>
                  <th className="px-4 py-3 font-semibold">Reason</th>
                  <th className="px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {files.map((file) => (
                  <tr key={file.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="truncate text-sm font-medium text-slate-900 max-w-[200px]">
                        {getFileName(file)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{getUploader(file)}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{getWorkspace(file)}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{getScanDate(file)}</td>
                    <td className="px-4 py-3 text-xs">
                      <span className="rounded-full bg-red-50 px-2 py-0.5 font-medium text-red-700 ring-1 ring-red-100">
                        {getReason(file)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className="dms-button-secondary px-2 py-1 text-xs"
                          onClick={() => void rescanFile(file.id)}
                        >
                          Rescan
                        </button>
                        <button
                          type="button"
                          className="px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-md transition-colors"
                          onClick={() => void deleteFile(file)}
                        >
                          <TrashIcon size={12} className="inline mr-1" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
