import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './lib/auth';
import { api } from './lib/api';
import { useWorkspaceStore } from './store/workspaceStore';
import { useExplorerStore } from './store/explorerStore';

import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { FileManager } from './components/FileManager';
import { FileCommentsPanel } from './components/FileCommentsPanel';
import { LoginPage } from './components/LoginPage';
import { presetModuleLabel } from './features/presets/presetLocalization';
import { usePresetModules } from './features/presets/usePresetModules';
import { WorkspacesHub } from './features/workspaces/WorkspacesHub';
import { StorageBar } from './components/StorageBar';
import { getDefaultView, getPreferredTimezone, t, useI18n } from './lib/i18n';
import type { AuditLog, FileItem, Folder, Tag, Workspace, WorkspaceMember } from './lib/types';
import { SidebarDataPanel } from './components/AppPanels';
import { useToast } from './components/AppFeedback';
import { useNotificationRealtime } from './lib/user-realtime';
import { isNewNotification } from './store/notificationState';
import { getPluginModule } from './generated/plugins.registry';
import { readAppLocation, writeAppLocation } from './lib/appLocation';
import { getFolderHierarchy, isWorkspaceRoot } from './lib/folderHierarchy';
import {
  EXPLORER_VIEWS,
  FILE_VIEWS,
  NAV_LABEL_KEYS,
  NAV_LABELS,
  WORK_MANAGEMENT_VIEWS,
  asFileList,
  debugSidebar,
  isEventNotification,
  toFileItem,
  toFolder,
  type SidebarNavId,
  unwrapPayload,
} from './AppShared';

type ActiveNavId = SidebarNavId | `plugin:${string}`;

function isPluginNavId(value: ActiveNavId): value is `plugin:${string}` {
  return value.startsWith('plugin:');
}

export function App(): JSX.Element {
  const { ready, authError, authenticated, profile, login, retry, logout, updatePreferences } =
    useAuth();
  const {
    workspaces,
    currentWorkspaceId,
    loadWorkspaces,
    setCurrentWorkspace,
    loading: workspaceLoading,
    error: workspaceError,
  } = useWorkspaceStore();

  const { showToast } = useToast();
  const {
    folders,
    files,
    fileTotal,
    jobs,
    notifications,
    currentFolderId,
    setNotificationOwner,
    addNotification,
    resetWorkspaceContext,
    loadFolders,
    loadFolderPath,
    loadFiles,
    loadMoreFiles,
    loadJobs,
    loadNotifications,
    markAllNotificationsRead,
    setCurrentFolder,
    loading,
    loadingMoreFiles,
    error,
  } = useExplorerStore();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [appMode, setAppMode] = useState<'personal' | 'workspace'>('personal');
  const [personalSessionInitialized, setPersonalSessionInitialized] = useState(false);
  const restoredLocation = useRef(readAppLocation(window.location.search));
  const [activeNav, setActiveNav] = useState<ActiveNavId>('my-files');
  const [activeCommentFile, setActiveCommentFile] = useState<FileItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [navLoading, setNavLoading] = useState(false);
  const [navError, setNavError] = useState<string | null>(null);
  const [navFiles, setNavFiles] = useState<FileItem[]>([]);
  const [navFolders, setNavFolders] = useState<Folder[]>([]);
  const [tagItems, setTagItems] = useState<Tag[]>([]);
  const [memberItems, setMemberItems] = useState<WorkspaceMember[]>([]);
  const [auditItems, setAuditItems] = useState<AuditLog[]>([]);
  const [workspaceDetails, setWorkspaceDetails] = useState<Workspace | null>(null);
  const { modules: presetModules, preset: workspacePreset } = usePresetModules(currentWorkspaceId);
  const { locale, setLocale } = useI18n();
  const notificationOwnerId = profile?.id ?? null;
  const onNotification = useCallback((notification: import('./lib/types').Notification) => {
    if (!notificationOwnerId) return;
    const currentNotifications = useExplorerStore.getState().notifications;
    const wasNew = isNewNotification(currentNotifications, notification);
    addNotification(notificationOwnerId, notification);
    if (wasNew) showToast({ tone: 'info', title: notification.title, message: notification.message });
  }, [addNotification, notificationOwnerId, showToast]);
  useEffect(() => {
    setNotificationOwner(notificationOwnerId);
  }, [notificationOwnerId, setNotificationOwner]);
  useNotificationRealtime(onNotification);
  const timeZone = useMemo(() => getPreferredTimezone(profile?.preferences), [profile?.preferences]);
  const defaultFileView = useMemo(() => getDefaultView(profile?.preferences), [profile?.preferences]);
  const navLabels = useMemo(
    () => Object.fromEntries(
      (Object.entries(NAV_LABEL_KEYS) as Array<[SidebarNavId, NonNullable<(typeof NAV_LABEL_KEYS)[SidebarNavId]>]>).map(([id, key]) => [id, t(locale, key)]),
    ) as Record<SidebarNavId, string>,
    [locale],
  );

  const currentWorkspace = useMemo(
    () => workspaces.find((w) => w.id === currentWorkspaceId) ?? null,
    [currentWorkspaceId, workspaces],
  );
  const hasWorkspace = Boolean(currentWorkspaceId);
  const isSystemAdmin = Boolean(profile?.roles?.some((role) => ['super_admin', 'admin'].includes(role)));
  const isWorkspaceAdmin = isSystemAdmin || Boolean(profile?.roles?.includes('workspace_admin'));
  const memberRole = currentWorkspace?.currentUserRole ?? currentWorkspace?.current_user_role ?? null;
  const canManageContent = Boolean(
    isWorkspaceAdmin || (memberRole && !['viewer', 'guest'].includes(memberRole)),
  );
  const canManageWorkspace = Boolean(
    currentWorkspace?.permissions?.can_manage_members ||
      currentWorkspace?.createdBy === profile?.id ||
      currentWorkspace?.owner?.id === profile?.id ||
      profile?.roles?.includes('super_admin'),
  );
  const canViewWorkspaceMembers = Boolean(currentWorkspace?.permissions?.can_view);
  const canViewWorkspaceAudit = Boolean(currentWorkspace?.permissions?.can_view_audit_log);
  const currentFolderWorkspaceId = useMemo(
    () => folders.find((folder) => folder.id === currentFolderId)?.workspaceId ?? null,
    [currentFolderId, folders],
  );

  const isPersonalWorkspace = currentWorkspace?.type === 'personal' || currentWorkspace?.workspaceType === 'personal' || currentWorkspace?.name === 'Personal';
  const visiblePresetModules = isPersonalWorkspace ? [] : presetModules.map(module => ({ ...module, label: module.label || workspacePreset?.i18n?.entries[`uiModules.${module.key}.label`]?.source === module.key ? presetModuleLabel(locale, workspacePreset?.i18n, module, module.key) : undefined }));
  const coreActiveNav = isPluginNavId(activeNav) ? null : activeNav;
  const isExplorerView = coreActiveNav !== null && EXPLORER_VIEWS.has(coreActiveNav);
  const isFileView = coreActiveNav !== null && FILE_VIEWS.has(coreActiveNav);

  const logSidebar = useCallback((event: string, data?: Record<string, unknown>) => {
    if (!debugSidebar) {
      return;
    }
    console.debug(`[SIDEBAR][handler] ${event}`, data ?? {});
  }, []);

  const loadSidebarViewData = useCallback(async (navId: SidebarNavId) => {
    if (!currentWorkspaceId) {
      return;
    }

    if (EXPLORER_VIEWS.has(navId)) {
      setNavError(null);
      setNavFiles([]);
      setNavFolders([]);
      setTagItems([]);
      setMemberItems([]);
      setAuditItems([]);
      setWorkspaceDetails(null);
      return;
    }

    if (WORK_MANAGEMENT_VIEWS.has(navId)) {
      setNavError(null);
      setNavFiles([]);
      setNavFolders([]);
      setTagItems([]);
      setMemberItems([]);
      setAuditItems([]);
      setWorkspaceDetails(null);
      return;
    }

    setNavLoading(true);
    setNavError(null);
    setNavFiles([]);
    setNavFolders([]);
    setTagItems([]);
    setMemberItems([]);
    setAuditItems([]);
    setWorkspaceDetails(null);

    logSidebar('load-start', { navId, workspaceId: currentWorkspaceId });

    try {
      if (navId === 'recent') {
        const response = await api.get('/search', {
          params: { workspaceId: currentWorkspaceId, limit: 100 },
        });
        const payload = unwrapPayload<Record<string, unknown>>(response.data);
        const raw = payload?.hits ?? payload?.items ?? [];
        const list = Array.isArray(raw) ? raw as Record<string, unknown>[] : [];
        const withWorkspace = list.map((item) => {
          const file = item.file && typeof item.file === 'object' ? item.file as Record<string, unknown> : item;
          return { ...file, workspaceId: file.workspaceId ?? file.workspace_id ?? currentWorkspaceId };
        });
        setNavFiles(withWorkspace.map(toFileItem));
      } else if (navId === 'favorites') {
        const response = await api.get('/favorites/me', {
          params: { workspaceId: currentWorkspaceId },
        });
        const payload = unwrapPayload<unknown>(response.data);
        const list = asFileList(payload);
        const mappedFiles = list
          .map((item) => {
            if (item.file && typeof item.file === 'object') return item.file as Record<string, unknown>;
            return item;
          })
          .filter((file): file is Record<string, unknown> => Boolean(file && (file.id ?? file.fileId)))
          .map(toFileItem)
          .filter((file) => !file.workspaceId || file.workspaceId === currentWorkspaceId);
        setNavFiles(mappedFiles);
      } else if (navId === 'shared' || navId === 'shared-by-me') {
        const endpoint = navId === 'shared' ? '/shares/me' : '/shares/by-me';
        const response = await api.get(endpoint, {
          params: { workspaceId: currentWorkspaceId },
        });
        const payload = unwrapPayload<unknown>(response.data);
        const list = asFileList(payload);
        const mappedFiles = list
          .map((item) => {
            if (item.file && typeof item.file === 'object') return item.file as Record<string, unknown>;
            if (item.id ?? item.fileId) return item;
            return null;
          })
          .filter((file): file is Record<string, unknown> => Boolean(file))
          .map(toFileItem)
          .filter((file) => !file.workspaceId || file.workspaceId === currentWorkspaceId);
        const mappedFolders = list
          .map((item) => {
            if (item.folder && typeof item.folder === 'object') return item.folder as Record<string, unknown>;
            return null;
          })
          .filter((folder): folder is Record<string, unknown> => Boolean(folder))
          .map(toFolder)
          .filter((folder) => !folder.workspaceId || folder.workspaceId === currentWorkspaceId);
        setNavFiles(mappedFiles);
        setNavFolders(mappedFolders);
      } else if (navId === 'trash') {
        const [filesResponse, foldersResponse] = await Promise.all([
          api.get(`/files/workspace/${currentWorkspaceId}/trash`),
          api.get(`/workspaces/${currentWorkspaceId}/folders/trash`),
        ]);
        const fileRaw = unwrapPayload<Record<string, unknown>>(filesResponse.data);
        const folderRaw = unwrapPayload<Record<string, unknown>>(foldersResponse.data);
        const trashedFiles = Array.isArray(fileRaw?.items) ? fileRaw.items as Record<string, unknown>[] : [];
        const trashedFolders = Array.isArray(folderRaw?.items) ? folderRaw.items as Record<string, unknown>[] : [];
        setNavFiles(trashedFiles.map(toFileItem));
        setNavFolders(trashedFolders.map(toFolder));
      } else if (navId === 'workspaces') {
        await loadWorkspaces();
      } else if (navId === 'tags') {
        const response = await api.get(`/tags/workspace/${currentWorkspaceId}`);
        const tagsRaw = unwrapPayload<unknown>(response.data);
        setTagItems(Array.isArray(tagsRaw) ? tagsRaw as Tag[] : asFileList(tagsRaw) as unknown as Tag[]);
      } else if (navId === 'members') {
        const response = await api.get(`/workspaces/${currentWorkspaceId}/members`);
        const membersRaw = unwrapPayload<unknown>(response.data);
        setMemberItems(Array.isArray(membersRaw) ? membersRaw as WorkspaceMember[] : asFileList(membersRaw) as unknown as WorkspaceMember[]);
      } else if (navId === 'audit') {
        const response = await api.get('/audit-logs', {
          params: { workspaceId: currentWorkspaceId, limit: 50 },
        });
        const payload = unwrapPayload<unknown>(response.data);
        const items = Array.isArray(payload) ? payload as AuditLog[] : asFileList(payload) as unknown as AuditLog[];
        setAuditItems(items);
      } else if (navId === 'settings' || navId === 'workspace-settings' || navId === 'admin-center') {
        const response = await api.get(`/workspaces/${currentWorkspaceId}`);
        setWorkspaceDetails(unwrapPayload<Workspace>(response.data));
      }

      logSidebar('load-success', { navId, workspaceId: currentWorkspaceId });
    } catch (err) {
      const message = err instanceof Error ? err.message : `Failed to load ${NAV_LABELS[navId]}.`;
      setNavError(message);
      logSidebar('load-failure', { navId, workspaceId: currentWorkspaceId, message });
    } finally {
      setNavLoading(false);
    }
  }, [currentWorkspaceId, loadWorkspaces, logSidebar]);

  useEffect(() => {
    const onPresetChanged = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== currentWorkspaceId) return;
      void loadWorkspaces();
      if (activeNav === 'workspace-settings') void loadSidebarViewData(activeNav);
    };
    window.addEventListener('haven:preset-changed', onPresetChanged);
    return () => window.removeEventListener('haven:preset-changed', onPresetChanged);
  }, [activeNav, currentWorkspaceId, loadSidebarViewData, loadWorkspaces]);

  useEffect(() => {
    if (!authenticated) return;
    loadWorkspaces().catch(() => undefined);
    if (notificationOwnerId) loadNotifications(notificationOwnerId).catch(() => undefined);
  }, [authenticated, loadNotifications, loadWorkspaces, notificationOwnerId]);

  useEffect(() => {
    if (!authenticated) {
      setPersonalSessionInitialized(false);
      return;
    }
    if (workspaceLoading || workspaces.length === 0 || personalSessionInitialized) return;
    const saved = restoredLocation.current;
    const target =
      workspaces.find((workspace) => workspace.id === saved.workspaceId) ??
      workspaces.find(
        (workspace) =>
          workspace.type === 'personal' ||
          workspace.workspaceType === 'personal' ||
          workspace.name === 'Personal',
      ) ??
      workspaces[0];
    if (target) {
      if (saved.workspaceId !== target.id) saved.folderId = null;
      if (!EXPLORER_VIEWS.has(saved.view as SidebarNavId)) saved.folderId = null;
      const personal =
        target.type === 'personal' ||
        target.workspaceType === 'personal' ||
        target.name === 'Personal';
      setCurrentWorkspace(target.id);
      setCurrentFolder(null);
      setAppMode(personal ? 'personal' : 'workspace');
      setActiveNav(
        saved.workspaceId === target.id
          ? !personal && saved.view === 'my-files'
            ? 'workspace-documents'
            : saved.view
          : personal
            ? 'my-files'
            : 'workspace-documents',
      );
    }
    setPersonalSessionInitialized(true);
  }, [authenticated, personalSessionInitialized, setCurrentFolder, setCurrentWorkspace, workspaceLoading, workspaces]);

  useEffect(() => {
    if (!currentWorkspaceId) {
      resetWorkspaceContext(null);
      return;
    }

    let cancelled = false;
    resetWorkspaceContext(currentWorkspaceId);
    void (async () => {
      await loadFolders(currentWorkspaceId);
      if (cancelled) return;
      const saved = restoredLocation.current;
      if (
        saved.workspaceId === currentWorkspaceId &&
        saved.folderId &&
        EXPLORER_VIEWS.has(saved.view as SidebarNavId)
      ) {
        try {
          await loadFolderPath(currentWorkspaceId, saved.folderId);
        } catch {
          if (!cancelled) {
            const root = useExplorerStore
              .getState()
              .folders.find(
                (folder) => folder.workspaceId === currentWorkspaceId && !folder.parentId,
              );
            setCurrentFolder(root?.id ?? null);
          }
        } finally {
          if (!cancelled) saved.folderId = null;
        }
      }
    })();
    loadJobs(currentWorkspaceId).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    currentWorkspaceId,
    loadFolderPath,
    loadFolders,
    loadJobs,
    resetWorkspaceContext,
    setCurrentFolder,
  ]);

  useEffect(() => {
    if (!currentWorkspaceId || !currentFolderId) return;
    if (currentFolderWorkspaceId !== currentWorkspaceId) return;
    loadFolders(currentWorkspaceId, currentFolderId).catch(() => undefined);
    loadFiles(currentWorkspaceId, currentFolderId).catch(() => undefined);
  }, [currentFolderId, currentFolderWorkspaceId, currentWorkspaceId, loadFolders, loadFiles]);

  useEffect(() => {
    if (!authenticated || !currentWorkspaceId || !currentFolderId || !isExplorerView) return;
    const hasActiveScan = files.some((file) => ['pending', 'scanning'].includes(file.antivirusScanStatus ?? ''));
    const hasActiveJobs = jobs.some((job) => ['pending', 'running', 'retrying'].includes(job.status));
    if (!hasActiveScan && !hasActiveJobs) return;

    const timer = window.setInterval(() => {
      loadFiles(currentWorkspaceId, currentFolderId).catch(() => undefined);
      loadJobs(currentWorkspaceId).catch(() => undefined);
      if (notificationOwnerId) loadNotifications(notificationOwnerId).catch(() => undefined);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [
    authenticated,
    currentFolderId,
    currentWorkspaceId,
    files,
    isExplorerView,
    jobs,
    loadFiles,
    loadJobs,
    loadNotifications,
    notificationOwnerId,
  ]);

  useEffect(() => {
    if (!currentWorkspaceId || folders.length === 0) return;
    if (
      restoredLocation.current.workspaceId === currentWorkspaceId &&
      restoredLocation.current.folderId
    )
      return;
    const currentFolder = currentFolderId
      ? folders.find((folder) => folder.id === currentFolderId)
      : null;
    if (currentFolder?.workspaceId === currentWorkspaceId) return;

    const root =
      folders.find((folder) => folder.workspaceId === currentWorkspaceId && !folder.parentId) ??
      folders.find((folder) => folder.workspaceId === currentWorkspaceId) ??
      folders[0];
    setCurrentFolder(root?.id ?? null);
  }, [currentFolderId, currentWorkspaceId, folders, setCurrentFolder]);

  useEffect(() => {
    if (
      !authenticated ||
      !personalSessionInitialized ||
      !currentWorkspace ||
      restoredLocation.current.folderId
    )
      return;
    const nextUrl = writeAppLocation(new URL(window.location.href), {
      workspaceId: currentWorkspace.id,
      view: activeNav,
      folderId: isExplorerView ? currentFolderId : null,
    });
    if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`)
      window.history.replaceState(null, '', nextUrl);
  }, [
    activeNav,
    authenticated,
    currentFolderId,
    currentWorkspace,
    isExplorerView,
    personalSessionInitialized,
  ]);

  useEffect(() => {
    if (!authenticated || !currentWorkspaceId || isPluginNavId(activeNav)) {
      return;
    }

    loadSidebarViewData(activeNav).catch(() => undefined);
  }, [activeNav, authenticated, currentWorkspaceId, loadSidebarViewData]);

  const handleEnterWorkspace = (workspaceId: string) => {
    setCurrentWorkspace(workspaceId);
    setCurrentFolder(null);
    setAppMode('workspace');
    setActiveNav('workspace-documents');
  };

  const handleGoToPersonal = () => {
    const personalWorkspace = workspaces.find((workspace) => workspace.type === 'personal' || workspace.workspaceType === 'personal' || workspace.name === 'Personal');
    if (!personalWorkspace) return;
    setCurrentWorkspace(personalWorkspace.id);
    setCurrentFolder(null);
    setAppMode('personal');
    setActiveNav('my-files');
  };

  const handleFolderNavigate = (folderId: string) => {
    if (!currentWorkspaceId) return;
    if (!folderId) {
      const root = folders.find((f) => !f.parentId) ?? folders[0];
      setCurrentFolder(root?.id ?? null);
      return;
    }
    setCurrentFolder(folderId);
  };

  const handleRefresh = () => {
    if (isPluginNavId(activeNav)) return;
    if (isExplorerView) {
      if (!currentWorkspaceId || !currentFolderId) return;
      if (currentFolderWorkspaceId !== currentWorkspaceId) return;
      loadFolders(currentWorkspaceId, currentFolderId).catch(() => undefined);
      loadFiles(currentWorkspaceId, currentFolderId).catch(() => undefined);
      loadJobs(currentWorkspaceId).catch(() => undefined);
      return;
    }

    loadSidebarViewData(activeNav).catch(() => undefined);
  };

  const handleSidebarNavigate = (id: string) => {
    if (id.startsWith('plugin:')) {
      const pluginId = id.slice('plugin:'.length);
      const module = visiblePresetModules.find((item) => item.enabled && item.key === pluginId);
      if (appMode !== 'workspace' || !module || !getPluginModule(pluginId)) return;
      setActiveNav(`plugin:${pluginId}`);
      return;
    }
    const navId = id as SidebarNavId;
    logSidebar('navigate', { navId });
    if (navId === 'settings' && appMode === 'workspace') {
      setActiveNav('workspace-settings');
      return;
    }
    if (navId === 'workspaces') {
      setAppMode('personal');
      const personalWorkspace = workspaces.find((workspace) => workspace.type === 'personal' || workspace.workspaceType === 'personal' || workspace.name === 'Personal');
      if (personalWorkspace && personalWorkspace.id !== currentWorkspaceId) {
        setCurrentWorkspace(personalWorkspace.id);
        setCurrentFolder(null);
      }
    } else if (['my-files', 'recent', 'favorites', 'shared', 'shared-by-me'].includes(navId)) {
      if (appMode === 'workspace') {
        handleGoToPersonal();
        if (navId !== 'my-files') setActiveNav(navId);
        return;
      }
      const personalWorkspace = workspaces.find((workspace) => workspace.type === 'personal' || workspace.workspaceType === 'personal' || workspace.name === 'Personal');
      if (personalWorkspace && personalWorkspace.id !== currentWorkspaceId) {
        setCurrentWorkspace(personalWorkspace.id);
        setCurrentFolder(null);
      }
    }
    setActiveNav(navId);
  };

  const activeFiles = isExplorerView ? files : navFiles;
  const activeFolders = isExplorerView ? folders : navFolders;
  const activeFolderId = isExplorerView ? currentFolderId : null;
  const activeLoading = isExplorerView ? loading : navLoading;
  const activeLoadingMoreFiles = isExplorerView ? loadingMoreFiles : false;
  const activeFileTotal = isExplorerView ? fileTotal : activeFiles.length;
  const activeError = isExplorerView ? error : navError;
  const visibleCommentFile = isFileView ? activeCommentFile : null;
  const unreadEventNotifications = notifications.filter(
    (notification) => !notification.readAt && isEventNotification(notification),
  ).length;

  useEffect(() => {
    if (!activeCommentFile) return;
    if (!isFileView || !activeFiles.some((file) => file.id === activeCommentFile.id)) {
      setActiveCommentFile(null);
    }
  }, [activeCommentFile, activeFiles, isFileView]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <svg className="animate-spin h-8 w-8 text-blue-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
          </svg>
          <span className="text-sm" role="status">
            {t(locale, 'auth.checkingSession')}
          </span>
        </div>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="grid min-h-dvh place-items-center bg-slate-50 p-6">
        <section className="dms-panel w-full max-w-md p-8 text-center" role="alert">
          <h1 className="text-lg font-semibold">{t(locale, 'auth.sessionUnavailable')}</h1>
          <p className="mt-3 text-sm leading-6 text-slate-500">
            {t(locale, 'auth.sessionUnavailableDescription')}
          </p>
          <button className="dms-button-primary mt-6" onClick={retry}>
            {t(locale, 'auth.retrySession')}
          </button>
        </section>
      </div>
    );
  }
  if (!authenticated) {
    return <LoginPage onLogin={login} initError={authError} />;
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-slate-100">
      <a
        href="#main-content"
        className="dms-focus fixed left-3 top-3 z-[90] -translate-y-16 rounded-md bg-white px-3 py-2 text-sm font-semibold text-sky-800 shadow transition-transform focus:translate-y-0"
      >
        {t(locale, 'cde.skipToContent')}
      </a>
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((v) => !v)}
        activeItem={activeNav}
        onNavigate={handleSidebarNavigate}
        appMode={appMode}
        workspace={currentWorkspace}
        unreadNotifications={unreadEventNotifications}
        className="hidden lg:flex"
        labels={navLabels}
        hasWorkspace={hasWorkspace}
        isSystemAdmin={isSystemAdmin}
        isWorkspaceAdmin={isWorkspaceAdmin}
        canManageContent={canManageContent}
        canManageWorkspace={canManageWorkspace}
        canViewWorkspaceMembers={canViewWorkspaceMembers}
        canViewWorkspaceAudit={canViewWorkspaceAudit}
        workspaces={workspaces}
        currentWorkspaceId={currentWorkspaceId}
        modules={visiblePresetModules}
        informationManagement={workspacePreset?.informationManagement?.enabled === true}
        presetSemver={workspacePreset?.presetSemver}
      />

      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="presentation">
          <button
            type="button"
            aria-label={t(locale, 'cde.closeNavigation')}
            className="absolute inset-0 h-full w-full bg-slate-950/40"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <Sidebar
            collapsed={false}
            onToggle={() => setMobileSidebarOpen(false)}
            activeItem={activeNav}
            onNavigate={handleSidebarNavigate}
            appMode={appMode}
            workspace={currentWorkspace}
            unreadNotifications={unreadEventNotifications}
            className="relative z-10 w-72 max-w-[82vw] shadow-2xl"
            onClose={() => setMobileSidebarOpen(false)}
            labels={navLabels}
            hasWorkspace={hasWorkspace}
            isSystemAdmin={isSystemAdmin}
            canManageContent={canManageContent}
            canManageWorkspace={canManageWorkspace}
            canViewWorkspaceAudit={canViewWorkspaceAudit}
            canViewWorkspaceMembers={canViewWorkspaceMembers}
            workspaces={workspaces}
            currentWorkspaceId={currentWorkspaceId}
            modules={visiblePresetModules}
            informationManagement={workspacePreset?.informationManagement?.enabled === true}
            presetSemver={workspacePreset?.presetSemver}
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar
          profile={profile}
          notifications={notifications}
          onLogout={() => logout().catch(() => undefined)}
          onSearch={setSearchQuery}
          searchQuery={searchQuery}
          onMarkAllRead={() => markAllNotificationsRead().catch(() => undefined)}
          onOpenSidebar={() => setMobileSidebarOpen(true)}
          onOpenSettings={() => {
            if (appMode === 'workspace') {
              if (canManageWorkspace) setActiveNav('workspace-settings');
              return;
            }
            setActiveNav('settings');
          }}
          workspaceName={
            currentWorkspace?.name ??
            (isPersonalWorkspace ? t(locale, 'common.personalDrive') : t(locale, 'common.project'))
          }
          presetName={
            workspacePreset?.presetKey
              ? (currentWorkspace?.preset?.name ?? workspacePreset.presetKey)
              : null
          }
          activeView={
            isPluginNavId(activeNav)
              ? (getPluginModule(activeNav.slice('plugin:'.length))?.name ?? activeNav)
              : navLabels[activeNav]
          }
          folderPath={
            isExplorerView
              ? getFolderHierarchy(folders, currentFolderId, currentWorkspaceId)
                  .filter((folder) => !isWorkspaceRoot(folder))
                  .map((folder) => folder.name)
              : []
          }
          showViewCrumb={!isExplorerView}
          appMode={appMode}
          onGoToPersonal={handleGoToPersonal}
          onGoHome={() => handleSidebarNavigate('workspaces')}
          locale={locale}
          timeZone={timeZone}
          onLocaleChange={setLocale}
        />

        <main id="main-content" className="flex flex-1 gap-3 overflow-hidden p-3 sm:gap-4 sm:p-4">
          <div className="flex flex-1 flex-col gap-3 overflow-hidden min-w-0">
            {activeNav === 'workspaces' && appMode === 'personal' ? (
              <WorkspacesHub
                workspaces={workspaces.filter((workspace) => workspace.type !== 'personal' && workspace.workspaceType !== 'personal' && workspace.name !== 'Personal')}
                loading={workspaceLoading}
                error={workspaceError}
                onRefresh={() => loadWorkspaces()}
                onOpenWorkspace={handleEnterWorkspace}
                onWorkspaceDeleted={async () => {
                  await loadWorkspaces();
                }}
                onWorkspaceCreated={async (workspace) => {
                  await loadWorkspaces();
                  handleEnterWorkspace(workspace.id);
                }}
              />
            ) : activeNav === 'workspaces' ? (
              <div className="dms-panel flex flex-1 items-center justify-center p-6 text-sm text-slate-500">{t(locale, 'common.workspacesHubPersonalOnly')}</div>
            ) : isFileView ? (
              <FileManager
                workspaceId={currentWorkspaceId}
                workspaceName={
                  isPersonalWorkspace ? t(locale, 'common.personalDrive') : currentWorkspace?.name
                }
                onHomeNavigate={() => handleSidebarNavigate('workspaces')}
                folders={activeFolders}
                files={activeFiles}
                currentFolderId={activeFolderId}
                loading={activeLoading}
                loadingMoreFiles={activeLoadingMoreFiles}
                error={activeError}
                searchQuery={searchQuery}
                isTrashView={activeNav === 'trash'}
                showAllFolders={!isExplorerView}
                serverFileTotal={activeFileTotal}
                defaultView={defaultFileView}
                canUpload={Boolean(currentWorkspace?.permissions?.can_upload)}
                canCreateFolder={Boolean(currentWorkspace?.permissions?.can_create_folder)}
                canDownloadFile={Boolean(currentWorkspace?.permissions?.can_download_file)}
                canEditFile={Boolean(
                  currentWorkspace?.permissions?.can_edit_file ??
                    currentWorkspace?.permissions?.can_upload,
                )}
                canShareFile={Boolean(currentWorkspace?.permissions?.can_share_file)}
                canDeleteFile={Boolean(currentWorkspace?.permissions?.can_delete_file)}
                canManageLegalHold={Boolean(currentWorkspace?.permissions?.can_manage_members)}
                canPurgeTrash={Boolean(currentWorkspace?.permissions?.can_manage_members)}
                canComment={Boolean(currentWorkspace?.permissions?.can_comment)}
                canCreateIssue={Boolean(currentWorkspace?.permissions?.can_create_issue)}
                canManageTasks={Boolean(currentWorkspace?.permissions?.can_manage_tasks)}
                onActiveFileChange={setActiveCommentFile}
                onFolderNavigate={isExplorerView ? handleFolderNavigate : () => undefined}
                onLoadMoreFiles={
                  isExplorerView && currentWorkspaceId && currentFolderId
                    ? () => loadMoreFiles(currentWorkspaceId, currentFolderId)
                    : undefined
                }
                onRefresh={handleRefresh}
              />
            ) : (
              <SidebarDataPanel
                navId={activeNav as SidebarNavId}
                pluginRouteId={activeNav.startsWith('plugin:') ? activeNav.slice('plugin:'.length) : null}
                pluginModules={visiblePresetModules}
                presetWorkflows={workspacePreset?.approvalWorkflows}
                presetLocalization={workspacePreset?.i18n}
                loading={navLoading}
                error={navError}
                currentWorkspaceId={currentWorkspaceId}
                tags={tagItems}
                members={memberItems}
                auditItems={auditItems}
                workspaceDetails={workspaceDetails}
                profile={profile}
                locale={locale}
                timeZone={timeZone}
                navLabels={navLabels}
                onUpdatePreferences={updatePreferences}
                onSelectWorkspace={setCurrentWorkspace}
                canManageWorkspace={canManageWorkspace}
                onOpenWorkspaceSettings={() => setActiveNav('workspace-settings')}
                onOpenFiles={() =>
                  setActiveNav(appMode === 'workspace' ? 'workspace-documents' : 'my-files')
                }
                onWorkspaceDeleted={async () => {
                  await loadWorkspaces();
                  handleGoToPersonal();
                }}
                onRefresh={isPluginNavId(activeNav) ? undefined : () => loadSidebarViewData(activeNav).catch(() => undefined)}
              />
            )}
          </div>

          {appMode === 'personal' && activeNav !== 'workspaces' && (
            <aside className="hidden w-72 shrink-0 flex-col gap-3 overflow-y-auto xl:flex">
              <div className="dms-panel overflow-hidden">
                <div className="px-4 pt-3 pb-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'common.personalDrive')}</p>
                </div>
                <StorageBar workspace={currentWorkspace} />
              </div>

              <FileCommentsPanel
                file={visibleCommentFile}
                workspaceId={currentWorkspaceId}
                workspaceFiles={activeFiles}
                canComment={Boolean(currentWorkspace?.permissions?.can_comment)}
                canCreateIssue={Boolean(currentWorkspace?.permissions?.can_create_issue)}
                canManageTasks={Boolean(currentWorkspace?.permissions?.can_manage_tasks)}
                onChanged={handleRefresh}
              />
            </aside>
          )}
        </main>
      </div>
    </div>
  );
}
