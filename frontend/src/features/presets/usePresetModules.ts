import { useMemo } from 'react';
import { useWorkspacePreset } from './usePresetApi';

export function usePresetModules(workspaceId: string | null | undefined) {
  const { preset, loading, reload } = useWorkspacePreset(workspaceId);
  const modules = useMemo(() => {
    return preset?.uiModules.filter((module) => module.enabled) ?? [];
  }, [preset]);
  return { modules, preset, loading, reload };
}
