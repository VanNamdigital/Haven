import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import type { Workspace } from '../lib/types';
import { formatBytes } from '../AppShared';
import { formatErrorMessage, useI18n } from '../lib/i18n';
import { useToast } from './AppFeedback';

const GIB = 1024 ** 3;

type QuotaOverview = {
  storageQuotaBytes?: string;
  quotaBytes?: string;
  allocatedWorkspaceQuotaBytes?: string;
  ownedWorkspaces?: Array<{ id: string; quotaLimitBytes: string | null }>;
};

export function WorkspaceQuotaEditor({
  workspace,
  currentUserId,
  isSuperAdmin,
  onSaved,
}: {
  workspace: Workspace;
  currentUserId: string;
  isSuperAdmin: boolean;
  onSaved: () => void;
}): JSX.Element {
  const { locale, t } = useI18n();
  const { showToast } = useToast();
  const [overview, setOverview] = useState<QuotaOverview | null>(null);
  const [quotaGb, setQuotaGb] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const ownerId = workspace.createdBy ?? workspace.owner?.id ?? '';
  const canEdit = isSuperAdmin || (Boolean(currentUserId) && ownerId === currentUserId);
  const usedBytes = Number(workspace.storageUsedBytes ?? workspace.storage_used_bytes ?? 0);
  const accountQuotaBytes = Number(overview?.storageQuotaBytes ?? overview?.quotaBytes ?? workspace.accountStorageQuotaBytes ?? workspace.account_storage_quota_bytes ?? workspace.storageQuotaBytes);
  const allocatedBytes = Number(overview?.allocatedWorkspaceQuotaBytes ?? 0);
  const workspaceQuotaBytes = Number(workspace.quotaLimitBytes ?? workspace.quota_limit_bytes ?? 0);
  const otherAllocated = Math.max(0, allocatedBytes - workspaceQuotaBytes);
  const maxAvailableBytes = Math.max(0, accountQuotaBytes - otherAllocated);
  const enteredBytes = useMemo(() => Math.round(Number(quotaGb) * GIB), [quotaGb]);
  const invalid = !Number.isFinite(enteredBytes) || enteredBytes < usedBytes || enteredBytes > maxAvailableBytes;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    const request = isSuperAdmin && ownerId
      ? api.get(`/admin/quotas/users/${ownerId}`)
      : api.get('/storage-pools/mine');
    request.then((response) => {
      if (cancelled) return;
      const data = (response.data?.data ?? response.data) as QuotaOverview;
      setOverview(data);
      const currentQuota = Number(workspace.quotaLimitBytes ?? workspace.quota_limit_bytes ?? 0);
      const totalQuota = Number(data.allocatedWorkspaceQuotaBytes ?? data.ownedWorkspaces?.reduce((sum, item) => sum + Number(item.quotaLimitBytes ?? 0), 0) ?? 0);
      const nextMax = Math.max(0, Number(data.storageQuotaBytes ?? data.quotaBytes ?? workspace.accountStorageQuotaBytes ?? workspace.storageQuotaBytes) - Math.max(0, totalQuota - currentQuota));
      setQuotaGb(String((currentQuota || nextMax) / GIB));
    }).catch((error: unknown) => {
      if (!cancelled) setLoadError(formatErrorMessage(error, locale));
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [isSuperAdmin, ownerId, workspace.accountStorageQuotaBytes, workspace.createdBy, workspace.quotaLimitBytes, workspace.quota_limit_bytes, workspace.storageQuotaBytes, workspace.id, workspace.owner?.id, locale]);

  const save = async (): Promise<void> => {
    if (!canEdit || invalid || saving) return;
    setSaving(true);
    try {
      await api.patch(`/workspaces/${workspace.id}/quota`, { quotaLimitBytes: enteredBytes });
      showToast({ tone: 'success', title: t(locale, 'quota.updated') });
      onSaved();
    } catch (error) {
      showToast({
        tone: 'error',
        title: t(locale, 'quota.updateFailed'),
        message: formatErrorMessage(error, locale),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="dms-panel-muted p-4" aria-labelledby="workspace-quota-heading">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="workspace-quota-heading" className="text-sm font-semibold text-slate-950">
            {t(locale, 'quota.workspaceQuota')}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            {t(locale, 'quota.used')} {formatBytes(usedBytes)} · {t(locale, 'quota.account')} {formatBytes(accountQuotaBytes)}
          </p>
        </div>
        {canEdit && (
          <span className="rounded-full bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-800">
            {t(locale, 'quota.max')} {formatBytes(maxAvailableBytes)}
          </span>
        )}
      </div>
      {loading ? (
        <p className="mt-3 text-xs text-slate-500" role="status">
          {t(locale, 'quota.loading')}
        </p>
      ) : loadError ? (
        <p className="mt-3 text-xs text-red-700" role="alert">{loadError}</p>
      ) : (
        <>
          <label className="mt-3 block text-xs font-semibold text-slate-600">
            {t(locale, 'quota.limitGb')}
            <input
              type="number"
              min={usedBytes / GIB}
              max={maxAvailableBytes / GIB}
              step="any"
              value={quotaGb}
              disabled={!canEdit}
              title={!canEdit ? t(locale, 'quota.permissionNotice') : undefined}
              onChange={(event) => setQuotaGb(event.currentTarget.value)}
              aria-invalid={canEdit && invalid}
              className={`dms-focus mt-1 h-10 w-full rounded-md border px-3 text-sm font-normal text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-70 ${
                canEdit && invalid ? 'border-red-400 bg-red-50' : 'border-slate-200 bg-white'
              }`}
            />
          </label>
          {!canEdit && (
            <p className="mt-2 text-xs text-amber-800">
              {t(locale, 'quota.permissionNotice')}
            </p>
          )}
          {canEdit && invalid && (
            <p className="mt-2 text-xs text-red-700" role="alert">
              {t(locale, 'quota.rangeError', formatBytes(usedBytes), formatBytes(maxAvailableBytes))}
            </p>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving || invalid}
              className="dms-button-secondary mt-3 h-9 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? '…' : t(locale, 'common.save')}
            </button>
          )}
        </>
      )}
    </section>
  );
}
