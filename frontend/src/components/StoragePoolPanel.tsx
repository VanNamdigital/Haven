import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { asFileList, formatBytes, unwrapPayload } from '../AppShared';
import { RefreshIcon, InboxIcon } from './icons';

type StoragePool = {
  id: string;
  ownerUserId: string;
  poolType: string;
  quotaBytes: string;
  usedBytes: string;
  createdAt: string;
  updatedAt: string;
};

export function StoragePoolPanel({
  currentWorkspaceId,
}: {
  currentWorkspaceId: string | null;
}): JSX.Element {
  const [pools, setPools] = useState<StoragePool[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPools = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get('/storage-pools');
      const payload = unwrapPayload<unknown>(response.data);
      setPools(asFileList(payload) as unknown as StoragePool[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load storage pools.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPools();
  }, [currentWorkspaceId]);

  const usagePercent = (used: string, quota: string): number => {
    const u = Number(used);
    const q = Number(quota);
    if (!q || !Number.isFinite(q)) return 0;
    return Math.min(100, Math.round((u / q) * 100));
  };

  if (loading) {
    return (
      <div className="space-y-3 p-4" role="status">
        <div className="dms-skeleton h-10 w-2/3" />
        <div className="dms-skeleton h-16 w-full" />
        <div className="dms-skeleton h-16 w-full" />
        <div className="dms-skeleton h-16 w-5/6" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="m-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        <p className="font-semibold">Could not load storage pools</p>
        <p className="mt-0.5 text-red-600">{error}</p>
      </div>
    );
  }

  if (pools.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="dms-state-card dms-panel-muted text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-white text-slate-400 ring-1 ring-slate-200">
            <InboxIcon size={22} />
          </div>
          <p className="text-sm font-semibold text-slate-950">No storage pools found</p>
          <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">
            Storage pools are created automatically when users upload files. Contact an admin to configure pool settings.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {pools.length} pool{pools.length === 1 ? '' : 's'}
        </p>
        <button type="button" onClick={loadPools} className="dms-button-secondary h-8">
          <RefreshIcon size={13} />
          Refresh
        </button>
      </div>
      <ul className="space-y-3 overflow-auto p-4">
        {pools.map((pool) => {
          const pct = usagePercent(pool.usedBytes, pool.quotaBytes);
          return (
            <li key={pool.id} className="dms-panel-muted p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-950">
                    {pool.poolType === 'personal' ? 'Personal Pool' : pool.poolType}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">Owner: {pool.ownerUserId}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {formatBytes(pool.usedBytes)} of {formatBytes(pool.quotaBytes)} used
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      pct >= 90
                        ? 'bg-red-50 text-red-700'
                        : pct >= 70
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {pct}%
                  </span>
                </div>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full transition-all ${
                    pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
