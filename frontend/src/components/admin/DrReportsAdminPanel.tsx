import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/i18n';
import { formatBytes } from '../../AppShared';
import type { DrReport } from '../../lib/types';
import { RefreshIcon } from '../icons';
import { ReconciliationPanel } from './ReconciliationPanel';

function unwrap<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) return (payload as { data: T }).data;
  return payload as T;
}

export function DrReportsAdminPanel({
  onLoading,
  onError,
}: {
  onLoading: (loading: boolean) => void;
  onError: (error: string | null) => void;
}): JSX.Element {
  const [reports, setReports] = useState<DrReport[]>([]);
  const [reportsDir, setReportsDir] = useState('');
  const [loading, setLoading] = useState(true);
  const [operations, setOperations] = useState<{ cleanup: { id: string; status: string; area: string; attempts: number }[]; mail: { id: string; status: string; attempts: number }[]; quota: { id: string; recorded_bytes: string; version_bytes: string }[] } | null>(null);
  const onLoadingRef = useRef(onLoading);
  const onErrorRef = useRef(onError);
  onLoadingRef.current = onLoading;
  onErrorRef.current = onError;
  const load = useCallback(async () => {
    setLoading(true);
    onLoadingRef.current(true);
    onErrorRef.current(null);
    try {
      const [response, operationResponse] = await Promise.all([api.get('/admin/dr-reports'), api.get('/admin/operations')]);
      setOperations(operationResponse.data);
      const data = unwrap<{ reportsDir?: string; items?: DrReport[] }>(response.data);
      setReportsDir(data.reportsDir ?? '');
      setReports(Array.isArray(data.items) ? data.items : []);
    } catch (error) {
      onErrorRef.current(error instanceof Error ? error.message : 'Failed to load DR reports.');
    } finally {
      setLoading(false);
      onLoadingRef.current(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (loading && reports.length === 0) return <></>;
  return (
    <section className="p-4">
      <ReconciliationPanel />
      {operations && <section className="mb-4 space-y-3 rounded border p-3"><h3 className="font-semibold">Operations &amp; reconciliation</h3><p className="text-sm">Pending cleanup: {operations.cleanup.length} · Pending email: {operations.mail.length} · Quota differences: {operations.quota.length}</p>{[...operations.cleanup.map(item=>({...item,kind:'cleanup'})),...operations.mail.map(item=>({...item,kind:'mail'}))].map(item=><div key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-xs"><span>{item.kind} · {item.status} · {item.attempts} · {item.id}</span><button className="dms-button-secondary" onClick={async()=>{try{await api.post(`/admin/operations/${item.kind}/${item.id}/retry`);await load();}catch(error){onErrorRef.current(error instanceof Error?error.message:String(error));}}}>Retry</button></div>)}{operations.quota.length>0&&<pre className="max-h-48 overflow-auto text-xs">{JSON.stringify(operations.quota,null,2)}</pre>}</section>}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Disaster recovery</p>
          <h3 className="mt-1 text-lg font-semibold text-slate-950">DR drill reports</h3>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">Reports produced by PITR and MinIO restore drills.</p>
          {reportsDir && <p className="mt-1 text-xs text-slate-500">{reportsDir}</p>}
        </div>
        <button type="button" className="dms-button-secondary" onClick={() => void load()}><RefreshIcon size={14} /> Refresh reports</button>
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {reports.length === 0 ? <div className="dms-state-card p-4 text-sm text-slate-500">No JSON DR reports found.</div> : reports.map((report) => (
          <div key={report.name} className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{report.name}</p><p className="mt-1 text-xs text-slate-500">{formatDateTime(report.updatedAt, 'en', 'UTC')} · {formatBytes(report.sizeBytes)}</p></div>
              <span className="rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-100">{String(report.content?.status ?? 'reported')}</span>
            </div>
            <pre className="mt-3 max-h-56 overflow-auto rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">{JSON.stringify(report.content ?? {}, null, 2)}</pre>
          </div>
        ))}
      </div>
    </section>
  );
}
