import { useCallback, useEffect, useRef, useState } from 'react';
import { formatErrorMessage, t, getStoredLocale } from '../../lib/i18n';
import { api } from '../../lib/api';
import type { PluginCatalogEntry, PresetDto, ResolvedPreset } from './presetTypes';
import type { WorkspaceSolutionProfile } from '../../lib/types';
import { reconcilePluginCatalog } from './pluginCatalog';

export function usePluginCatalog() {
  const [items, setItems] = useState<PluginCatalogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get('/presets/plugins/catalog');
      const payload = response.data?.data ?? response.data;
      const reconciled = reconcilePluginCatalog(Array.isArray(payload?.items) ? payload.items : []);
      setItems(reconciled.items);
      if (reconciled.unavailable.length) {
        setError(t(getStoredLocale(), 'presetUi.pluginBundleMissing', reconciled.unavailable.join(', ')));
      }
    } catch (err) {
      setItems([]);
      setError(formatErrorMessage(err, getStoredLocale()));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload().catch(() => undefined);
  }, [reload]);

  return { items, loading, error, reload };
}

export function usePresetList(status?: string) {
  const [items, setItems] = useState<PresetDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/presets', { params: status ? { status } : undefined });
      const payload = res.data?.data ?? res.data;
      setItems(payload?.items ?? []);
    } catch (err) {
      setError(formatErrorMessage(err, getStoredLocale()));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    reload().catch(() => undefined);
  }, [reload]);

  return { items, loading, error, reload };
}

export function useWorkspacePreset(workspaceId: string | null | undefined) {
  const [preset, setPreset] = useState<ResolvedPreset | null>(null);
  const [presetWorkspaceId, setPresetWorkspaceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);

  const reload = useCallback(async (targetWorkspaceId = workspaceId) => {
    const currentRequestId = ++requestId.current;
    if (!targetWorkspaceId) {
      setPreset(null);
      setPresetWorkspaceId(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get(`/workspaces/${targetWorkspaceId}/preset`);
      if (requestId.current === currentRequestId) {
        setPreset((res.data?.data ?? res.data) as ResolvedPreset);
        setPresetWorkspaceId(targetWorkspaceId);
      }
    } catch {
      if (requestId.current === currentRequestId) setPreset(null);
    } finally {
      if (requestId.current === currentRequestId) setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    reload().catch(() => undefined);
  }, [reload]);

  useEffect(() => {
    const onChanged = (event: Event) => {
      if ((event as CustomEvent<string>).detail === workspaceId) void reload();
    };
    window.addEventListener('haven:preset-changed', onChanged);
    return () => window.removeEventListener('haven:preset-changed', onChanged);
  }, [workspaceId, reload]);

  return { preset: presetWorkspaceId === workspaceId ? preset : null, loading, reload };
}

export async function publishPreset(presetId: string): Promise<PresetDto> {
  const res = await api.patch(`/presets/${presetId}`, { status: 'PUBLISHED' });
  return (res.data?.data ?? res.data) as PresetDto;
}

export async function bindPreset(
  workspaceId: string,
  presetId: string,
  overrides?: Record<string, unknown>,
  solutionProfile?: WorkspaceSolutionProfile,
) {
  const res = await api.post(`/workspaces/${workspaceId}/preset-binding`, {
    presetId,
    ...(overrides ? { overrides } : {}),
    ...(solutionProfile ? { solutionProfile } : {}),
  });
  window.dispatchEvent(new CustomEvent('haven:preset-changed', { detail: workspaceId }));
  return res.data?.data ?? res.data;
}

export async function unbindPreset(workspaceId: string) {
  await api.delete(`/workspaces/${workspaceId}/preset-binding`);
}

export async function clonePreset(
  presetId: string,
  body: { key: string; name: string; semver?: string },
) {
  const res = await api.post(`/presets/${presetId}/clone`, body);
  return (res.data?.data ?? res.data) as PresetDto;
}

export async function exportPreset(presetId: string) {
  const res = await api.get(`/presets/${presetId}/export`);
  return res.data?.data ?? res.data;
}

export async function importPreset(
  pack: unknown,
  options?: { conflictStrategy?: string; newKey?: string },
) {
  const res = await api.post('/presets/import', { pack, ...(options ?? {}) });
  return res.data?.data ?? res.data;
}
