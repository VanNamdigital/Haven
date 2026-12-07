import { create } from 'zustand';
import { api } from '../lib/api';
import { Workspace } from '../lib/types';

const asArray = <T,>(value: unknown): T[] => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object' && Array.isArray((value as { items?: unknown }).items)) {
    return (value as { items: T[] }).items;
  }
  return [];
};

type WorkspaceState = {
  workspaces: Workspace[];
  currentWorkspaceId: string | null;
  loading: boolean;
  error: string | null;
  loadWorkspaces: () => Promise<void>;
  setCurrentWorkspace: (workspaceId: string) => void;
};

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  workspaces: [],
  currentWorkspaceId: null,
  loading: false,
  error: null,
  loadWorkspaces: async () => {
    set({ loading: true, error: null });
    try {
      const response = await api.get('/workspaces/mine');
      const workspaces = asArray<Workspace>(response.data?.data ?? response.data);

      const currentId = get().currentWorkspaceId;
      const stillExists = currentId && workspaces.some((workspace) => workspace.id === currentId);
      const personal = workspaces.find(
        (workspace) =>
          workspace.type === 'personal' ||
          workspace.workspaceType === 'personal' ||
          workspace.name === 'Personal',
      );
      const nextWorkspaceId = stillExists
        ? currentId
        : personal?.id ?? workspaces[0]?.id ?? null;

      set({
        workspaces,
        currentWorkspaceId: nextWorkspaceId,
        loading: false,
      });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to load workspaces.',
        loading: false,
      });
    }
  },
  setCurrentWorkspace: (workspaceId) => set({ currentWorkspaceId: workspaceId }),
}));