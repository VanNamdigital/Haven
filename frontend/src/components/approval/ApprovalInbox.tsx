import { t, useI18n } from '../../lib/i18n';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { ApprovalStepCard, type ApprovalStepItem } from './ApprovalStepCard';
import { useCapabilityContext } from '../../capabilities/CapabilityContext';
import { isCapabilityReadable, isCapabilityWritable } from '../../capabilities/capabilityTypes';

export function ApprovalInbox({
  currentUserId,
  workspaceId,
  onChanged,
}: {
  currentUserId?: string;
  workspaceId?: string;
  onChanged?: () => void;
}): JSX.Element {
  const { locale } = useI18n();
  const [items, setItems] = useState<ApprovalStepItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const capabilities = useCapabilityContext();
  const sameWorkspace = !workspaceId || capabilities.workspaceId === workspaceId;
  const canRead = sameWorkspace && isCapabilityReadable(capabilities.capabilities, 'workflow') && isCapabilityReadable(capabilities.capabilities, 'approval');
  const canWrite = sameWorkspace && isCapabilityWritable(capabilities.capabilities, 'workflow') && isCapabilityWritable(capabilities.capabilities, 'approval');

  const load = useCallback(async () => {
    if (!canRead) { setItems([]); setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/approvals/inbox', { params: workspaceId ? { workspaceId } : undefined });
      const payload = res.data?.data ?? res.data;
      setItems(payload?.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'cde.failedToLoadApprovalInbox'));
    } finally {
      setLoading(false);
    }
  }, [canRead, workspaceId, locale]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  return (
    <section className="mx-4 space-y-3 rounded-lg border border-slate-200 bg-white p-4" data-testid="approval-inbox">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">{t(locale, 'cde.presetApprovals')}</h2>
        <button type="button" className="dms-link-button" disabled={loading || !canRead} onClick={() => void load()}>
          {t(locale, 'common.refresh')}
        </button>
      </div>
      {loading && <p className="text-sm text-slate-500">{t(locale, 'common.loading')}</p>}
      {!canRead && <p className="text-sm text-slate-500">{t(locale, 'cde.presetApprovalIsNotEnabledForThisWorkspace')}</p>}
      {canRead && !canWrite && <p className="text-sm text-slate-500">{t(locale, 'cde.approvalStepsAreReadonly')}</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {canRead && !loading && !error && items.length === 0 && (
        <p className="text-sm text-slate-500">{t(locale, 'cde.noApprovalStepsAreWaitingForYou')}</p>
      )}
      <div className="space-y-2">
        {items.map((item) => (
          <ApprovalStepCard
            key={item.id}
            step={item}
            currentUserId={currentUserId}
            canWrite={canWrite}
            onDecided={() => {
              load().catch(() => undefined);
              onChanged?.();
            }}
          />
        ))}
      </div>
    </section>
  );
}
