import { useEffect, useState } from 'react';
import { useI18n } from '../../lib/i18n';
import { api } from '../../lib/api';
import { PresetPickerModal } from './PresetPickerModal';
import { useWorkspacePreset } from './usePresetApi';

export function WorkspacePresetSettings({
  workspaceId,
  workspaceName,
  canManage,
}: {
  workspaceId: string;
  workspaceName: string;
  canManage?: boolean;
}): JSX.Element {
  const { locale, t } = useI18n();
  const { preset, loading, reload } = useWorkspacePreset(workspaceId);
  const [fetchedCanManage, setFetchedCanManage] = useState(false);
  useEffect(() => {
    if (canManage !== undefined) return;
    let cancelled = false;
    setFetchedCanManage(false);
    void api
      .get(`/workspaces/${workspaceId}/permissions`)
      .then((response) => {
        const data = response.data?.data ?? response.data;
        if (!cancelled) setFetchedCanManage(data?.permissions?.can_manage_members === true);
      })
      .catch(() => {
        if (!cancelled) setFetchedCanManage(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, canManage]);
  const allowed = canManage ?? fetchedCanManage;
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const currentLabel = preset?.presetKey
    ? `${preset.presetKey} · v${preset.presetSemver}`
    : undefined;
  return (
    <section className="space-y-3 rounded-lg border border-slate-200 p-4">
      <h4 className="text-sm font-semibold text-slate-900">{t(locale, 'presetUi.settingsTitle')}</h4>
      <p className="text-sm text-slate-600">
        {loading
          ? t(locale, 'common.loading')
          : (currentLabel ?? t(locale, preset ? 'presetUi.unbound' : 'presetUi.loadFailed'))}
      </p>
      <p className="text-xs text-slate-500">
        {t(locale, 'presetUi.reapplyHint')}
      </p>
      {!allowed && (
        <p className="text-xs text-amber-700">{t(locale, 'presetUi.manageRequired')}</p>
      )}
      <button
        type="button"
        className="dms-button-secondary"
        disabled={!allowed || loading || !preset}
        onClick={() => {
          setMessage(null);
          setOpen(true);
        }}
        data-testid="workspace-apply-preset"
      >
        {t(locale, 'presetUi.applyAgain')}
      </button>
      {!loading && !preset && (
        <button type="button" className="dms-link-button" onClick={() => void reload()}>
          {t(locale, 'presetUi.retry')}
        </button>
      )}
      {message && (
        <p role="status" className="text-sm text-emerald-700">
          {message}
        </p>
      )}
      {open && allowed && (
        <PresetPickerModal
          workspaceId={workspaceId}
          workspaceName={workspaceName}
          currentPresetLabel={currentLabel}
          onClose={() => setOpen(false)}
          onBound={(next) => {
            setMessage(t(locale, 'presetUi.applied', next.name, next.semver, workspaceName));
          }}
        />
      )}
    </section>
  );
}
