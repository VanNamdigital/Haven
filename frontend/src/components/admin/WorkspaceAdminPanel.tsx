import { useCallback, useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { api } from '../../lib/api';
import { formatBytes } from '../../AppShared';
import { formatDateTime, formatErrorMessage, useI18n } from '../../lib/i18n';
import type { Workspace, WorkspaceMember } from '../../lib/types';
import { WorkspacePresetSettings } from '../../features/presets/WorkspacePresetSettings';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
  WorkspaceIcon,
} from '../icons';

function unwrap<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

type AdminWorkspaceDetail = Workspace & {
  members?: WorkspaceMember[];
};

type AdminWorkspaceListResponse = Workspace[] | { items?: Workspace[]; total?: number };

type Dialogs = {
  prompt: (options: {
    title: string;
    description?: string;
    submitLabel?: string;
    fields: Array<
      | { name: string; label: string; defaultValue?: string; placeholder?: string; required?: boolean; type?: 'text' | 'email' | 'password' | 'number' | 'textarea' }
      | { name: string; label: string; defaultValue?: string; required?: boolean; type: 'select'; options: Array<{ value: string; label: string }> }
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

export function WorkspaceAdminPanel({
  dialog,
  showToast,
  onLoading,
  onError,
}: {
  dialog: Dialogs;
  showToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; message?: string }) => void;
  onLoading: (loading: boolean) => void;
  onError: (error: string | null) => void;
}): JSX.Element {
  const { locale, t } = useI18n();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [expandedWs, setExpandedWs] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [workspaceDetail, setWorkspaceDetail] = useState<AdminWorkspaceDetail | null>(null);
  const onLoadingRef = useRef(onLoading);
  const onErrorRef = useRef(onError);
  onLoadingRef.current = onLoading;
  onErrorRef.current = onError;

  const loadWorkspaces = useCallback(async () => {
    setLoading(true);
    onLoadingRef.current(true);
    onErrorRef.current(null);
    try {
      const params: Record<string, string | number> = { limit: 200 };
      if (search) params.search = search;
      if (typeFilter) params.type = typeFilter;
      if (statusFilter !== 'all') params.status = statusFilter;
      const response = await api.get('/admin/workspaces', { params });
      const data = unwrap<AdminWorkspaceListResponse>(response.data);
      setWorkspaces(Array.isArray(data) ? data : data.items ?? []);
    } catch (err) {
      const message = formatErrorMessage(err, locale);
      onErrorRef.current(message);
    } finally {
      setLoading(false);
      onLoadingRef.current(false);
    }
  }, [search, typeFilter, statusFilter, locale]);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  const loadDetail = useCallback(async (workspaceId: string) => {
    setDetailLoading(true);
    try {
      const response = await api.get(`/admin/workspaces/${workspaceId}`);
      const raw = unwrap<AdminWorkspaceDetail>(response.data);
      const detail: AdminWorkspaceDetail = {
        ...raw,
        members: Array.isArray(raw.members)
          ? raw.members.filter(Boolean).map((member) => ({
              ...member,
              user: member.user ?? {
                id: member.userId,
                name: member.name ?? null,
                email: member.email ?? null,
              },
            }))
          : [],
      };
      setWorkspaceDetail(detail);
    } catch {
      setWorkspaceDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const toggleExpand = useCallback(
    (workspaceId: string) => {
      if (expandedWs === workspaceId) {
        setExpandedWs(null);
        return;
      }
      setExpandedWs(workspaceId);
      void loadDetail(workspaceId);
    },
    [expandedWs, loadDetail],
  );

  const archiveWorkspace = useCallback(
    async (ws: Workspace) => {
      const confirmed = await dialog.confirm({
        title: t(locale, 'admin.workspaces.archiveWorkspace'),
        description: `${t(locale, 'admin.workspaces.confirmArchive')} (${ws.name})`,
        confirmLabel: t(locale, 'admin.workspaces.archive'),
      });
      if (!confirmed) return;
      try {
        await api.post(`/admin/workspaces/${ws.id}/archive`);
        showToast({ tone: 'success', title: t(locale, 'admin.workspaces.archiveWorkspace'), message: ws.name });
        await loadWorkspaces();
      } catch (err) {
        showToast({
          tone: 'error',
          title: t(locale, 'admin.workspaces.archiveWorkspace'),
          message: formatErrorMessage(err, locale),
        });
      }
    },
    [dialog, showToast, loadWorkspaces, locale, t],
  );

  const restoreWorkspace = useCallback(
    async (ws: Workspace) => {
      const confirmed = await dialog.confirm({
        title: t(locale, 'admin.workspaces.restore'),
        description: `${t(locale, 'admin.workspaces.confirmRestore')} (${ws.name})`,
        confirmLabel: t(locale, 'admin.workspaces.restore'),
      });
      if (!confirmed) return;
      try {
        await api.post(`/admin/workspaces/${ws.id}/restore`);
        showToast({ tone: 'success', title: t(locale, 'admin.workspaces.restore'), message: ws.name });
        await loadWorkspaces();
      } catch (err) {
        showToast({
          tone: 'error',
          title: t(locale, 'admin.workspaces.restore'),
          message: formatErrorMessage(err, locale),
        });
      }
    },
    [dialog, showToast, loadWorkspaces, locale, t],
  );

  const deleteWorkspace = useCallback(
    async (ws: Workspace) => {
      const confirmed = await dialog.confirm({
        title: t(locale, 'admin.workspaces.deleteWorkspace'),
        description: `${ws.name}: ${t(locale, 'admin.workspaces.confirmDelete')}`,
        confirmLabel: t(locale, 'admin.workspaces.delete'),
        destructive: true,
      });
      if (!confirmed) return;
      try {
        await api.delete(`/admin/workspaces/${ws.id}`);
        showToast({ tone: 'success', title: t(locale, 'admin.workspaces.deleteWorkspace'), message: ws.name });
        await loadWorkspaces();
      } catch (err) {
        showToast({
          tone: 'error',
          title: t(locale, 'admin.workspaces.deleteWorkspace'),
          message: formatErrorMessage(err, locale),
        });
      }
    },
    [dialog, showToast, loadWorkspaces, locale, t],
  );

  const transferOwner = useCallback(
    async (ws: Workspace) => {
      const members = workspaceDetail?.members ?? [];
      const memberOptions = members
        .filter((m: WorkspaceMember) => m.role !== 'owner')
        .map((m: WorkspaceMember) => ({
          value: m.userId,
          label: `${m.user?.name ?? m.userId} <${m.user?.email ?? ''}>`,
        }));
      if (memberOptions.length === 0) {
        showToast({
          tone: 'error',
          title: t(locale, 'admin.workspaces.transferOwner'),
          message: t(locale, 'admin.workspaces.selectOwner'),
        });
        return;
      }
      const values = await dialog.prompt({
        title: t(locale, 'admin.workspaces.transferOwner'),
        description: `${ws.name}: ${t(locale, 'admin.workspaces.confirmTransferOwner')}`,
        submitLabel: t(locale, 'admin.workspaces.transferOwner'),
        fields: [
          { name: 'newOwnerId', label: t(locale, 'admin.workspaces.owner'), type: 'select', required: true, options: memberOptions },
        ],
      });
      if (!values?.newOwnerId) return;
      try {
        await api.post(`/admin/workspaces/${ws.id}/transfer-owner`, {
          newOwnerId: values.newOwnerId,
        });
        showToast({ tone: 'success', title: t(locale, 'admin.workspaces.transferOwner') });
        await loadWorkspaces();
        void loadDetail(ws.id);
      } catch (err) {
        showToast({
          tone: 'error',
          title: t(locale, 'admin.workspaces.transferOwner'),
          message: formatErrorMessage(err, locale),
        });
      }
    },
    [dialog, showToast, loadWorkspaces, workspaceDetail, loadDetail, locale, t],
  );

  const isArchived = (ws: Workspace): boolean => {
    return ws.isArchived === true || ws.is_archived === true;
  };

  const ownerName = (ws: Workspace): string => {
    return ws.owner?.name || ws.owner?.email || 'Unknown';
  };

  const memberCount = (ws: Workspace): number => {
    return ws.memberCount ?? ws.member_count ?? 0;
  };

  if (loading && workspaces.length === 0) {
    return <></>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-slate-100 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative min-w-0 flex-1">
            <SearchIcon size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(locale, 'admin.workspaces.search')}
              className="dms-focus h-10 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800"
            />
          </label>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700"
          >
            <option value="">{t(locale, 'admin.workspaces.filterAllTypes')}</option>
            <option value="project">Project</option>
            <option value="organization">Organization</option>
            <option value="department">Department</option>
            <option value="team">Team</option>
            <option value="personal">Personal</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700"
          >
            <option value="all">{t(locale, 'admin.workspaces.filterAll')}</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>
          <button type="button" className="dms-button-secondary h-10" onClick={() => void loadWorkspaces()}>
            <RefreshIcon size={14} />
            {t(locale, 'common.refresh')}
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {workspaces.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 text-slate-500">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
              <WorkspaceIcon size={22} />
            </div>
            <p className="text-sm font-semibold text-slate-950">{t(locale, 'admin.workspaces.noWorkspaces')}</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {workspaces.map((ws) => {
              const archived = isArchived(ws);
              const expanded = expandedWs === ws.id;
              return (
                <div key={ws.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
                    onClick={() => toggleExpand(ws.id)}
                  >
                    {expanded ? (
                      <ChevronDownIcon size={14} className="shrink-0 text-slate-400" />
                    ) : (
                      <ChevronRightIcon size={14} className="shrink-0 text-slate-400" />
                    )}
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
                      style={{ backgroundColor: ws.color ?? '#0f6cbd' }}
                    >
                      <WorkspaceIcon size={15} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-950">{ws.name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {ws.type} · {ownerName(ws)}
                      </p>
                    </div>
                    <span className="hidden shrink-0 text-xs text-slate-500 sm:block">{memberCount(ws)} {t(locale, 'admin.workspaces.members').toLowerCase()}</span>
                    <span className="hidden shrink-0 text-xs text-slate-500 sm:block">
                      {formatBytes(ws.storageUsedBytes)}
                    </span>
                    <span
                      className={clsx(
                        'shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ring-1',
                        archived
                          ? 'bg-amber-50 text-amber-700 ring-amber-100'
                          : 'bg-emerald-50 text-emerald-700 ring-emerald-100',
                      )}
                    >
                      {archived ? t(locale, 'admin.workspaces.archive') : 'Active'}
                    </span>
                  </button>

                  {expanded && (
                    <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-4">
                      {detailLoading ? (
                        <div className="space-y-2">
                          <div className="dms-skeleton h-6 w-1/3" />
                          <div className="dms-skeleton h-10 w-full" />
                          <div className="dms-skeleton h-10 w-full" />
                        </div>
                      ) : workspaceDetail?.id === ws.id ? (
                        <div className="space-y-4">
                          <WorkspacePresetSettings key={ws.id} workspaceId={ws.id} workspaceName={ws.name} />
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <Metric label={t(locale, 'admin.workspaces.name')} value={workspaceDetail.name} />
                            <Metric label={t(locale, 'admin.workspaces.type')} value={workspaceDetail.type} />
                            <Metric label={t(locale, 'admin.workspaces.owner')} value={ownerName(workspaceDetail)} />
                            <Metric
                              label={t(locale, 'common.created')}
                              value={
                                workspaceDetail.createdAt
                                  ? formatDateTime(workspaceDetail.createdAt, locale, 'UTC')
                                  : '-'
                              }
                            />
                          </div>

                          <div className="rounded-lg border border-slate-200 bg-white p-4">
                            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'admin.workspaces.storageUsage')}</p>
                            <div className="flex items-center justify-between text-sm">
                              <span>{formatBytes(workspaceDetail.storageUsedBytes)}</span>
                              <span className="text-slate-500">
                                {formatBytes(workspaceDetail.storageQuotaBytes)} {t(locale, 'admin.quotas.quota').toLowerCase()}
                              </span>
                            </div>
                          </div>

                          {workspaceDetail.members && workspaceDetail.members.length > 0 && (
                            <div className="rounded-lg border border-slate-200 bg-white">
                              <div className="border-b border-slate-100 px-3 py-2 text-sm font-semibold text-slate-950">
                                {t(locale, 'admin.workspaces.members')} ({workspaceDetail.members.length})
                              </div>
                              <ul className="divide-y divide-slate-100">
                                {workspaceDetail.members.map((member: WorkspaceMember) => (
                                   <li
                                    key={member.id}
                                    className="flex items-center gap-3 px-3 py-2 text-sm"
                                  >
                                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                                      {(member.user?.name ?? member.user?.email ?? '?').slice(0, 1).toUpperCase()}
                                    </div>
                                    <span className="truncate text-slate-700">
                                      {member.user?.name ?? member.user?.email ?? member.userId}
                                    </span>
                                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-600">
                                      {member.role}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          <div className="flex flex-wrap gap-2">
                            {archived ? (
                              <button
                                type="button"
                                className="dms-button-secondary px-3 py-1.5 text-xs"
                                onClick={() => void restoreWorkspace(ws)}
                              >
                                {t(locale, 'admin.workspaces.restore')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="dms-button-secondary px-3 py-1.5 text-xs"
                                onClick={() => void archiveWorkspace(ws)}
                              >
                                {t(locale, 'admin.workspaces.archive')}
                              </button>
                            )}
                            <button
                              type="button"
                              className="dms-button-secondary px-3 py-1.5 text-xs"
                              onClick={() => void transferOwner(ws)}
                            >
                              {t(locale, 'admin.workspaces.transferOwner')}
                            </button>
                            <button
                              type="button"
                              className="dms-button-secondary px-3 py-1.5 text-xs text-red-700 hover:border-red-200 hover:bg-red-50"
                              onClick={() => void deleteWorkspace(ws)}
                            >
                              <TrashIcon size={13} />
                              {t(locale, 'admin.workspaces.delete')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-red-600">{t(locale, 'errors.generic')}</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold text-slate-950">{value}</p>
    </div>
  );
}
