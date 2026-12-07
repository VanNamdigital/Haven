import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { Workspace } from '../lib/types';
import { capabilityQueryKey, useCapabilities } from '../capabilities/CapabilityContext';
import {
  CAPABILITY_KEYS,
  CAPABILITY_MODES,
  isCapabilityRolloutEnabled,
  type CapabilityMode,
  type EffectiveCapability,
} from '../capabilities/capabilityTypes';
import { fetchSolutionProfiles } from '../capabilities/solutionProfiles';
import { useToast } from './AppFeedback';
import { useI18n } from '../lib/i18n';

export function WorkspaceCapabilitySettings({ workspace, canManage, onChanged }: {
  workspace: Workspace;
  canManage: boolean;
  onChanged?: () => void | Promise<void>;
}): JSX.Element {
  const { locale } = useI18n();
  const label = (vi: string, en: string) => locale === 'vi-VN' ? vi : en;
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const capabilities = useCapabilities(workspace.id);
  const profiles = useQuery({ queryKey: ['solution-profiles'], queryFn: fetchSolutionProfiles, staleTime: 300_000 });
  const rolloutEnabled = isCapabilityRolloutEnabled(capabilities);
  const canManageCapabilities = canManage && rolloutEnabled;
  const profilesAvailable = Boolean(profiles.data?.length);
  const currentProfile = workspace.solutionProfile ?? workspace.solutionProfileKey ?? workspace.solution_profile ?? 'simple_drive';
  const [selectedProfile, setSelectedProfile] = useState(currentProfile);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setSelectedProfile(currentProfile); setError(null); }, [currentProfile, workspace.id]);

  const refresh = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: capabilityQueryKey(workspace.id) });
    await onChanged?.();
  };

  const changeProfile = async (): Promise<void> => {
    if (!canManageCapabilities || saving || capabilities.status !== 'ready') return;
    setSaving(true);
    setError(null);
    try {
      // The dedicated endpoint preserves OVERRIDE assignments. Sending the
      // effective capability map here would accidentally replace them.
      await api.patch(`/workspaces/${workspace.id}/solution-profile`, { solutionProfile: selectedProfile });
      await refresh();
      showToast({ tone: 'success', title: label('Đã cập nhật bộ chức năng', 'Solution profile updated'), message: label('Cấu hình chức năng riêng được giữ lại.', 'Manual capability overrides were preserved.') });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profile update failed.');
    } finally { setSaving(false); }
  };

  return (
    <section aria-label="Workspace capabilities" className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-950">{label('Bộ chức năng workspace', 'Solution profile and capabilities')}</h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">{label('Chọn Construction / CDE để bật workflow, transmittal, review, approval và issue. Cấu hình riêng, lịch sử và quyền thành viên được giữ lại; thay đổi được ghi vào nhật ký.', 'Profiles provide defaults. Manual overrides and existing business history are preserved when the profile changes. Changes appear in workspace Activity.')}</p>
      </div>
      {!canManage && <p className="text-xs text-slate-500">{label('Cần quyền quản trị workspace để thay đổi cấu hình.', 'Workspace administrator permission is required to change these settings.')}</p>}
      {canManage && !rolloutEnabled && ['ready', 'legacy'].includes(capabilities.status) && (
        <p role="status" className="text-sm text-slate-600">
          {label('Chưa mở chức năng quản lý cấu hình cho workspace này.', 'Capability rollout is not enabled for this workspace. Existing behavior remains unchanged.')}
        </p>
      )}
      {(profiles.isError || (profiles.isSuccess && !profilesAvailable) || capabilities.status === 'fallback') && <p role="alert" className="text-sm text-amber-800">{label('Chưa tải được cấu hình chức năng. Bấm Làm mới để thử lại.', 'Capability settings are unavailable. Refresh to retry; changes are disabled.')}</p>}
      {capabilities.status === 'loading' && <p role="status">{label('Đang tải chức năng…', 'Loading capabilities…')}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <label className="block text-xs font-semibold text-slate-700">
        {label('Bộ chức năng', 'Solution profile')}
        <select aria-label={label('Bộ chức năng', 'Solution profile')} value={selectedProfile} onChange={(event) => setSelectedProfile(event.target.value as typeof currentProfile)} disabled={!canManageCapabilities || saving || !profilesAvailable || capabilities.status !== 'ready'} className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-sm">
          {(profilesAvailable ? profiles.data! : [{ key: currentProfile, name: currentProfile }]).map((profile) => <option value={profile.key} key={profile.key}>{profile.name}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        {canManage && <button type="button" className="dms-button-primary" onClick={() => void changeProfile()} disabled={!rolloutEnabled || saving || !profilesAvailable || capabilities.status !== 'ready' || selectedProfile === currentProfile}>{saving ? label('Đang áp dụng…', 'Applying…') : label('Áp dụng bộ chức năng', 'Apply profile')}</button>}
        <button type="button" className="dms-button-secondary" disabled={saving} onClick={() => { void capabilities.refresh(); void profiles.refetch(); }}>{label('Làm mới chức năng', 'Refresh capabilities')}</button>
      </div>
      {capabilities.status === 'ready' && <div className="grid gap-3 sm:grid-cols-2">{CAPABILITY_KEYS.map((key) => <CapabilityOverride key={`${workspace.id}:${key}`} capability={capabilities.capabilities[key]} canManage={canManageCapabilities && !saving} workspaceId={workspace.id} onSaved={refresh} />)}</div>}
    </section>
  );
}

function CapabilityOverride({ capability, workspaceId, canManage, onSaved }: {
  capability: EffectiveCapability;
  workspaceId: string;
  canManage: boolean;
  onSaved: () => Promise<void>;
}): JSX.Element {
  const [mode, setMode] = useState<CapabilityMode>(capability.mode);
  const [configuration, setConfiguration] = useState(JSON.stringify(capability.configuration, null, 2));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setMode(capability.mode);
    setConfiguration(JSON.stringify(capability.configuration, null, 2));
  }, [capability.mode, capability.configuration]);
  const save = async (): Promise<void> => {
    if (!canManage || saving) return;
    setError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(configuration);
      if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error();
    } catch { setError('Configuration must be a JSON object.'); return; }
    setSaving(true);
    try {
      await api.patch(`/workspaces/${workspaceId}/capabilities/${capability.key}`, { mode, configuration: parsed });
      await onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'Capability update failed.'); }
    finally { setSaving(false); }
  };
  return (
    <div className="rounded-md border border-slate-200 p-3" data-capability={capability.key}>
      <div className="flex items-center justify-between gap-2"><h4 className="text-sm font-semibold capitalize">{capability.name ?? capability.key}</h4><span className="text-xs text-slate-500">{capability.source === 'OVERRIDE' ? 'Manual override' : 'Profile default'}</span></div>
      <select aria-label={`${capability.key} mode`} value={mode} disabled={!canManage || saving || capability.enabled === false} onChange={(event) => setMode(event.target.value as CapabilityMode)} className="dms-focus mt-2 w-full rounded-md border border-slate-200 bg-white p-2 text-sm">{CAPABILITY_MODES.map((value) => <option key={value} value={value}>{value}</option>)}</select>
      <details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-slate-600">Configuration</summary><textarea aria-label={`${capability.key} configuration`} value={configuration} disabled={!canManage || saving} onChange={(event) => setConfiguration(event.target.value)} rows={4} className="dms-focus mt-2 w-full rounded-md border border-slate-200 p-2 font-mono text-xs" /></details>
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      {canManage && <button type="button" onClick={() => void save()} disabled={saving || capability.enabled === false} className="dms-button-secondary mt-2" aria-label={`Save ${capability.key} override`}>{saving ? 'Saving…' : 'Save override'}</button>}
    </div>
  );
}
