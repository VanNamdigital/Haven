import { useCallback, useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { api } from '../../lib/api';
import { formatBytes } from '../../AppShared';
import { formatDateTime, formatErrorMessage, useI18n } from '../../lib/i18n';
import type { AdminSession, AdminUser, Workspace } from '../../lib/types';
import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  RefreshIcon,
  SearchIcon,
  UsersIcon,
} from '../icons';

function unwrap<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

type UserDetail = {
  user: AdminUser & {
    roles?: string[];
    lastLoginAt?: string;
  };
  workspaces?: Workspace[];
  sessions?: AdminSession[];
} & Partial<AdminUser> & { roles?: string[]; lastLoginAt?: string };

type AdminUserListResponse = AdminUser[] | { items?: AdminUser[]; total?: number };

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

export function UserAdminPanel({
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
  const { t, locale } = useI18n();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [expandedUser, setExpandedUser] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [userDetail, setUserDetail] = useState<UserDetail | null>(null);
  const [sessions, setSessions] = useState<AdminSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [allUsers, setAllUsers] = useState<AdminUser[]>([]);
  const onLoadingRef = useRef(onLoading);
  const onErrorRef = useRef(onError);
  onLoadingRef.current = onLoading;
  onErrorRef.current = onError;

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    onLoadingRef.current(true);
    onErrorRef.current(null);
    try {
      const params: Record<string, string | number> = { limit: 200 };
      if (search) params.search = search;
      if (statusFilter !== 'all') params.status = statusFilter;
      const response = await api.get('/admin/users', { params });
      const data = unwrap<AdminUserListResponse>(response.data);
      const items = Array.isArray(data) ? data : data.items ?? [];
      setUsers(items);
      if (statusFilter === 'all' && !search) {
        setAllUsers(items);
      }
    } catch (err) {
      const message = formatErrorMessage(err, locale);
      onErrorRef.current(message);
    } finally {
      setUsersLoading(false);
      onLoadingRef.current(false);
    }
  }, [search, statusFilter, locale]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const loadUserDetail = useCallback(
    async (userId: string) => {
      setDetailLoading(true);
      try {
        const response = await api.get(`/admin/users/${userId}`);
        const raw = unwrap<UserDetail>(response.data);
        const rawUser = raw?.user ?? raw;
        const user = {
          ...rawUser,
          id: String(rawUser?.id ?? userId),
          name: String(rawUser?.name ?? rawUser?.email ?? 'Unknown user'),
          email: String(rawUser?.email ?? ''),
          status: rawUser?.status ?? 'locked',
          storageQuotaBytes: String(rawUser?.storageQuotaBytes ?? '0'),
          storageUsedBytes: String(rawUser?.storageUsedBytes ?? '0'),
          teamId: rawUser?.teamId ?? null,
          teamQuotaBytes: rawUser?.teamQuotaBytes ?? null,
        } as UserDetail['user'];
        const detail: UserDetail = { ...raw, user };
        setUserDetail(detail);
        setSessions(detail.sessions ?? []);
      } catch {
        setUserDetail(null);
        setSessions([]);
      } finally {
        setDetailLoading(false);
      }
    },
    [],
  );

  const loadSessions = useCallback(async (userId: string) => {
    setSessionsLoading(true);
    try {
      const response = await api.get(`/admin/users/${userId}/sessions`);
      const data = unwrap<{ localSessions?: AdminSession[]; keycloakSessions?: AdminSession[] }>(response.data);
      setSessions([...(data.localSessions ?? []), ...(data.keycloakSessions ?? [])]);
    } catch {
      setSessions([]);
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  const toggleExpand = useCallback(
    (userId: string) => {
      if (expandedUser === userId) {
        setExpandedUser(null);
        return;
      }
      setExpandedUser(userId);
      void loadUserDetail(userId);
    },
    [expandedUser, loadUserDetail],
  );

  const updateStatus = useCallback(
    async (user: AdminUser, newStatus: AdminUser['status']) => {
      const confirmMap: Record<string, { title: string; description: string }> = {
        active: { title: 'Activate user', description: `Activate ${user.email}?` },
        deactivated: { title: 'Deactivate user', description: `Deactivate ${user.email}? They will not be able to log in.` },
        locked: { title: 'Lock user', description: `Lock ${user.email}? They will be blocked from access.` },
      };
      const confirmed = await dialog.confirm({
        title: confirmMap[newStatus].title,
        description: confirmMap[newStatus].description,
        confirmLabel: newStatus.charAt(0).toUpperCase() + newStatus.slice(1),
        destructive: newStatus === 'deactivated' || newStatus === 'locked',
      });
      if (!confirmed) return;
      try {
        await api.patch(`/admin/users/${user.id}/status`, { status: newStatus });
        showToast({ tone: 'success', title: 'Status updated', message: `${user.email} → ${newStatus}` });
        await loadUsers();
        if (expandedUser === user.id) {
          await loadUserDetail(user.id);
        }
      } catch (err) {
        showToast({
          tone: 'error',
          title: 'Status update failed',
          message: err instanceof Error ? err.message : 'Failed to update user status.',
        });
      }
    },
    [dialog, showToast, loadUsers, expandedUser, loadUserDetail],
  );

  const handleSetQuota = useCallback(
    async (user: AdminUser) => {
      const currentGb = user.storageQuotaBytes
        ? Math.round(Number(user.storageQuotaBytes) / (1024 * 1024 * 1024))
        : 5;
      const values = await dialog.prompt({
        title: 'Set user quota',
        description: `Update storage quota for ${user.email}.`,
        submitLabel: 'Save',
        fields: [
          { name: 'quotaGb', label: 'Quota (GB)', defaultValue: String(currentGb), required: true },
        ],
      });
      if (!values?.quotaGb) return;
      const gb = Number(values.quotaGb);
      if (!Number.isFinite(gb) || gb <= 0) return;
      try {
        await api.patch(`/admin/users/${user.id}/quota`, {
          storageQuotaBytes: Math.round(gb * 1024 * 1024 * 1024),
        });
        showToast({ tone: 'success', title: 'Quota updated', message: user.email });
        await loadUsers();
      } catch (err) {
        showToast({
          tone: 'error',
          title: 'Quota update failed',
          message: err instanceof Error ? err.message : 'Failed to update quota.',
        });
      }
    },
    [dialog, showToast, loadUsers],
  );

  const handleTransferData = useCallback(
    async (user: AdminUser) => {
      const targets = allUsers
        .filter((u) => u.id !== user.id && u.status === 'active')
        .map((u) => ({ value: u.id, label: `${u.name} <${u.email}>` }));
      if (targets.length === 0) {
        showToast({ tone: 'error', title: 'No target user', message: 'No active users available as transfer target.' });
        return;
      }
      const values = await dialog.prompt({
        title: 'Transfer user data',
        description: `Transfer owned workspaces from ${user.email} to another user.`,
        submitLabel: 'Transfer',
        fields: [
          { name: 'targetUserId', label: 'Target user', type: 'select', required: true, options: targets },
        ],
      });
      if (!values?.targetUserId) return;
      try {
        const res = await api.post(`/admin/users/${user.id}/transfer-data`, {
          targetUserId: values.targetUserId,
        });
        const result = unwrap<{ transferredWorkspaces?: number }>(res.data);
        showToast({
          tone: 'success',
          title: 'Data transferred',
          message: `${result.transferredWorkspaces ?? 0} workspaces transferred.`,
        });
        await loadUsers();
      } catch (err) {
        showToast({
          tone: 'error',
          title: 'Transfer failed',
          message: err instanceof Error ? err.message : 'Failed to transfer data.',
        });
      }
    },
    [allUsers, dialog, showToast, loadUsers],
  );

  const revokeSession = useCallback(
    async (userId: string, sessionId: string) => {
      try {
        await api.post(`/admin/users/${userId}/sessions/revoke`, { sessionId });
        showToast({ tone: 'success', title: 'Session revoked' });
        await loadSessions(userId);
      } catch (err) {
        showToast({
          tone: 'error',
          title: 'Revoke failed',
          message: err instanceof Error ? err.message : 'Failed to revoke session.',
        });
      }
    },
    [showToast, loadSessions],
  );

  const revokeAllSessions = useCallback(
    async (userId: string) => {
      const confirmed = await dialog.confirm({
        title: 'Revoke all sessions',
        description: 'Sign this user out from all sessions?',
        confirmLabel: 'Revoke all',
        destructive: true,
      });
      if (!confirmed) return;
      try {
        await api.post(`/admin/users/${userId}/sessions/revoke`);
        showToast({ tone: 'success', title: 'All sessions revoked' });
        await loadSessions(userId);
      } catch (err) {
        showToast({
          tone: 'error',
          title: 'Revoke failed',
          message: err instanceof Error ? err.message : 'Failed to revoke sessions.',
        });
      }
    },
    [dialog, showToast, loadSessions],
  );

  const storagePercent = useCallback((user: AdminUser) => {
    const used = Number(user.storageUsedBytes ?? 0);
    const quota = Number(user.storageQuotaBytes ?? 0);
    if (!Number.isFinite(used) || !Number.isFinite(quota) || quota <= 0) return 0;
    return Math.min(100, Math.round((used / quota) * 100));
  }, []);

  const statusBadge = (status: AdminUser['status']): { className: string; label: string } => {
    switch (status) {
      case 'active':
        return { className: 'bg-emerald-50 text-emerald-700 ring-emerald-100', label: 'Active' };
      case 'deactivated':
        return { className: 'bg-amber-50 text-amber-700 ring-amber-100', label: 'Deactivated' };
      case 'locked':
      default:
        return { className: 'bg-red-50 text-red-700 ring-red-100', label: 'Locked' };
    }
  };

  if (usersLoading && users.length === 0) {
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
              placeholder={t(locale, 'admin.users.search')}
              className="dms-focus h-10 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800"
            />
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700"
          >
            <option value="all">{t(locale, 'admin.users.filterAll')}</option>
            <option value="active">Active</option>
            <option value="deactivated">Deactivated</option>
            <option value="locked">Locked</option>
          </select>
          <button type="button" className="dms-button-secondary h-10" onClick={() => void loadUsers()}>
            <RefreshIcon size={14} />
            {t(locale, 'common.refresh')}
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {users.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 text-slate-500">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
              <UsersIcon size={22} />
            </div>
            <p className="text-sm font-semibold text-slate-950">{t(locale, 'admin.users.noUsers')}</p>
            <p className="mt-1 text-sm text-slate-500">Try adjusting your search or filters.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {users.map((user) => {
              const status = statusBadge(user.status);
              const pct = storagePercent(user);
              const isExpanded = expandedUser === user.id;
              return (
                <div key={user.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
                    onClick={() => toggleExpand(user.id)}
                  >
                    {isExpanded ? (
                       <ChevronDownIcon size={14} className="shrink-0 text-slate-400" />
                    ) : (
                      <ChevronRightIcon size={14} className="shrink-0 text-slate-400" />
                    )}
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                      {(user.name || user.email).slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-950">{user.name}</p>
                      <p className="truncate text-xs text-slate-500">{user.email}</p>
                    </div>
                    <span
                      className={clsx(
                        'shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ring-1',
                        status.className,
                      )}
                    >
                      {status.label}
                    </span>
                    <span className="hidden shrink-0 text-xs text-slate-500 sm:block">
                      {formatBytes(user.storageUsedBytes)}
                    </span>
                    <select
                      value=""
                      onChange={(e) => {
                        const val = e.target.value as AdminUser['status'];
                        e.currentTarget.value = '';
                        if (val) void updateStatus(user, val);
                      }}
                      className="dms-focus shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <option value="">{t(locale, 'admin.users.actions')}</option>
                      {user.status !== 'active' && <option value="active">{t(locale, 'admin.users.activate')}</option>}
                      {user.status !== 'deactivated' && <option value="deactivated">{t(locale, 'admin.users.deactivate')}</option>}
                      {user.status !== 'locked' && <option value="locked">{t(locale, 'admin.users.lock')}</option>}
                    </select>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-4">
                      {detailLoading ? (
                        <div className="space-y-2">
                          <div className="dms-skeleton h-6 w-1/3" />
                          <div className="dms-skeleton h-10 w-full" />
                          <div className="dms-skeleton h-10 w-full" />
                        </div>
                      ) : userDetail ? (
                        <div className="space-y-4">
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <Metric label={t(locale, 'admin.users.name')} value={userDetail.user.name} />
                            <Metric label={t(locale, 'admin.users.email')} value={userDetail.user.email} />
                            <Metric
                              label={t(locale, 'admin.users.roles')}
                              value={
                                userDetail.user.roles && userDetail.user.roles.length > 0
                                  ? userDetail.user.roles.join(', ')
                                  : '-'
                              }
                            />
                            <Metric
                              label={t(locale, 'admin.users.lastLogin')}
                              value={
                                userDetail.user.lastLoginAt
                                  ? formatDateTime(userDetail.user.lastLoginAt, locale)
                                  : '-'
                              }
                            />
                          </div>

                          <div className="rounded-lg border border-slate-200 bg-white p-4">
                            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'admin.users.storageUsage')}</p>
                            <div className="flex items-center justify-between text-sm">
                              <span>{formatBytes(user.storageUsedBytes)}</span>
                              <span className="text-slate-500">{formatBytes(user.storageQuotaBytes)} quota</span>
                            </div>
                            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={clsx(
                                  'h-full rounded-full',
                                  pct >= 95 ? 'bg-red-600' : pct >= 80 ? 'bg-amber-500' : 'bg-sky-700',
                                )}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <p className="mt-1 text-xs text-slate-500">{pct}% used</p>
                          </div>

                          {userDetail.workspaces && userDetail.workspaces.length > 0 && (
                            <div className="rounded-lg border border-slate-200 bg-white">
                              <div className="border-b border-slate-100 px-3 py-2 text-sm font-semibold text-slate-950">
                                {t(locale, 'admin.users.workspaces')} ({userDetail.workspaces.length})
                              </div>
                              <ul className="divide-y divide-slate-100">
                                {userDetail.workspaces.map((ws) => (
                                  <li key={ws.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                                    <span className="truncate font-medium text-slate-700">{ws.name}</span>
                                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] capitalize text-slate-600">
                                      {ws.type}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          <div className="rounded-lg border border-slate-200 bg-white">
                            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
                              <p className="text-sm font-semibold text-slate-950">
                                {t(locale, 'admin.users.sessions')} ({sessions.length})
                              </p>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  className="dms-button-secondary px-2 py-1 text-xs"
                                  onClick={() => void loadSessions(user.id)}
                                  disabled={sessionsLoading}
                                >
                                  {sessionsLoading ? t(locale, 'common.loading') : t(locale, 'common.refresh')}
                                </button>
                                {sessions.length > 0 && (
                                  <button
                                    type="button"
                                    className="px-2 py-1 text-xs font-semibold text-red-600 hover:text-red-700"
                                    onClick={() => void revokeAllSessions(user.id)}
                                  >
                                    {t(locale, 'admin.users.revokeAllSessions')}
                                  </button>
                                )}
                              </div>
                            </div>
                            {sessions.length === 0 ? (
                              <p className="px-3 py-4 text-sm text-slate-500">{t(locale, 'admin.users.noSessions')}</p>
                            ) : (
                              <ul className="divide-y divide-slate-100">
                                {sessions.map((session) => (
                                  <li
                                    key={session.id}
                                    className="flex items-center justify-between gap-3 px-3 py-2"
                                  >
                                    <div className="min-w-0 text-xs">
                                      <p className="font-medium text-slate-700">
                                        {session.ipAddress ?? session.id}
                                      </p>
                                      <p className="truncate text-slate-500">
                                        {session.userAgent ?? session.keycloakSessionId ?? 'Keycloak session'}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      className="text-xs font-semibold text-red-600 hover:text-red-700"
                                      onClick={() => void revokeSession(user.id, session.id)}
                                    >
                                      {t(locale, 'admin.users.revokeSession')}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              className="dms-button-secondary px-3 py-1.5 text-xs"
                              onClick={() => void handleSetQuota(user)}
                            >
                              {t(locale, 'admin.users.setQuota')}
                            </button>
                            <button
                              type="button"
                              className="dms-button-secondary px-3 py-1.5 text-xs"
                              onClick={() => void handleTransferData(user)}
                            >
                              {t(locale, 'admin.users.transferData')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-sm text-red-600">
                          <AlertTriangleIcon size={16} />
                          Failed to load user details
                        </div>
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
