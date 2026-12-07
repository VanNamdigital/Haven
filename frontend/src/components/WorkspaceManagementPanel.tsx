import { useCallback, useEffect, useMemo, useState } from 'react';
import { clsx } from 'clsx';
import { api } from '../lib/api';
import { formatErrorMessage, useI18n } from '../lib/i18n';
import type { AuditLog, Workspace, WorkspaceMember } from '../lib/types';
import { WorkspaceCapabilitySettings } from './WorkspaceCapabilitySettings';
import { PresetPickerModal } from '../features/presets/PresetPickerModal';
import { WorkspacePresetSettings } from '../features/presets/WorkspacePresetSettings';
import {
  AlertTriangleIcon,
  MoreVertIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
  WorkspaceIcon,
} from './icons';

type Toast = {
  showToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; message?: string }) => void;
};

type Dialogs = {
  prompt: (options: {
    title: string;
    description?: string;
    submitLabel?: string;
    fields: Array<
      | {
          name: string;
          label: string;
          defaultValue?: string;
          placeholder?: string;
          required?: boolean;
          type?: 'text' | 'email' | 'password' | 'number' | 'textarea';
        }
      | {
          name: string;
          label: string;
          defaultValue?: string;
          required?: boolean;
          type: 'select';
          options: Array<{ value: string; label: string }>;
        }
    >;
  }) => Promise<Record<string, string> | null>;
  confirm: (options: {
    title: string;
    description?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    destructive?: boolean;
  }) => Promise<boolean>;
};

type WorkspaceStorageDetail = {
  workspace_used_storage_bytes: string;
  account_storage_used_bytes: string;
  account_storage_quota_bytes: string;
  workspace_quota_limit_bytes: string | null;
  storage_pool_owner_id: string;
  largest_files: Array<{ id: string; name: string; size_bytes: string; updated_at: string }>;
  by_file_type: Record<string, string>;
  trash_size_bytes: string;
  version_history_size_bytes: string;
  cleanup_actions: string[];
};

type WorkspacePermissions = {
  current_user_role?: string | null;
  permissions?: Record<string, boolean>;
  available_actions?: string[];
  matrix?: Array<Record<string, unknown>>;
};

type DetailTab = 'files' | 'members' | 'permissions' | 'storage' | 'activity' | 'settings' | 'trash' | 'versions';

const DETAIL_TABS: Array<{ id: DetailTab; label: string }> = [
  { id: 'files', label: 'Files' },
  { id: 'members', label: 'Members' },
  { id: 'permissions', label: 'Permissions' },
  { id: 'storage', label: 'Storage' },
  { id: 'activity', label: 'Activity' },
  { id: 'settings', label: 'Settings' },
  { id: 'trash', label: 'Trash' },
  { id: 'versions', label: 'Versions' },
];

function unwrap<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

function formatBytes(value: string | number | null | undefined): string {
  const bytes = Number(value ?? 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(1)} ${units[index]}`;
}

function pct(used: string | number | undefined, quota: string | number | null | undefined): number {
  const usedBytes = Number(used ?? 0);
  const quotaBytes = Number(quota ?? 0);
  if (!Number.isFinite(usedBytes) || !Number.isFinite(quotaBytes) || quotaBytes <= 0) return 0;
  return Math.min(100, Math.round((usedBytes / quotaBytes) * 100));
}

function workspaceLimit(workspace: Workspace): string | null {
  return workspace.quotaLimitBytes ?? workspace.quota_limit_bytes ?? null;
}

function workspaceStatus(workspace: Workspace): string {
  return workspace.quotaStatus ?? workspace.quota_status ?? 'normal';
}

function availableActions(workspace: Workspace): string[] {
  return workspace.availableActions ?? workspace.available_actions ?? ['open'];
}

function ownerName(workspace: Workspace): string {
  return workspace.owner?.name || workspace.owner?.email || 'Unknown owner';
}

function lastActivity(workspace: Workspace): string {
  const value = workspace.lastActivityAt ?? workspace.last_activity_at ?? workspace.updatedAt;
  return value ? new Date(value).toLocaleDateString() : '';
}

export function WorkspaceManagementPanel({
  currentWorkspaceId,
  onSelectWorkspace,
  onOpenFiles,
  dialog,
  showToast,
  currentUserId,
  isSuperAdmin = false,
}: {
  currentWorkspaceId: string | null;
  onSelectWorkspace: (workspaceId: string) => void;
  onOpenFiles: () => void;
  dialog: Dialogs;
  showToast: Toast['showToast'];
  currentUserId?: string | null;
  isSuperAdmin?: boolean;
}): JSX.Element {
  const { locale, t } = useI18n();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(currentWorkspaceId);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('storage');
  const [storageDetail, setStorageDetail] = useState<WorkspaceStorageDetail | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [permissions, setPermissions] = useState<WorkspacePermissions | null>(null);
  const [auditLog, setAuditLog] = useState<AuditLog[]>([]);
  const [presetPickerOpen, setPresetPickerOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchInput), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const selectedWorkspace = useMemo(
    () => workspaces.find((workspace) => workspace.id === selectedWorkspaceId) ?? workspaces[0] ?? null,
    [selectedWorkspaceId, workspaces],
  );

  const loadWorkspaces = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string | number> = {
        sort: 'updated_desc',
        limit: 100,
      };
      if (debouncedSearch) params.search = debouncedSearch;
      const response = await api.get('/workspaces', { params });
      const nextWorkspaces = unwrap<Workspace[]>(response.data);
      setWorkspaces(nextWorkspaces);
      if (!selectedWorkspaceId || !nextWorkspaces.some((workspace) => workspace.id === selectedWorkspaceId)) {
        setSelectedWorkspaceId(nextWorkspaces[0]?.id ?? null);
      }
    } catch (err) {
      setError(formatErrorMessage(err, locale));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, selectedWorkspaceId, locale]);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  useEffect(() => {
    setSelectedWorkspaceId(currentWorkspaceId);
  }, [currentWorkspaceId]);

  useEffect(() => {
    if (!selectedWorkspace?.id) return;
    let cancelled = false;
    const loadDetail = async (): Promise<void> => {
      try {
        const [storageResponse, membersResponse, permissionsResponse, auditResponse] = await Promise.all([
          api.get(`/workspaces/${selectedWorkspace.id}/storage`),
          api.get(`/workspaces/${selectedWorkspace.id}/members`).catch(() => ({ data: [] })),
          api.get(`/workspaces/${selectedWorkspace.id}/permissions`).catch(() => ({ data: null })),
          api.get(`/workspaces/${selectedWorkspace.id}/audit-log`).catch(() => ({ data: [] })),
        ]);
        if (cancelled) return;
        setStorageDetail(unwrap<WorkspaceStorageDetail>(storageResponse.data));
        setMembers(unwrap<WorkspaceMember[]>(membersResponse.data));
        setPermissions(unwrap<WorkspacePermissions | null>(permissionsResponse.data));
        setAuditLog(unwrap<AuditLog[]>(auditResponse.data));
      } catch (err) {
        if (!cancelled) {
          showToast({
            tone: 'error',
            title: 'Workspace detail failed',
            message: err instanceof Error ? err.message : 'Unable to load workspace detail.',
          });
        }
      }
    };
    void loadDetail();
    return () => {
      cancelled = true;
    };
  }, [selectedWorkspace?.id, showToast]);

  const refresh = async (): Promise<void> => {
    await loadWorkspaces();
    showToast({ tone: 'success', title: 'Workspace dashboard refreshed' });
  };

  const createWorkspace = (): void => setPresetPickerOpen(true);

  const runAction = async (action: string, workspace: Workspace): Promise<void> => {
    if (action === 'open') {
      onSelectWorkspace(workspace.id);
      setSelectedWorkspaceId(workspace.id);
      onOpenFiles();
      return;
    }
    if (action === 'rename') {
      const values = await dialog.prompt({
        title: 'Rename workspace',
        submitLabel: 'Save',
        fields: [{ name: 'name', label: 'Workspace name', defaultValue: workspace.name, required: true }],
      });
      const name = values?.name.trim();
      if (!name || name === workspace.name) return;
      await api.patch(`/workspaces/${workspace.id}`, { name });
      showToast({ tone: 'success', title: 'Workspace renamed', message: name });
      await loadWorkspaces();
      return;
    }
    if (action === 'set_quota') {
      const isOwner = workspace.createdBy === currentUserId || workspace.owner?.id === currentUserId;
      if (!isOwner && !isSuperAdmin) {
        showToast({ tone: 'error', title: 'Quota update unavailable', message: 'Chỉ người tạo workspace mới có quyền điều chỉnh Quota.' });
        return;
      }
      const usedBytes = Number(workspace.storageUsedBytes ?? workspace.storage_used_bytes ?? 0);
      const ownerQuotaResponse = isSuperAdmin
        ? await api.get(`/admin/quotas/users/${workspace.createdBy ?? workspace.owner?.id}`)
        : await api.get('/storage-pools/mine');
      const ownerQuota = unwrap<{ storageQuotaBytes?: string; quotaBytes?: string; ownedWorkspaces?: Array<{ id: string; quotaLimitBytes: string | null }>; allocatedWorkspaceQuotaBytes?: string }>(ownerQuotaResponse.data);
      const accountQuotaBytes = Number(ownerQuota.storageQuotaBytes ?? ownerQuota.quotaBytes ?? workspace.accountStorageQuotaBytes ?? workspace.account_storage_quota_bytes ?? workspace.storageQuotaBytes);
      const allocatedBytes = ownerQuota.allocatedWorkspaceQuotaBytes
        ? Number(ownerQuota.allocatedWorkspaceQuotaBytes)
        : ownerQuota.ownedWorkspaces?.reduce((sum, item) => sum + Number(item.quotaLimitBytes ?? 0), 0) ?? 0;
      const otherAllocated = Math.max(0, allocatedBytes - Number(workspaceLimit(workspace) ?? 0));
      const maxAvailableBytes = Math.max(0, accountQuotaBytes - otherAllocated);
      const currentGb = String(Number(workspaceLimit(workspace) ?? maxAvailableBytes) / (1024 ** 3));
      const values = await dialog.prompt({
        title: 'Set workspace quota',
        description: `Maximum available: ${formatBytes(maxAvailableBytes)}. Quota cannot be lower than current usage: ${formatBytes(usedBytes)}.`,
        submitLabel: 'Save',
        fields: [{ name: 'quotaGb', label: 'Workspace limit GB', type: 'number', defaultValue: currentGb, required: true }],
      });
      if (!values) return;
      const quotaGb = Number(values.quotaGb);
      const requestedBytes = Math.round(quotaGb * (1024 ** 3));
      if (!Number.isFinite(requestedBytes) || requestedBytes < usedBytes || requestedBytes > maxAvailableBytes) {
        showToast({ tone: 'error', title: 'Invalid workspace quota', message: `Allowed range is ${formatBytes(usedBytes)} to ${formatBytes(maxAvailableBytes)}.` });
        return;
      }
      await api.patch(`/workspaces/${workspace.id}/quota`, {
        quotaLimitBytes: requestedBytes,
      });
      showToast({ tone: 'success', title: 'Workspace quota updated' });
      await loadWorkspaces();
      return;
    }
    if (action === 'manage_members') {
      setSelectedWorkspaceId(workspace.id);
      setDetailTab('members');
      return;
    }
    if (action === 'workspace_settings') {
      setSelectedWorkspaceId(workspace.id);
      setDetailTab('settings');
      return;
    }
    if (action === 'view_audit_log') {
      setSelectedWorkspaceId(workspace.id);
      setDetailTab('activity');
      return;
    }
    if (action === 'archive') {
      const confirmed = await dialog.confirm({
        title: 'Archive workspace',
        description: `Archive ${workspace.name}?`,
        confirmLabel: 'Archive',
      });
      if (!confirmed) return;
      await api.post(`/workspaces/${workspace.id}/archive`);
      showToast({ tone: 'success', title: 'Workspace archived', message: workspace.name });
      await loadWorkspaces();
      return;
    }
    if (action === 'delete') {
      const confirmed = await dialog.confirm({
        title: 'Delete workspace',
        description: `Delete ${workspace.name}? This only succeeds after files and versions are permanently removed.`,
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (!confirmed) return;
      try {
        await api.delete(`/workspaces/${workspace.id}`);
        showToast({ tone: 'success', title: 'Workspace deleted', message: workspace.name });
        await loadWorkspaces();
      } catch (err) {
        showToast({
          tone: 'error',
          title: 'Workspace was not deleted',
          message: formatErrorMessage(err, locale),
        });
      }
      return;
    }
    if (action === 'leave') {
      const confirmed = await dialog.confirm({
        title: 'Leave workspace',
        description: `Leave ${workspace.name}?`,
        confirmLabel: 'Leave',
      });
      if (!confirmed) return;
      await api.post(`/workspaces/${workspace.id}/leave`);
      showToast({ tone: 'success', title: 'Workspace left', message: workspace.name });
      await loadWorkspaces();
    }
  };

  if (loading && workspaces.length === 0) {
    return <WorkspaceSkeleton />;
  }

  if (error) {
    return (
      <div className="m-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        <div className="flex items-center gap-2 font-semibold">
          <AlertTriangleIcon size={16} />
          Workspace dashboard failed
        </div>
        <p className="mt-1 text-red-600">{error}</p>
        <button type="button" className="dms-button-secondary mt-3" onClick={() => void refresh()}>
          <RefreshIcon size={14} />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {presetPickerOpen && <PresetPickerModal createWorkspace onClose={() => setPresetPickerOpen(false)} onWorkspaceCreated={async (workspace) => {
        showToast({ tone: 'success', title: t(locale, 'admin.workspaces.createWorkspace'), message: workspace.name });
        await loadWorkspaces();
        onSelectWorkspace(workspace.id);
        onOpenFiles();
      }} />}
      <div className="space-y-4 border-b border-slate-100 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <SearchIcon size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t(locale, 'admin.workspaces.search')}
              className="dms-focus h-9 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white"
            />
          </div>
          <button type="button" className="dms-button-primary h-9" onClick={() => void createWorkspace()}>
            <PlusIcon size={15} />
            {t(locale, 'admin.workspaces.createWorkspace')}
          </button>
          <button type="button" className="dms-button-secondary h-9" onClick={() => void refresh()}>
            <RefreshIcon size={14} />
            {t(locale, 'common.refresh')}
          </button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 overflow-hidden xl:grid-cols-[minmax(0,1.3fr)_minmax(360px,0.7fr)]">
        <div className="min-h-0 overflow-auto p-4">
          {workspaces.length === 0 ? (
            <WorkspaceEmptyState onCreate={() => void createWorkspace()} />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {workspaces.map((workspace) => (
                <WorkspaceCard
                  key={workspace.id}
                  workspace={workspace}
                  selected={false}
                  active={workspace.id === selectedWorkspace?.id}
                  onSelect={() => {}}
                  onFocus={() => setSelectedWorkspaceId(workspace.id)}
                  onAction={(action) => void runAction(action, workspace)}
                  canEditQuota={isSuperAdmin || workspace.createdBy === currentUserId || workspace.owner?.id === currentUserId}
                  actions={availableActions(workspace)}
                />
              ))}
            </div>
          )}
        </div>

        <WorkspaceDetailPanel
          workspace={selectedWorkspace}
          storageDetail={storageDetail}
          members={members}
          permissions={permissions}
          auditLog={auditLog}
          activeTab={detailTab}
          setActiveTab={setDetailTab}
          onOpenFiles={() => {
            if (selectedWorkspace) onSelectWorkspace(selectedWorkspace.id);
            onOpenFiles();
          }}
          onAction={(action, workspace) => void runAction(action, workspace)}
          onRefreshWorkspace={loadWorkspaces}
          canEditQuota={Boolean(selectedWorkspace && (isSuperAdmin || selectedWorkspace.createdBy === currentUserId || selectedWorkspace.owner?.id === currentUserId))}
        />
      </div>
    </div>
  );
}

function WorkspaceCard(props: {
  workspace: Workspace;
  selected: boolean;
  active: boolean;
  onSelect: (checked: boolean) => void;
  onFocus: () => void;
  onAction: (action: string) => void;
  canEditQuota: boolean;
  actions: string[];
}): JSX.Element {
  const limit = workspaceLimit(props.workspace);
  const status = workspaceStatus(props.workspace);
  const statusClass = status === 'danger' || status === 'exceeded'
    ? 'bg-red-50 text-red-700 ring-red-100'
    : status === 'warning'
      ? 'bg-amber-50 text-amber-700 ring-amber-100'
      : 'bg-emerald-50 text-emerald-700 ring-emerald-100';
  return (
    <article className={clsx('rounded-lg border bg-white p-4 transition-colors hover:border-sky-200', props.active ? 'border-sky-300 ring-1 ring-sky-100' : 'border-slate-200')} onMouseEnter={props.onFocus}>
      <div className="flex items-start gap-3">
        <input type="checkbox" checked={props.selected} onChange={(event) => props.onSelect(event.target.checked)} className="mt-1 h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-500" aria-label={`Select ${props.workspace.name}`} />
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white" style={{ backgroundColor: props.workspace.color ?? '#0f6cbd' }}>
          <WorkspaceIcon size={17} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-slate-950">{props.workspace.name}</h3>
              <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-slate-500">{props.workspace.description || 'No description'}</p>
            </div>
            <ActionMenu actions={props.actions} onAction={props.onAction} canEditQuota={props.canEditQuota} />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold capitalize text-slate-700">{props.workspace.type}</span>
            <span className={clsx('rounded-full px-2 py-1 text-[11px] font-semibold ring-1', statusClass)}>{status}</span>
            {props.workspace.id === props.workspace.storage_pool_owner_id && <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600">Owner storage</span>}
          </div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
        <Metric label="Owner" value={ownerName(props.workspace)} />
        <Metric label="Members" value={props.workspace.memberCount ?? props.workspace.member_count ?? 0} />
        <Metric label="Files" value={props.workspace.fileCount ?? props.workspace.file_count ?? 0} />
      </div>
      <div className="mt-4">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Storage used</span>
          <span className="font-semibold text-slate-700">{formatBytes(props.workspace.storageUsedBytes)}</span>
        </div>
        <div className="mt-1.5 text-xs text-slate-500">
          {limit ? `${formatBytes(props.workspace.storageUsedBytes)} / ${formatBytes(limit)} workspace limit` : 'Quota: Shared account storage'}
        </div>
        {props.canEditQuota && props.workspace.accountStorageQuotaBytes && <p className="mt-1 text-[11px] text-slate-500">Account quota: {formatBytes(props.workspace.accountStorageQuotaBytes)}</p>}
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <span className="truncate text-xs text-slate-500">Updated {lastActivity(props.workspace)}</span>
        <button type="button" className="dms-button-primary h-8 px-3 text-xs" onClick={() => props.onAction('open')}>
          Open
        </button>
      </div>
    </article>
  );
}

function ActionMenu({ actions, onAction, canEditQuota }: { actions: string[]; onAction: (action: string) => void; canEditQuota: boolean }): JSX.Element {
  return (
    <label className="inline-flex items-center gap-1">
      <MoreVertIcon size={15} className="text-slate-400" />
      <select
        className="dms-focus h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700"
        value=""
        onChange={(event) => {
          const action = event.target.value;
          event.currentTarget.value = '';
          if (action) onAction(action);
        }}
        aria-label="Workspace actions"
      >
        <option value="">Actions</option>
        {actions.map((action) => (
          <option key={action} value={action} disabled={action === 'set_quota' && !canEditQuota} title={action === 'set_quota' && !canEditQuota ? 'Chỉ người tạo workspace mới có quyền điều chỉnh Quota.' : undefined}>{action.replace(/_/g, ' ')}</option>
        ))}
      </select>
    </label>
  );
}

function Metric({ label, value }: { label: string; value: string | number }): JSX.Element {
  return (
    <div className="rounded-md border border-slate-100 bg-slate-50 p-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 truncate font-semibold text-slate-800">{value}</p>
    </div>
  );
}

function WorkspaceDetailPanel(props: {
  workspace: Workspace | null;
  storageDetail: WorkspaceStorageDetail | null;
  members: WorkspaceMember[];
  permissions: WorkspacePermissions | null;
  auditLog: AuditLog[];
  activeTab: DetailTab;
  setActiveTab: (tab: DetailTab) => void;
  onOpenFiles: () => void;
  onAction: (action: string, workspace: Workspace) => void;
  onRefreshWorkspace?: () => Promise<void>;
  canEditQuota: boolean;
}): JSX.Element {
  if (!props.workspace) {
    return (
      <aside className="hidden border-l border-slate-200 bg-white p-4 xl:block">
        <WorkspaceEmptyState onCreate={() => undefined} compact />
      </aside>
    );
  }
  return (
    <aside className="min-h-0 overflow-auto border-l border-slate-200 bg-white p-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white" style={{ backgroundColor: props.workspace.color ?? '#0f6cbd' }}>
          <WorkspaceIcon size={17} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold text-slate-950">{props.workspace.name}</h3>
          <p className="mt-1 text-xs leading-5 text-slate-500">{ownerName(props.workspace)} · {props.workspace.currentUserRole ?? props.workspace.current_user_role ?? 'member'}</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {DETAIL_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => props.setActiveTab(tab.id)}
            className={clsx('dms-focus rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors', props.activeTab === tab.id ? 'bg-sky-50 text-sky-700' : 'bg-slate-50 text-slate-600 hover:bg-slate-100')}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {props.activeTab === 'files' && (
          <div className="rounded-lg border border-slate-200 p-4">
            <p className="text-sm font-semibold text-slate-950">Files</p>
            <p className="mt-1 text-sm text-slate-500">{props.workspace.fileCount ?? props.workspace.file_count ?? 0} files in this workspace.</p>
            <button type="button" className="dms-button-primary mt-3" onClick={props.onOpenFiles}>Open files</button>
          </div>
        )}
        {props.activeTab === 'storage' && props.storageDetail && <StorageDetail detail={props.storageDetail} workspace={props.workspace} />}
        {props.activeTab === 'members' && <MembersDetail members={props.members} />}
        {props.activeTab === 'permissions' && <PermissionsDetail permissions={props.permissions} />}
        {props.activeTab === 'activity' && <AuditDetail items={props.auditLog} />}
        {props.activeTab === 'settings' && (
          <div className="space-y-3">
            <WorkspacePresetSettings key={props.workspace.id} workspaceId={props.workspace.id} workspaceName={props.workspace.name} canManage={Boolean(props.workspace.permissions?.can_manage_members)} />
            <Metric label="Visibility" value={String(props.workspace.permissions?.can_manage_members ? 'Manageable' : 'Limited')} />
            <Metric label="Workspace quota" value={workspaceLimit(props.workspace) ? formatBytes(workspaceLimit(props.workspace)) : 'Shared account storage'} />
            {props.canEditQuota && <Metric label="Maximum available account quota" value={formatBytes(props.workspace.accountStorageQuotaBytes ?? 0)} />}
            <button type="button" className="dms-button-secondary w-full justify-center" onClick={() => props.onAction('rename', props.workspace as Workspace)}>Rename</button>
            {props.canEditQuota && availableActions(props.workspace).includes('set_quota') ? (
              <button type="button" className="dms-button-secondary w-full justify-center" onClick={() => props.onAction('set_quota', props.workspace as Workspace)}>Set workspace quota</button>
            ) : (
              <button type="button" disabled title="Chỉ người tạo workspace mới có quyền điều chỉnh Quota." className="dms-button-secondary w-full justify-center opacity-50">Set workspace quota</button>
            )}
            {availableActions(props.workspace).includes('archive') && (
              <button type="button" className="dms-button-secondary w-full justify-center" onClick={() => props.onAction('archive', props.workspace as Workspace)}>Archive workspace</button>
            )}
            {availableActions(props.workspace).includes('delete') && props.workspace.permissions?.can_manage_members && (
              <button type="button" className="dms-focus mt-2 flex w-full items-center justify-center rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-100" onClick={() => props.onAction('delete', props.workspace as Workspace)}>
                <TrashIcon size={14} className="mr-1.5" />
                Delete workspace
              </button>
            )}
            <WorkspaceCapabilitySettings
              workspace={props.workspace}
              canManage={Boolean(props.workspace.permissions?.can_manage_members)}
              onChanged={props.onRefreshWorkspace}
            />
          </div>
        )}
        {props.activeTab === 'trash' && props.storageDetail && (
          <div className="rounded-lg border border-slate-200 p-4">
            <p className="text-sm font-semibold text-slate-950">Trash storage</p>
            <p className="mt-2 text-2xl font-semibold text-slate-950">{formatBytes(props.storageDetail.trash_size_bytes)}</p>
            <p className="mt-1 text-xs text-slate-500">Trash still counts toward the owner account storage pool.</p>
          </div>
        )}
        {props.activeTab === 'versions' && props.storageDetail && (
          <div className="rounded-lg border border-slate-200 p-4">
            <p className="text-sm font-semibold text-slate-950">Version history storage</p>
            <p className="mt-2 text-2xl font-semibold text-slate-950">{formatBytes(props.storageDetail.version_history_size_bytes)}</p>
            <p className="mt-1 text-xs text-slate-500">Versions count until they are permanently deleted.</p>
          </div>
        )}
      </div>
    </aside>
  );
}

function StorageDetail({ detail, workspace }: { detail: WorkspaceStorageDetail; workspace: Workspace }): JSX.Element {
  const limit = workspaceLimit(workspace);
  const accountPct = pct(detail.account_storage_used_bytes, detail.account_storage_quota_bytes);
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-slate-200 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Workspace used storage</p>
        <p className="mt-2 text-2xl font-semibold text-slate-950">{formatBytes(detail.workspace_used_storage_bytes)}</p>
        <p className="mt-1 text-xs text-slate-500">{limit ? `${formatBytes(limit)} workspace limit` : 'Quota: Shared account storage'}</p>
      </div>
      <div className="rounded-lg border border-slate-200 p-4">
        <p className="text-sm font-semibold text-slate-950">Account storage shared by owner</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className={clsx('h-full rounded-full', accountPct >= 95 ? 'bg-red-600' : accountPct >= 80 ? 'bg-amber-500' : 'bg-sky-700')} style={{ width: `${accountPct}%` }} />
        </div>
        <p className="mt-2 text-xs text-slate-500">{formatBytes(detail.account_storage_used_bytes)} / {formatBytes(detail.account_storage_quota_bytes)}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {Object.entries(detail.by_file_type).map(([key, bytes]) => <Metric key={key} label={key.replace(/_/g, ' ')} value={formatBytes(bytes)} />)}
      </div>
      <div className="rounded-lg border border-slate-200 p-4">
        <p className="text-sm font-semibold text-slate-950">Largest files</p>
        <ul className="mt-3 space-y-2">
          {detail.largest_files.map((file) => (
            <li key={file.id} className="flex items-center justify-between gap-3 text-xs">
              <span className="truncate font-medium text-slate-700">{file.name}</span>
              <span className="shrink-0 text-slate-500">{formatBytes(file.size_bytes)}</span>
            </li>
          ))}
          {detail.largest_files.length === 0 && <li className="text-xs text-slate-500">No files found.</li>}
        </ul>
      </div>
    </div>
  );
}

function MembersDetail({ members }: { members: WorkspaceMember[] }): JSX.Element {
  return (
    <div className="rounded-lg border border-slate-200">
      <div className="border-b border-slate-100 px-3 py-2 text-sm font-semibold text-slate-950">Members</div>
      <ul className="divide-y divide-slate-100">
        {members.map((member) => (
          <li key={member.id} className="flex items-center gap-3 px-3 py-3 text-sm">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
              {(member.user?.name ?? member.user?.email ?? '?').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-slate-800">{member.user?.name ?? 'Unknown user'}</p>
              <p className="truncate text-xs text-slate-500">{member.user?.email ?? member.userId}</p>
            </div>
            <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold capitalize text-slate-600">{member.role}</span>
          </li>
        ))}
        {members.length === 0 && <li className="px-3 py-4 text-sm text-slate-500">No members found.</li>}
      </ul>
    </div>
  );
}

function PermissionsDetail({ permissions }: { permissions: WorkspacePermissions | null }): JSX.Element {
  const matrix = permissions?.matrix ?? [];
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200">
      <table className="w-full min-w-[560px] text-left text-xs">
        <thead className="bg-slate-50 text-slate-500">
          <tr>
            {['Role', 'View', 'Upload', 'Folder', 'Share', 'Delete', 'Permanent', 'Members', 'Quota', 'Audit'].map((header) => <th key={header} className="px-3 py-2 font-semibold">{header}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {matrix.map((row) => (
            <tr key={String(row.role)}>
              {['role', 'can_view', 'can_upload', 'can_create_folder', 'can_share_file', 'can_delete_file', 'can_permanent_delete', 'can_manage_members', 'can_edit_workspace_quota', 'can_view_audit_log'].map((key) => (
                <td key={key} className="px-3 py-2 capitalize text-slate-700">{key === 'role' ? String(row[key]) : row[key] ? 'Yes' : 'No'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AuditDetail({ items }: { items: AuditLog[] }): JSX.Element {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.id} className="rounded-lg border border-slate-200 p-3 text-xs">
          <p className="font-semibold text-slate-800">{item.action}</p>
          <p className="mt-1 text-slate-500">{item.resourceType} · {new Date(item.createdAt).toLocaleString()}</p>
        </li>
      ))}
      {items.length === 0 && <li className="rounded-lg border border-slate-200 p-4 text-sm text-slate-500">No audit events found.</li>}
    </ul>
  );
}

function WorkspaceEmptyState({ onCreate, compact = false }: { onCreate: () => void; compact?: boolean }): JSX.Element {
  return (
    <div className={clsx('flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-8 text-center', compact ? 'min-h-[240px]' : 'min-h-[360px]')}>
      <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
        <WorkspaceIcon size={22} />
      </div>
      <p className="mt-4 text-sm font-semibold text-slate-950">No workspace yet</p>
      <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">Create the first workspace for projects, departments, or teams. All owned workspaces share the account 5GB storage pool.</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" className="dms-button-primary" onClick={onCreate}>
          <PlusIcon size={14} />
          Create workspace
        </button>
        <button type="button" className="dms-button-secondary">
          Join by invite
        </button>
      </div>
    </div>
  );
}

function WorkspaceSkeleton(): JSX.Element {
  return (
    <div className="space-y-4 p-4">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 10 }).map((_, index) => <div key={index} className="dms-skeleton h-20" />)}
      </div>
      <div className="dms-skeleton h-24" />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => <div key={index} className="dms-skeleton h-52" />)}
      </div>
    </div>
  );
}
