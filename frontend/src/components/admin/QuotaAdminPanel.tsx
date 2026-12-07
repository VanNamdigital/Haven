import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { formatBytes } from '../../AppShared';
import { formatErrorMessage, useI18n } from '../../lib/i18n';
import type { Workspace } from '../../lib/types';
import {
  SearchIcon,
} from '../icons';

function unwrap<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

type SystemStats = {
  totalStorageBytes?: string;
  usedStorageBytes?: string;
  userCount?: number;
  workspaceCount?: number;
};

export function QuotaAdminPanel({
  showToast,
  onLoading,
  onError,
}: {
  showToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; message?: string }) => void;
  onLoading: (loading: boolean) => void;
  onError: (error: string | null) => void;
}): JSX.Element {
  const { locale, t } = useI18n();
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [defaultUserGb, setDefaultUserGb] = useState<string>('');
  const [defaultWsGb, setDefaultWsGb] = useState<string>('');
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [userQuotaSearch, setUserQuotaSearch] = useState('');
  const [userQuotaData, setUserQuotaData] = useState<Record<string, unknown> | null>(null);
  const [userQuotaLoading, setUserQuotaLoading] = useState(false);
  const [wsQuotaSearch, setWsQuotaSearch] = useState('');
  const [wsQuotaData, setWsQuotaData] = useState<Record<string, unknown> | null>(null);
  const [wsQuotaLoading, setWsQuotaLoading] = useState(false);
  const onLoadingRef = useRef(onLoading);
  const onErrorRef = useRef(onError);
  onLoadingRef.current = onLoading;
  onErrorRef.current = onError;

  const loadSystemData = useCallback(async () => {
    setLoading(true);
    onLoadingRef.current(true);
    onErrorRef.current(null);
    try {
      const [statsResponse, defaultsResponse] = await Promise.all([
        api.get('/admin/quotas/system'),
        api.get('/admin/quotas/defaults'),
      ]);
      const s = unwrap<SystemStats>(statsResponse.data);
      const d = unwrap<Record<string, string | undefined>>(defaultsResponse.data);
      setStats(s);
      const uGb = d?.defaultUserQuotaBytes
        ? Math.round(Number(d.defaultUserQuotaBytes) / (1024 * 1024 * 1024))
        : 5;
      const wGb = d?.defaultWorkspaceQuotaBytes
        ? Math.round(Number(d.defaultWorkspaceQuotaBytes) / (1024 * 1024 * 1024))
        : 10;
      setDefaultUserGb(String(uGb));
      setDefaultWsGb(String(wGb));
    } catch (err) {
      const message = formatErrorMessage(err, locale);
      onErrorRef.current(message);
    } finally {
      setLoading(false);
      onLoadingRef.current(false);
    }
  }, [locale]);

  useEffect(() => {
    void loadSystemData();
  }, [loadSystemData]);

  const saveDefaults = useCallback(async () => {
    const uGb = Number(defaultUserGb);
    const wGb = Number(defaultWsGb);
    if (!Number.isFinite(uGb) || uGb <= 0 || !Number.isFinite(wGb) || wGb <= 0) {
      showToast({ tone: 'error', title: t(locale, 'quota.updateFailed') });
      return;
    }
    setSavingDefaults(true);
    try {
      await api.patch('/admin/quotas/defaults', {
        defaultUserQuotaBytes: Math.round(uGb * 1024 * 1024 * 1024),
        defaultWorkspaceQuotaBytes: Math.round(wGb * 1024 * 1024 * 1024),
      });
      showToast({ tone: 'success', title: t(locale, 'quota.defaultsSaved') });
      await loadSystemData();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'quota.updateFailed'),
        message: formatErrorMessage(err, locale),
      });
    } finally {
      setSavingDefaults(false);
    }
  }, [defaultUserGb, defaultWsGb, showToast, loadSystemData, locale, t]);

  const searchUserQuota = useCallback(async () => {
    if (!userQuotaSearch.trim()) return;
    setUserQuotaLoading(true);
    try {
      const response = await api.get('/admin/users', {
        params: { search: userQuotaSearch, limit: 5 },
      });
      const users = unwrap<Array<{ id: string; name: string; email: string }>>(response.data);
      if (Array.isArray(users) && users.length > 0) {
        const quotaResponse = await api.get(`/admin/quotas/users/${users[0].id}`);
        setUserQuotaData(unwrap<Record<string, unknown>>(quotaResponse.data));
      } else {
        setUserQuotaData(null);
      }
    } catch (err) {
      setUserQuotaData(null);
      showToast({
        tone: 'error',
        title: 'Search failed',
        message: err instanceof Error ? err.message : 'Failed to search user quota.',
      });
    } finally {
      setUserQuotaLoading(false);
    }
  }, [userQuotaSearch, showToast]);

  const searchWorkspaceQuota = useCallback(async () => {
    if (!wsQuotaSearch.trim()) return;
    setWsQuotaLoading(true);
    try {
      const response = await api.get('/admin/workspaces', {
        params: { search: wsQuotaSearch, limit: 5 },
      });
      const workspaces = unwrap<Workspace[]>(response.data);
      if (Array.isArray(workspaces) && workspaces.length > 0) {
        const quotaResponse = await api.get(`/admin/quotas/workspaces/${workspaces[0].id}`);
        setWsQuotaData(unwrap<Record<string, unknown>>(quotaResponse.data));
      } else {
        setWsQuotaData(null);
      }
    } catch (err) {
      setWsQuotaData(null);
      showToast({
        tone: 'error',
        title: 'Search failed',
        message: err instanceof Error ? err.message : 'Failed to search workspace quota.',
      });
    } finally {
      setWsQuotaLoading(false);
    }
  }, [wsQuotaSearch, showToast]);

  const storagePercent = (used: string, quota: string): number => {
    const u = Number(used ?? 0);
    const q = Number(quota ?? 0);
    if (!Number.isFinite(u) || !Number.isFinite(q) || q <= 0) return 0;
    return Math.min(100, Math.round((u / q) * 100));
  };

  if (loading) return <></>;

  return (
    <div className="p-4 space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'admin.quotas.systemOverview')}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-500">{t(locale, 'admin.quotas.totalStorage')}</p>
            <p className="mt-1 text-lg font-semibold text-slate-950">
              {formatBytes(stats?.totalStorageBytes)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-500">{t(locale, 'admin.quotas.usedStorage')}</p>
            <p className="mt-1 text-lg font-semibold text-slate-950">
              {formatBytes(stats?.usedStorageBytes)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-500">{t(locale, 'admin.quotas.userCount')}</p>
            <p className="mt-1 text-lg font-semibold text-slate-950">{stats?.userCount ?? '-'}</p>
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-500">{t(locale, 'admin.quotas.workspaceCount')}</p>
            <p className="mt-1 text-lg font-semibold text-slate-950">{stats?.workspaceCount ?? '-'}</p>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'admin.quotas.defaultsTitle')}</p>
          <button
            type="button"
            className="dms-button-primary h-8 text-xs"
            disabled={savingDefaults}
            onClick={() => void saveDefaults()}
          >
            {savingDefaults ? '…' : t(locale, 'common.save')}
          </button>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-slate-700">{t(locale, 'admin.quotas.defaultUserQuota')} (GB)</span>
            <input
              type="number"
              min={1}
              value={defaultUserGb}
              onChange={(e) => setDefaultUserGb(e.target.value)}
              className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">{t(locale, 'admin.quotas.defaultWorkspaceQuota')} (GB)</span>
            <input
              type="number"
              min={1}
              value={defaultWsGb}
              onChange={(e) => setDefaultWsGb(e.target.value)}
              className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            />
          </label>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'admin.quotas.perUserTitle')}</p>
          <div className="mt-3 flex gap-2">
            <label className="relative flex-1">
              <SearchIcon size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={userQuotaSearch}
                onChange={(e) => setUserQuotaSearch(e.target.value)}
                placeholder={t(locale, 'admin.quotas.searchUser')}
                className="dms-focus h-9 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void searchUserQuota();
                }}
              />
            </label>
            <button
              type="button"
              className="dms-button-secondary h-9 text-xs"
              disabled={userQuotaLoading}
              onClick={() => void searchUserQuota()}
            >
              {userQuotaLoading ? '…' : t(locale, 'common.search')}
            </button>
          </div>
          {userQuotaData ? (
            <div className="mt-4 space-y-3">
              <Metric label={t(locale, 'admin.audit.user')} value={String(userQuotaData.name ?? userQuotaData.email ?? '-')} />
              <Metric label={t(locale, 'admin.quotas.quota')} value={formatBytes(String(userQuotaData.storageQuotaBytes ?? '0'))} />
              <Metric label={t(locale, 'admin.quotas.usage')} value={formatBytes(String(userQuotaData.storageUsedBytes ?? '0'))} />
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-sky-700"
                  style={{
                    width: `${storagePercent(
                      String(userQuotaData.storageUsedBytes ?? '0'),
                      String(userQuotaData.storageQuotaBytes ?? '0'),
                    )}%`,
                  }}
                />
              </div>
            </div>
          ) : userQuotaSearch && !userQuotaLoading ? (
            <p className="mt-4 text-sm text-slate-500">{t(locale, 'admin.quotas.noUserQuota')}</p>
          ) : (
            <p className="mt-4 text-sm text-slate-500">{t(locale, 'admin.quotas.searchUser')}</p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'admin.quotas.perWorkspaceTitle')}</p>
          <div className="mt-3 flex gap-2">
            <label className="relative flex-1">
              <SearchIcon size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={wsQuotaSearch}
                onChange={(e) => setWsQuotaSearch(e.target.value)}
                placeholder={t(locale, 'admin.quotas.searchWorkspace')}
                className="dms-focus h-9 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void searchWorkspaceQuota();
                }}
              />
            </label>
            <button
              type="button"
              className="dms-button-secondary h-9 text-xs"
              disabled={wsQuotaLoading}
              onClick={() => void searchWorkspaceQuota()}
            >
              {wsQuotaLoading ? '…' : t(locale, 'common.search')}
            </button>
          </div>
          {wsQuotaData ? (
            <div className="mt-4 space-y-3">
              <Metric label={t(locale, 'admin.audit.workspace')} value={String(wsQuotaData.name ?? '-')} />
              <Metric label={t(locale, 'admin.quotas.quota')} value={formatBytes(String(wsQuotaData.storageQuotaBytes ?? '0'))} />
              <Metric label={t(locale, 'admin.quotas.usage')} value={formatBytes(String(wsQuotaData.storageUsedBytes ?? '0'))} />
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-sky-700"
                  style={{
                    width: `${storagePercent(
                      String(wsQuotaData.storageUsedBytes ?? '0'),
                      String(wsQuotaData.storageQuotaBytes ?? '0'),
                    )}%`,
                  }}
                />
              </div>
            </div>
          ) : wsQuotaSearch && !wsQuotaLoading ? (
            <p className="mt-4 text-sm text-slate-500">{t(locale, 'admin.quotas.noWorkspaceQuota')}</p>
          ) : (
            <p className="mt-4 text-sm text-slate-500">{t(locale, 'admin.quotas.searchWorkspace')}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold text-slate-950">{value}</p>
    </div>
  );
}
