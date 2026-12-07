import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { useI18n, formatErrorMessage } from '../../lib/i18n';
import { cdeValueLabel } from '../../lib/cdeLabels';
type Envelope = {
  id: string;
  provider: string;
  status: string;
  fileVersionId: string;
  signedAt: string | null;
  hasSignedEvidence: boolean;
  canDownloadEvidence: boolean;
  canVoid: boolean;
};
export function SigningPanel({ workspaceId }: { workspaceId: string }): JSX.Element {
  const { locale, t } = useI18n();
  const [items, setItems] = useState<Envelope[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const scope = useRef(workspaceId);
  scope.current = workspaceId;
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const voidLabel = t(locale, 'cde.voidSigningTransaction');
  const reasonLabel = t(locale, 'cde.reasonForVoiding');
  const load = useCallback(async () => {
    const { data } = await api.get(`/workspaces/${workspaceId}/esign`);
    if (scope.current === workspaceId) setItems(data);
  }, [workspaceId]);
  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      await load();
    } catch (err) {
      setError(formatErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    setItems([]);
    setError('');
    setReasons({});
    let active = true;
    load().catch((err) => {
      if (active) setError(formatErrorMessage(err, locale));
    });
    const timer = window.setInterval(() => {
      load().catch(() => undefined);
    }, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [load, locale]);
  return (
    <section className="space-y-3 border-t p-4">
      <div className="flex justify-between">
        <h3 className="font-semibold">{t(locale, 'cde.electronicSignatures')}</h3>
        <button disabled={busy} className="dms-button-secondary" onClick={() => act(load)}>
          {t(locale, 'common.refresh')}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {items.length === 0 && (
        <p className="text-sm text-slate-500">{t(locale, 'cde.noSigningTransactions')}</p>
      )}
      {items.map((item) => (
        <article key={item.id} className="space-y-2 rounded border p-3 text-sm">
          <p>
            {item.provider} · {cdeValueLabel(locale, item.status)}
            {item.signedAt ? ` · ${new Date(item.signedAt).toLocaleString(locale)}` : ''}
          </p>
          <p className="break-all font-mono text-xs">{item.fileVersionId}</p>
          {!['SIGNED', 'VOIDED', 'DECLINED'].includes(item.status) && (
            <button
              disabled={busy}
              className="dms-button-secondary"
              onClick={() =>
                act(() => api.post(`/workspaces/${workspaceId}/esign/${item.id}/reconcile`))
              }
            >
              {t(locale, 'cde.reconcileWithProvider')}
            </button>
          )}
          {item.canDownloadEvidence && item.hasSignedEvidence && (
            <button
              disabled={busy}
              className="dms-button-secondary"
              onClick={() =>
                act(async () => {
                  const { data } = await api.get(
                    `/workspaces/${workspaceId}/esign/${item.id}/evidence`,
                    { responseType: 'blob' },
                  );
                  const url = URL.createObjectURL(data);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `signed-${item.id}.pdf`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                })
              }
            >
              {t(locale, 'cde.downloadSignedEvidence')}
            </button>
          )}
          {item.canVoid && (
            <details>
              <summary>{voidLabel}</summary>
              <label className="block">
                {reasonLabel}
                <input
                  className="dms-input mt-1 w-full"
                  maxLength={1000}
                  value={reasons[item.id] ?? ''}
                  onChange={(event) =>
                    setReasons((current) => ({ ...current, [item.id]: event.target.value }))
                  }
                />
              </label>
              <button
                className="dms-button-secondary mt-2"
                disabled={busy || !reasons[item.id]?.trim()}
                onClick={() =>
                  act(() =>
                    api.post(`/workspaces/${workspaceId}/esign/${item.id}/void`, {
                      reason: reasons[item.id].trim(),
                    }),
                  )
                }
              >
                {voidLabel}
              </button>
            </details>
          )}
        </article>
      ))}
    </section>
  );
}
