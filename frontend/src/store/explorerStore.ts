import { create } from 'zustand';
import { api } from '../lib/api';
import { FileItem, Folder, Job, Notification } from '../lib/types';
import { reconcileNotificationRefresh, shouldApplyNotificationOwner, upsertNotification } from './notificationState';

const asArray = <T,>(value: unknown): T[] => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object' && Array.isArray((value as { items?: unknown }).items)) {
    return (value as { items: T[] }).items;
  }
  return [];
};

const asPaged = <T,>(value: unknown): { items: T[]; total: number } => {
  const items = asArray<T>(value);
  if (value && typeof value === 'object' && 'total' in value) {
    const total = Number((value as { total?: unknown }).total);
    return { items, total: Number.isFinite(total) ? total : items.length };
  }
  return { items, total: items.length };
};

const FILE_PAGE_SIZE = 200;

type ExplorerState = {
  workspaceId: string | null;
  notificationOwnerId: string | null;
  folders: Folder[];
  files: FileItem[];
  fileTotal: number;
  jobs: Job[];
  notifications: Notification[];
  currentFolderId: string | null;
  error: string | null;
  loading: boolean;
  loadingMoreFiles: boolean;
  selectedFileIds: Set<string>;
  toggleSelectFile: (fileId: string) => void;
  selectAllFiles: (fileIds: string[]) => void;
  deselectAll: () => void;
  resetWorkspaceContext: (workspaceId: string | null) => void;
  loadFolders: (workspaceId: string, parentId?: string | null) => Promise<void>;
  loadFolderPath: (workspaceId: string, folderId: string) => Promise<void>;
  loadFiles: (workspaceId: string, folderId: string) => Promise<void>;
  loadMoreFiles: (workspaceId: string, folderId: string) => Promise<void>;
  setCurrentFolder: (folderId: string | null) => void;
  loadJobs: (workspaceId: string) => Promise<void>;
  setNotificationOwner: (userId: string | null) => void;
  loadNotifications: (userId: string) => Promise<void>;
  addNotification: (userId: string, notification: Notification) => void;
  markAllNotificationsRead: () => Promise<void>;
};

export const useExplorerStore = create<ExplorerState>((set, get) => ({
  workspaceId: null,
  notificationOwnerId: null,
  folders: [],
  files: [],
  fileTotal: 0,
  jobs: [],
  notifications: [],
  currentFolderId: null,
  error: null,
  loading: false,
  loadingMoreFiles: false,
  selectedFileIds: new Set<string>(),
  toggleSelectFile: (fileId) =>
    set((state) => {
      const next = new Set(state.selectedFileIds);
      if (next.has(fileId)) {
        next.delete(fileId);
      } else {
        next.add(fileId);
      }
      return { selectedFileIds: next };
    }),
  selectAllFiles: (fileIds) =>
    set({ selectedFileIds: new Set(fileIds) }),
  deselectAll: () =>
    set({ selectedFileIds: new Set<string>() }),
  resetWorkspaceContext: (workspaceId) =>
    set({
      workspaceId,
      folders: [],
      files: [],
      fileTotal: 0,
      jobs: [],
      currentFolderId: null,
      error: null,
      loading: false,
      loadingMoreFiles: false,
      selectedFileIds: new Set<string>(),
    }),
  loadFolders: async (workspaceId, parentId) => {
    const targetParentId = parentId ?? null;
    set({ loading: true, error: null });
    try {
      const response = await api.get(`/workspaces/${workspaceId}/folders`, {
        params: targetParentId ? { parentId: targetParentId } : undefined,
      });
      const incomingFolders = asArray<Folder>(response.data?.data ?? response.data);
      set((state) => {
        if (state.workspaceId && state.workspaceId !== workspaceId) {
          return state;
        }

        const retainedFolders =
          state.workspaceId === workspaceId
            ? state.folders.filter((folder) => folder.parentId !== targetParentId)
            : [];
        const merged = [...retainedFolders, ...incomingFolders];
        const dedupedFolders = Array.from(new Map(merged.map((folder) => [folder.id, folder])).values());

        return {
          workspaceId,
          folders: dedupedFolders,
          loading: false,
        };
      });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to load folders.',
        loading: false,
      });
    }
  },
  loadFolderPath: async (workspaceId, folderId) => {
    const response = await api.get(`/workspaces/${workspaceId}/folders/${folderId}/path`);
    const ancestors = asArray<Folder>(response.data?.data ?? response.data);
    if (!ancestors.some((folder) => folder.id === folderId && folder.workspaceId === workspaceId))
      throw new Error('Folder not found.');
    set((state) =>
      state.workspaceId !== workspaceId
        ? state
        : {
            folders: Array.from(
              new Map(
                [...state.folders, ...ancestors].map((folder) => [folder.id, folder]),
              ).values(),
            ),
            currentFolderId: folderId,
          },
    );
  },
  loadFiles: async (workspaceId, folderId) => {
    set({ loading: true, error: null });
    try {
      const response = await api.get(`/files/workspace/${workspaceId}/folder/${folderId}`, {
        params: { take: FILE_PAGE_SIZE, skip: 0 },
      });
      const payload = asPaged<FileItem>(response.data?.data ?? response.data);
      set((state) => {
        if (state.workspaceId && state.workspaceId !== workspaceId) {
          return state;
        }

        return {
          workspaceId,
          files: payload.items,
          fileTotal: payload.total,
          currentFolderId: folderId,
          loading: false,
        };
      });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to load files.',
        loading: false,
      });
    }
  },
  loadMoreFiles: async (workspaceId, folderId) => {
    let skip = 0;
    let shouldLoad = true;
    set((state) => {
      skip = state.files.length;
      shouldLoad =
        state.workspaceId === workspaceId &&
        state.currentFolderId === folderId &&
        state.files.length < state.fileTotal &&
        !state.loadingMoreFiles;
      return shouldLoad ? { loadingMoreFiles: true, error: null } : state;
    });
    if (!shouldLoad) return;

    try {
      const response = await api.get(`/files/workspace/${workspaceId}/folder/${folderId}`, {
        params: { take: FILE_PAGE_SIZE, skip },
      });
      const payload = asPaged<FileItem>(response.data?.data ?? response.data);
      set((state) => {
        if (state.workspaceId !== workspaceId || state.currentFolderId !== folderId) {
          return { ...state, loadingMoreFiles: false };
        }

        const merged = [...state.files, ...payload.items];
        const deduped = Array.from(new Map(merged.map((file) => [file.id, file])).values());
        return {
          files: deduped,
          fileTotal: payload.total,
          loadingMoreFiles: false,
        };
      });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to load more files.',
        loadingMoreFiles: false,
      });
    }
  },
  setCurrentFolder: (folderId) => set({ currentFolderId: folderId }),
  loadJobs: async (workspaceId) => {
    try {
      const response = await api.get(`/workspaces/${workspaceId}/jobs`);
      set((state) => {
        if (state.workspaceId && state.workspaceId !== workspaceId) {
          return state;
        }

        return {
          workspaceId,
          jobs: asArray<Job>(response.data?.data ?? response.data),
        };
      });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Failed to load jobs.' });
    }
  },
  setNotificationOwner: (userId) => set((state) => shouldApplyNotificationOwner(state.notificationOwnerId, userId)
    ? state
    : { notificationOwnerId: userId, notifications: [] }),
  loadNotifications: async (userId) => {
    const ownerAtRequest = get().notificationOwnerId;
    if (!shouldApplyNotificationOwner(ownerAtRequest, userId)) return;
    const idsAtRequestStart = new Set(get().notifications.map((notification) => notification.id));
    try {
      const response = await api.get('/notifications');
      const incoming = asArray<Notification>(response.data?.data ?? response.data);
      set((state) => !shouldApplyNotificationOwner(state.notificationOwnerId, userId)
        ? state
        : { notifications: reconcileNotificationRefresh(state.notifications, incoming, idsAtRequestStart) });
    } catch (error) {
      set((state) => !shouldApplyNotificationOwner(state.notificationOwnerId, userId)
        ? state
        : { error: error instanceof Error ? error.message : 'Failed to load notifications.' });
    }
  },
  addNotification: (userId, notification) => set((state) => !shouldApplyNotificationOwner(state.notificationOwnerId, userId)
    ? state
    : { notifications: upsertNotification(state.notifications, notification) }),
  markAllNotificationsRead: async () => {
    const ownerAtRequest = get().notificationOwnerId;
    try {
      await api.patch('/notifications/read-all');
      const now = new Date().toISOString();
      set((state) => !shouldApplyNotificationOwner(state.notificationOwnerId, ownerAtRequest)
        ? state
        : {
            notifications: state.notifications.map((notification) =>
              notification.readAt ? notification : { ...notification, readAt: now },
            ),
          });
    } catch (error) {
      set((state) => !shouldApplyNotificationOwner(state.notificationOwnerId, ownerAtRequest)
        ? state
        : { error: error instanceof Error ? error.message : 'Failed to mark notifications as read.' });
    }
  },
}));
