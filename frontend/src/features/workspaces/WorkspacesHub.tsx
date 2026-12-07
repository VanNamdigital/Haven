import { useMemo, useState } from 'react';
import type { Workspace } from '../../lib/types';
import { formatBytes } from '../../AppShared';
import { useDialog, useToast } from '../../components/AppFeedback';
import { ClockIcon, FolderIcon, PlusIcon, RefreshIcon, SearchIcon, TrashIcon, UsersIcon, WorkspaceIcon } from '../../components/icons';
import { api } from '../../lib/api';
import { PresetPickerModal } from '../presets/PresetPickerModal';
import { formatErrorMessage, useI18n } from '../../lib/i18n';

 type WorkspaceFilter = 'all' | 'managed' | 'joined' | string;

type WorkspacesHubProps = {
  workspaces: Workspace[];
  loading: boolean;
  error?: string | null;
  onRefresh: () => void | Promise<void>;
  onOpenWorkspace: (workspaceId: string) => void;
  onWorkspaceDeleted?: (workspaceId: string) => void | Promise<void>;
  onWorkspaceCreated: (workspace: Workspace) => void | Promise<void>;
};

export function WorkspacesHub({
  workspaces,
  loading,
  error,
  onRefresh,
  onOpenWorkspace,
  onWorkspaceDeleted,
  onWorkspaceCreated,
}: WorkspacesHubProps): JSX.Element {
  const dialog = useDialog();
  const { showToast } = useToast();
  const { locale } = useI18n();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<WorkspaceFilter>('all');
  const [presetPickerOpen, setPresetPickerOpen] = useState(false);
  const presets = useMemo(() => {
    const entries = new Map<string, string>();
    workspaces.forEach((workspace) => {
      const key = workspace.preset?.key;
      if (key) entries.set(key, workspace.preset?.name ?? key);
    });
    return [...entries.entries()].sort((left, right) => left[1].localeCompare(right[1]));
  }, [workspaces]);
  const handleDeleteWorkspace = async (workspace: Workspace): Promise<void> => {
    const confirmed = await dialog.confirm({
      title: 'Delete workspace',
      description: `Permanently delete "${workspace.name}"? This is only allowed after all files have been removed.`,
      confirmLabel: 'Delete workspace',
      destructive: true,
    });
    if (!confirmed) return;

    try {
      await api.delete(`/workspaces/${workspace.id}`);
      showToast({ tone: 'success', title: 'Workspace deleted', message: workspace.name });
      if (onWorkspaceDeleted) await onWorkspaceDeleted(workspace.id);
      else await onRefresh();
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Workspace was not deleted',
        message: formatErrorMessage(err, locale),
      });
    }
  };

  const filteredWorkspaces = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return workspaces.filter((workspace) => {
      const role = workspace.currentUserRole ?? workspace.current_user_role ?? '';
      const matchesSearch = !query || [workspace.name, workspace.description, workspace.preset?.name, workspace.preset?.key]
        .some((value) => value?.toLocaleLowerCase().includes(query));
      const matchesFilter = filter === 'all'
        || (filter === 'managed' && ['owner', 'manager'].includes(role.toLocaleLowerCase()))
        || (filter === 'joined' && !['owner', 'manager'].includes(role.toLocaleLowerCase()))
        || workspace.preset?.key === filter;
      return matchesSearch && matchesFilter;
    });
  }, [filter, search, workspaces]);

  return (
    <section className="dms-panel flex min-h-0 flex-1 flex-col overflow-hidden" aria-labelledby="workspaces-hub-title">
      <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">Dự án của bạn</p>
            <h1 id="workspaces-hub-title" className="mt-1 text-xl font-semibold text-slate-950">Không gian làm việc</h1>
            <p className="mt-1 text-sm text-slate-500">Chọn một dự án để mở môi trường làm việc chuyên biệt.</p>
          </div>
          <button type="button" onClick={() => setPresetPickerOpen(true)} className="dms-button-primary h-10">
            <PlusIcon size={15} /> Tạo Workspace mới
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-end">
          <label className="block min-w-0 flex-1 text-xs font-semibold text-slate-600">
            Tìm dự án
            <span className="relative mt-1 block">
              <SearchIcon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
                className="dms-focus h-10 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-base font-normal text-slate-900 placeholder:text-slate-400"
                placeholder="Tên dự án, mô tả hoặc preset"
              />
            </span>
          </label>
          <label className="block w-full text-xs font-semibold text-slate-600 md:w-60">
            Lọc dự án
            <select value={filter} onChange={(event) => setFilter(event.currentTarget.value)} className="dms-focus mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm font-normal text-slate-800">
              <option value="all">Tất cả dự án</option>
              <option value="managed">Tôi quản lý</option>
              <option value="joined">Tôi tham gia</option>
              {presets.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
        {loading && (
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3" role="status" aria-label="Đang tải danh sách dự án">
            {[0, 1, 2].map((item) => <div key={item} className="dms-panel-muted h-48 animate-pulse" />)}
          </div>
        )}
        {!loading && error && (
          <div className="dms-state-card dms-panel-muted" role="alert">
            <p className="text-sm font-semibold text-slate-900">Không thể tải danh sách dự án</p>
            <p className="mt-1 text-sm text-slate-500">{error}</p>
            <button type="button" onClick={() => void onRefresh()} className="dms-button-secondary mt-4"><RefreshIcon size={14} /> Thử lại</button>
          </div>
        )}
        {!loading && !error && workspaces.length === 0 && (
          <div className="dms-state-card dms-panel-muted">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-white text-slate-500 ring-1 ring-slate-200"><WorkspaceIcon size={20} /></div>
            <p className="text-sm font-semibold text-slate-950">Chưa có dự án nào</p>
            <p className="mt-1 text-sm text-slate-500">Tạo một workspace từ preset để bắt đầu cộng tác.</p>
            <button type="button" onClick={() => setPresetPickerOpen(true)} className="dms-button-primary mt-4"><PlusIcon size={15} /> Tạo Workspace mới</button>
          </div>
        )}
        {!loading && !error && workspaces.length > 0 && filteredWorkspaces.length === 0 && (
          <div className="dms-state-card dms-panel-muted">
            <p className="text-sm font-semibold text-slate-950">Không tìm thấy dự án phù hợp</p>
            <p className="mt-1 text-sm text-slate-500">Thử đổi từ khóa hoặc bộ lọc.</p>
          </div>
        )}
        {!loading && !error && filteredWorkspaces.length > 0 && (
          <>
            <p className="mb-3 text-xs font-medium text-slate-500" aria-live="polite">{filteredWorkspaces.length} dự án</p>
            <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {filteredWorkspaces.map((workspace) => <WorkspaceCard key={workspace.id} workspace={workspace} onOpen={() => onOpenWorkspace(workspace.id)} onDelete={onWorkspaceDeleted ? () => handleDeleteWorkspace(workspace) : undefined} />)}
            </div>
          </>
        )}
      </div>

      {presetPickerOpen && (
        <PresetPickerModal
          createWorkspace
          onClose={() => setPresetPickerOpen(false)}
          onWorkspaceCreated={async (workspace) => {
            await onWorkspaceCreated(workspace);
            setPresetPickerOpen(false);
          }}
        />
      )}
    </section>
  );
}

function WorkspaceCard({ workspace, onOpen, onDelete }: { workspace: Workspace; onOpen: () => void; onDelete?: () => void }): JSX.Element {
  const role = workspace.currentUserRole ?? workspace.current_user_role ?? 'Thành viên';
  const memberCount = workspace.memberCount ?? workspace.member_count ?? 0;
  const used = workspace.storageUsedBytes ?? workspace.storage_used_bytes ?? '0';
  const quota = workspace.quotaLimitBytes ?? workspace.quota_limit_bytes ?? workspace.storageQuotaBytes ?? workspace.accountStorageQuotaBytes ?? workspace.account_storage_quota_bytes;
  const activity = workspace.lastActivityAt ?? workspace.last_activity_at ?? workspace.updatedAt ?? workspace.updated_at;
  const avatar = workspace.avatarUrl ?? workspace.avatar_url;

  return (
    <article className="dms-panel-muted flex min-w-0 flex-col overflow-hidden transition-colors hover:border-slate-300">
      <div className="h-1.5" style={{ backgroundColor: workspace.color ?? '#0f6cbd' }} />
      <div className="flex flex-1 flex-col p-4">
        <div className="flex min-w-0 items-start gap-3">
          {avatar ? (
            <img src={avatar} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
          ) : (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ backgroundColor: workspace.color ?? '#0f6cbd' }} aria-hidden="true">
              {workspace.name.slice(0, 2).toLocaleUpperCase()}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold text-slate-950" title={workspace.name}>{workspace.name}</h2>
            <p className="mt-0.5 truncate text-xs capitalize text-slate-500">{role}</p>
          </div>
        </div>
        <p className="mt-3 line-clamp-2 min-h-10 text-sm leading-5 text-slate-600">{workspace.description || 'Không có mô tả dự án.'}</p>
        <div className="mt-3 flex min-w-0 flex-wrap gap-1.5">
          <span className="max-w-full truncate rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800" title={workspace.preset?.name ?? workspace.preset?.key ?? workspace.solutionProfile ?? workspace.solution_profile ?? 'Workspace'}>
            {workspace.preset?.name ?? workspace.preset?.key ?? workspace.solutionProfile ?? workspace.solution_profile ?? 'Workspace'}
          </span>
          {workspace.preset?.uiModules.slice(0, 2).map((module) => <span key={module.key} className="rounded-full bg-white px-2.5 py-1 text-xs text-slate-600 ring-1 ring-slate-200">{module.label ?? module.key}</span>)}
          {(workspace.preset?.uiModules.length ?? 0) > 2 && <span className="rounded-full bg-white px-2.5 py-1 text-xs text-slate-500 ring-1 ring-slate-200">+{(workspace.preset?.uiModules.length ?? 0) - 2}</span>}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-xs text-slate-500">
          <span className="flex min-w-0 items-center gap-1.5"><UsersIcon size={14} /><span className="truncate">{memberCount} thành viên</span></span>
          <span className="flex min-w-0 items-center gap-1.5"><FolderIcon size={14} /><span className="truncate" title={`${formatBytes(used)} / ${formatBytes(quota)}`}>{formatBytes(used)} / {formatBytes(quota)}</span></span>
          <span className="col-span-2 flex min-w-0 items-center gap-1.5"><ClockIcon size={14} /><span className="truncate">Hoạt động {activity ? new Date(activity).toLocaleDateString() : 'chưa ghi nhận'}</span></span>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button type="button" onClick={onOpen} className="dms-button-secondary min-h-10 flex-1 justify-center">Mở dự án</button>
          {onDelete && workspace.permissions?.can_manage_members && (
            <button type="button" onClick={onDelete} title="Xóa không gian làm việc" aria-label={`Xóa workspace ${workspace.name}`} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-red-500">
              <TrashIcon size={16} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
