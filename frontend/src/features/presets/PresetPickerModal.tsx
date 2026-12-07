import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { formatErrorMessage, useI18n, type TranslationKey } from '../../lib/i18n';
import { presetModuleLabel, presetText } from './presetLocalization';
import { getPresetSolutionProfile } from './presetSolutionProfile';
import { bindPreset, usePresetList } from './usePresetApi';
import type { PresetDto } from './presetTypes';
import type { Workspace } from '../../lib/types';
import * as Dialog from '@radix-ui/react-dialog';
import { useQueryClient } from '@tanstack/react-query';
import { capabilityQueryKey, useCapabilities } from '../../capabilities/CapabilityContext';
import { isCapabilityRolloutEnabled } from '../../capabilities/capabilityTypes';
import { SOLUTION_PROFILES } from '../../capabilities/solutionProfiles';

export function PresetPickerModal({
  workspaceId,
  workspaceName,
  currentPresetLabel,
  createWorkspace = false,
  onClose,
  onBound,
  onWorkspaceCreated,
}: {
  workspaceId?: string;
  workspaceName?: string;
  currentPresetLabel?: string;
  createWorkspace?: boolean;
  onClose: () => void;
  onBound?: (preset: PresetDto) => void | Promise<void>;
  onWorkspaceCreated?: (workspace: Workspace, preset: PresetDto) => void | Promise<void>;
}): JSX.Element {
  const { locale, t } = useI18n();
  const queryClient = useQueryClient();
  const capabilities = useCapabilities(workspaceId);
  const returnFocus = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const moduleLabels: Record<string, TranslationKey> = {
    documents: 'nav.workspaceDocuments', drawings: 'nav.drawings', models: 'nav.models',
    transmittals: 'nav.transmittals', logs: 'nav.audit', rfis: 'presetUi.rfis',
  };
  const { items, loading, error } = usePresetList('PUBLISHED');
  const [selected, setSelected] = useState<string | null>(null);
  const [activateProfile, setActivateProfile] = useState(true);
  const selectedPreset = items.find((item) => item.id === selected);
  const recommendedProfile = selectedPreset ? getPresetSolutionProfile(selectedPreset.schema) : 'simple_drive';
  const canActivateProfile = capabilities.status === 'ready' && isCapabilityRolloutEnabled(capabilities);
  const applyProfile = !createWorkspace && recommendedProfile !== 'simple_drive' && activateProfile && canActivateProfile;
  const profileName = SOLUTION_PROFILES.find((profile) => profile.key === recommendedProfile)?.name;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [quotaOverview, setQuotaOverview] = useState<{ quotaBytes: string; usedBytes: string; allocatedWorkspaceQuotaBytes: string; remainingWorkspaceQuotaBytes: string } | null>(null);
  const [quotaGb, setQuotaGb] = useState('5');
  const [quotaLoading, setQuotaLoading] = useState(createWorkspace);
  const remainingBytes = Number(quotaOverview?.remainingWorkspaceQuotaBytes ?? 0);
  const remainingGb = remainingBytes / (1024 ** 3);
  const quotaBytes = useMemo(() => Math.round(Number(quotaGb) * (1024 ** 3)), [quotaGb]);
  const quotaExceeded = createWorkspace && (!Number.isFinite(quotaBytes) || quotaBytes < 1 || quotaBytes > remainingBytes);

  useEffect(() => {
    if (!createWorkspace) return;
    let cancelled = false;
    api.get('/storage-pools/mine').then((response) => {
      const data = (response.data?.data ?? response.data) as typeof quotaOverview;
      if (!data || cancelled) return;
      const remaining = Number(data.remainingWorkspaceQuotaBytes ?? Math.max(0, Number(data.quotaBytes) - Number(data.allocatedWorkspaceQuotaBytes)));
      const initialGb = Math.min(5, remaining / (1024 ** 3));
      setQuotaOverview({ ...data, remainingWorkspaceQuotaBytes: String(remaining) });
      setQuotaGb(initialGb > 0 ? String(initialGb) : '0');
    }).catch((err: unknown) => {
      if (!cancelled) setLocalError(formatErrorMessage(err, locale));
    }).finally(() => {
      if (!cancelled) setQuotaLoading(false);
    });
    return () => { cancelled = true; };
  }, [createWorkspace, locale]);

  const apply = async (): Promise<void> => {
    if (!selected || busy || (!createWorkspace && workspaceId && !acknowledged)) return;
    const preset = items.find((item) => item.id === selected);
    if (!preset) return;
    setBusy(true);
    setLocalError(null);
    try {
      if (createWorkspace) {
        if (!name.trim()) {
          setLocalError(t(locale, 'preset.enterWorkspaceName'));
          return;
        }
        const response = await api.post('/workspaces', {
          name: name.trim(),
          description: description.trim(),
          type: 'project',
          solutionProfile: getPresetSolutionProfile(preset.schema),
          quotaLimitBytes: quotaBytes,
        });
        const workspace = (response.data?.data ?? response.data) as Workspace;
        await bindPreset(workspace.id, preset.id);
        await onWorkspaceCreated?.(workspace, preset);
      } else if (workspaceId) {
        await bindPreset(workspaceId, preset.id, undefined, applyProfile ? recommendedProfile : undefined);
        await queryClient.invalidateQueries({ queryKey: capabilityQueryKey(workspaceId) });
        await onBound?.(preset);
      } else {
        await onBound?.(preset);
      }
      onClose();
    } catch (err) {
      setLocalError(formatErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/40" />
        <Dialog.Content onCloseAutoFocus={(event) => {
          if (returnFocus.current?.isConnected) {
            event.preventDefault();
            returnFocus.current.focus();
          }
        }} className="fixed left-1/2 top-1/2 z-[51] flex max-h-[calc(100dvh-2rem)] w-[min(672px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl focus:outline-none">
          <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <Dialog.Title className="text-base font-semibold text-slate-800">
                {createWorkspace
                  ? t(locale, 'preset.createWorkspaceTitle')
                  : t(locale, 'preset.title')}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-slate-500">
                {t(locale, 'preset.descriptionHint')}
              </Dialog.Description>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="dms-icon-button"
              aria-label={t(locale, 'common.close')}
            >
              ✕
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-4 overflow-auto p-5">
            {!createWorkspace && workspaceId && (
              <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <p>
                  <strong>{t(locale, 'preset.workspaceName')}:</strong> {workspaceName ?? workspaceId}
                </p>
                <p>{t(locale, 'presetUi.current', currentPresetLabel ?? t(locale, 'presetUi.unbound'))}</p>
                <p>
                  {t(locale, 'presetUi.applyDescription')}
                </p>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    disabled={busy}
                    onChange={(event) => setAcknowledged(event.currentTarget.checked)}
                  />
                  {t(locale, 'presetUi.confirmReplace')}
                </label>
              </div>
            )}
            {createWorkspace && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-600">
                  {t(locale, 'preset.workspaceName')}
                  <input
                    value={name}
                    onChange={(event) => setName(event.currentTarget.value)}
                    className="dms-focus mt-1 h-10 w-full rounded-md border border-slate-200 px-3 text-sm font-normal text-slate-900"
                    autoFocus
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-600">
                  {t(locale, 'preset.description')}
                  <input
                    value={description}
                    onChange={(event) => setDescription(event.currentTarget.value)}
                    className="dms-focus mt-1 h-10 w-full rounded-md border border-slate-200 px-3 text-sm font-normal text-slate-900"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-600 sm:col-span-2">
                  {t(locale, 'preset.quotaGb')}
                  <input
                    type="number"
                    min="0.000001"
                    step="any"
                    disabled={quotaLoading || busy}
                    value={quotaGb}
                    onChange={(event) => setQuotaGb(event.currentTarget.value)}
                    aria-invalid={quotaExceeded}
                    className={`dms-focus mt-1 h-10 w-full rounded-md border px-3 text-sm font-normal text-slate-900 ${quotaExceeded ? 'border-red-400 bg-red-50' : 'border-slate-200'}`}
                  />
                </label>
                {quotaLoading && (
                  <p className="text-xs text-slate-500 sm:col-span-2" role="status">
                    {t(locale, 'quota.loading')}
                  </p>
                )}
                {!quotaLoading && quotaOverview && remainingBytes <= 0 && (
                  <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 sm:col-span-2">
                    {t(locale, 'quota.exhausted')}
                  </p>
                )}
                {!quotaLoading && remainingBytes > 0 && remainingBytes < 5 * 1024 ** 3 && (
                  <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 sm:col-span-2">
                    {t(locale, 'quota.lowWarning', remainingGb.toFixed(2), quotaGb)}
                  </p>
                )}
                {!quotaLoading && quotaExceeded && remainingBytes > 0 && (
                  <p className="text-xs text-red-700 sm:col-span-2" role="alert">
                    {t(locale, 'quota.exceededWarning', remainingGb.toFixed(2))}
                  </p>
                )}
              </div>
            )}
            {loading && (
              <p className="text-sm text-slate-500" role="status">
                {t(locale, 'preset.loading')}
              </p>
            )}
            {error && (
              <p className="text-sm text-red-600" role="alert">
                {error}
              </p>
            )}
            {!loading && !error && items.length === 0 && (
              <p className="text-sm text-slate-500">{t(locale, 'preset.noPublished')}</p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={busy}
                  data-testid={`preset-card-${preset.key}`}
                  aria-pressed={selected === preset.id}
                  onClick={() => setSelected(preset.id)}
                  className={`rounded-lg border p-4 text-left transition-colors ${selected === preset.id ? 'border-sky-600 bg-sky-50' : 'border-slate-200 hover:border-slate-300'}`}
                >
                  <p className="text-sm font-semibold text-slate-800">{presetText(locale, preset.schema.i18n, 'name', preset.name)}</p>
                  <p className="mt-1 text-xs font-medium text-sky-700">v{preset.semver}</p>
                  <p className="mt-2 line-clamp-2 text-xs text-slate-600">{presetText(locale, preset.schema.i18n, 'description', preset.description)}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {preset.schema.uiModules
                      .filter((module) => module.enabled)
                      .map((module) => (
                        <span
                          key={module.key}
                          className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600"
                        >
                          {presetModuleLabel(locale, preset.schema.i18n, module, moduleLabels[module.key] ? t(locale, moduleLabels[module.key]) : module.key)}
                        </span>
                      ))}
                  </div>
                </button>
              ))}
            </div>
            {!createWorkspace && workspaceId && selectedPreset && recommendedProfile !== 'simple_drive' && (
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
                <label className="flex items-start gap-2">
                  <input type="checkbox" checked={activateProfile && canActivateProfile} disabled={busy || !canActivateProfile} onChange={(event) => setActivateProfile(event.currentTarget.checked)} />
                  <span>{t(locale, 'presetUi.activateProfile', profileName ?? '')}</span>
                </label>
                <p className="mt-2 text-xs leading-5">{t(locale, 'presetUi.profileHint')}</p>
                {!canActivateProfile && <p className="mt-2 text-xs" role="status">{t(locale, capabilities.status === 'loading' ? 'presetUi.checkingProfile' : 'presetUi.profileUnavailable')}</p>}
              </div>
            )}
            {localError && (
              <p
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                role="alert"
              >
                {localError}
              </p>
            )}
          </div>

          <footer className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-4">
            <button
              type="button"
              className="dms-button-secondary"
              disabled={busy}
              onClick={onClose}
            >
              {t(locale, 'common.cancel')}
            </button>
            <button
              type="button"
              className="dms-button-primary"
              disabled={
                !selected ||
                busy ||
                (!createWorkspace && recommendedProfile !== 'simple_drive' && capabilities.status === 'loading') ||
                (!createWorkspace && Boolean(workspaceId) && !acknowledged) ||
                (createWorkspace &&
                  (!name.trim() ||
                    quotaLoading ||
                    !quotaOverview ||
                    remainingBytes <= 0 ||
                    quotaExceeded))
              }
              onClick={() => void apply()}
              data-testid="preset-apply"
            >
              {busy
                ? t(locale, 'preset.processing')
                : createWorkspace
                  ? t(locale, 'preset.create')
                  : t(locale, 'preset.apply')}
            </button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
