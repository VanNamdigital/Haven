import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { formatDateTime } from '../../lib/i18n';
import type { SpecialAccessRequest } from '../../lib/types';
import { PlusIcon, RefreshIcon } from '../icons';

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
    destructive?: boolean;
  }) => Promise<boolean>;
};

function unwrap<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

export function SpecialAccessAdminPanel({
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
  const [requests, setRequests] = useState<SpecialAccessRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const onLoadingRef = useRef(onLoading);
  const onErrorRef = useRef(onError);
  onLoadingRef.current = onLoading;
  onErrorRef.current = onError;

  const load = useCallback(async () => {
    setLoading(true);
    onLoadingRef.current(true);
    onErrorRef.current(null);
    try {
      const response = await api.get('/admin/special-access-requests');
      const data = unwrap<SpecialAccessRequest[]>(response.data);
      setRequests(Array.isArray(data) ? data : []);
    } catch (error) {
      onErrorRef.current(error instanceof Error ? error.message : 'Failed to load special access requests.');
    } finally {
      setLoading(false);
      onLoadingRef.current(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createRequest = useCallback(async () => {
    const values = await dialog.prompt({
      title: 'Request special access',
      description: 'Create temporary, audited access for personal-drive support.',
      submitLabel: 'Request',
      fields: [
        {
          name: 'targetType',
          label: 'Target type',
          type: 'select',
          required: true,
          options: [
            { value: 'user', label: 'User personal data' },
            { value: 'workspace', label: 'Workspace' },
          ],
        },
        { name: 'targetId', label: 'Target user/workspace ID', required: true },
        { name: 'permissions', label: 'Permissions', defaultValue: 'edit, delete, share', required: true },
        { name: 'reason', label: 'Reason', type: 'textarea', required: true },
      ],
    });
    if (!values?.targetId || !values.permissions || !values.reason) return;
    try {
      await api.post('/admin/special-access-requests', {
        targetType: values.targetType === 'workspace' ? 'workspace' : 'user',
        targetUserId: values.targetType === 'workspace' ? undefined : values.targetId,
        targetWorkspaceId: values.targetType === 'workspace' ? values.targetId : undefined,
        permissions: values.permissions.split(',').map((item) => item.trim()).filter(Boolean),
        reason: values.reason.trim(),
      });
      showToast({ tone: 'success', title: 'Special access requested' });
      await load();
    } catch (error) {
      showToast({ tone: 'error', title: 'Request failed', message: error instanceof Error ? error.message : 'Request failed.' });
    }
  }, [dialog, load, showToast]);

  const approve = useCallback(async (request: SpecialAccessRequest) => {
    const values = await dialog.prompt({
      title: 'Approve special access',
      submitLabel: 'Approve',
      fields: [
        { name: 'expiresAt', label: 'Expires at (ISO)', required: true, defaultValue: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() },
        { name: 'reason', label: 'Approval reason', defaultValue: 'Approved for temporary support window.' },
      ],
    });
    if (!values?.expiresAt) return;
    try {
      await api.post(`/admin/special-access-requests/${request.id}/approve`, values);
      showToast({ tone: 'success', title: 'Special access approved' });
      await load();
    } catch (error) {
      showToast({ tone: 'error', title: 'Approval failed', message: error instanceof Error ? error.message : 'Approval failed.' });
    }
  }, [dialog, load, showToast]);

  const revoke = useCallback(async (request: SpecialAccessRequest) => {
    if (!(await dialog.confirm({ title: 'Revoke special access', description: 'Block future use of this grant?', confirmLabel: 'Revoke', destructive: true }))) return;
    try {
      await api.post(`/admin/special-access-requests/${request.id}/revoke`, { reason: 'Revoked from Admin Center.' });
      showToast({ tone: 'success', title: 'Special access revoked' });
      await load();
    } catch (error) {
      showToast({ tone: 'error', title: 'Revoke failed', message: error instanceof Error ? error.message : 'Revoke failed.' });
    }
  }, [dialog, load, showToast]);

  if (loading && requests.length === 0) return <></>;

  return (
    <section className="p-4">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Personal data governance</p>
          <h3 className="mt-1 text-lg font-semibold text-slate-950">Special access requests</h3>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">Temporary personal-drive access requires reason, expiry, approval, and audit.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="dms-button-secondary" onClick={() => void load()}><RefreshIcon size={14} /> Refresh</button>
          <button type="button" className="dms-button-primary" onClick={() => void createRequest()}><PlusIcon size={14} /> Request access</button>
        </div>
      </div>
      <div className="mt-4 grid gap-3">
        {requests.length === 0 ? <div className="dms-state-card p-4 text-sm text-slate-500">No special access requests returned.</div> : requests.map((request) => (
          <div key={request.id} className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold uppercase text-slate-600">{request.status}</span>
                  <span className="text-xs font-semibold text-slate-500">{request.targetType === 'user' ? `User ${request.targetUserId ?? '-'}` : `Workspace ${request.targetWorkspaceId ?? '-'}`}</span>
                </div>
                <p className="mt-2 text-sm font-semibold text-slate-900">{request.permissions.join(', ')}</p>
                <p className="mt-1 text-sm leading-6 text-slate-500">{request.requestReason}</p>
                <p className="mt-1 text-xs text-slate-500">Expires {request.expiresAt ? formatDateTime(request.expiresAt, 'en', 'UTC') : 'after approval'}</p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {request.status === 'requested' && <button type="button" className="dms-button-secondary px-2.5 py-1.5 text-xs" onClick={() => void approve(request)}>Approve</button>}
                {request.status !== 'revoked' && <button type="button" className="dms-button-secondary px-2.5 py-1.5 text-xs text-red-700" onClick={() => void revoke(request)}>Revoke</button>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
