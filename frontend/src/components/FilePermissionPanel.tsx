import { useCallback, useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { PlusIcon, SearchIcon, ShieldIcon, XIcon } from './icons';
import { useDialog, useToast } from './AppFeedback';
import type { FileAclEntry, FileItem } from '../lib/types';
import { api } from '../lib/api';

const permissionOptions = [
  { value: 'view', label: 'View' },
  { value: 'comment', label: 'Comment' },
  { value: 'download', label: 'Download' },
  { value: 'edit', label: 'Edit' },
];

const typeOptions = [
  { value: 'allow', label: 'Allow' },
  { value: 'deny', label: 'Deny' },
];

type AddFormState = {
  show: boolean;
  searchQuery: string;
  searchResults: Array<{ id: string; name: string; email: string }>;
  searching: boolean;
  selectedUser: { id: string; name: string; email: string } | null;
  permission: string;
  type: string;
  submitting: boolean;
};

const initialAddForm: AddFormState = {
  show: false,
  searchQuery: '',
  searchResults: [],
  searching: false,
  selectedUser: null,
  permission: 'view',
  type: 'allow',
  submitting: false,
};

function principalLabel(entry: FileAclEntry): string {
  if (entry.principalName) return entry.principalName;
  return `${entry.principalType}:${entry.principalId.slice(0, 8)}`;
}

export function FilePermissionPanel({
  file,
  workspaceId,
  onClose,
  onChanged,
}: {
  file: FileItem;
  workspaceId: string;
  onClose: () => void;
  onChanged: () => void;
}): JSX.Element {
  const dialog = useDialog();
  const { showToast } = useToast();
  const [acls, setAcls] = useState<FileAclEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addForm, setAddForm] = useState<AddFormState>(initialAddForm);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadAcls = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/files/${file.id}/acls`, { params: { workspaceId } });
      setAcls((res.data?.data ?? res.data) as FileAclEntry[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ACL entries.');
    } finally {
      setLoading(false);
    }
  }, [file.id, workspaceId]);

  useEffect(() => {
    loadAcls().catch(() => undefined);
  }, [loadAcls]);

  const searchUsers = useCallback(
    async (query: string) => {
      if (!query.trim()) {
        setAddForm((prev) => ({ ...prev, searchResults: [], searching: false }));
        return;
      }
      setAddForm((prev) => ({ ...prev, searching: true }));
      try {
        const res = await api.get(`/workspaces/${workspaceId}/members`, { params: { search: query, limit: 10 } });
        const members = (res.data?.data ?? res.data ?? []) as Array<{
          id: string;
          userId: string;
          role: string;
          user?: { id: string; name: string; email: string } | null;
        }>;
        const results = members
          .filter((m) => m.user)
          .map((m) => ({
            id: m.userId,
            name: m.user!.name ?? m.user!.email,
            email: m.user!.email,
          }));
        setAddForm((prev) => ({ ...prev, searchResults: results, searching: false }));
      } catch {
        setAddForm((prev) => ({ ...prev, searchResults: [], searching: false }));
      }
    },
    [workspaceId],
  );

  const debouncedSearch = useCallback((query: string) => {
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
    }
    searchTimerRef.current = setTimeout(() => searchUsers(query), 300);
  }, [searchUsers]);

  const addAcl = async () => {
    if (!addForm.selectedUser) return;
    setAddForm((f) => ({ ...f, submitting: true }));
    try {
      await api.post(`/files/${file.id}/acls`, {
        workspaceId,
        resourceType: 'file',
        resourceId: file.id,
        principalType: 'user',
        principalId: addForm.selectedUser.id,
        permission: addForm.permission,
        type: addForm.type,
      });
      showToast({ tone: 'success', title: 'ACL entry added' });
      setAddForm(initialAddForm);
      await loadAcls();
      onChanged();
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Failed to add ACL entry',
        message: err instanceof Error ? err.message : 'Unknown error.',
      });
    } finally {
      setAddForm((f) => ({ ...f, submitting: false }));
    }
  };

  const updateAcl = async (entry: FileAclEntry, newPermission: string) => {
    try {
      await api.patch(`/acls/${entry.id}`, { permission: newPermission });
      showToast({ tone: 'success', title: 'ACL updated' });
      await loadAcls();
      onChanged();
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Failed to update ACL',
        message: err instanceof Error ? err.message : 'Unknown error.',
      });
    }
  };

  const removeAcl = async (entry: FileAclEntry) => {
    const confirmed = await dialog.confirm({
      title: 'Remove ACL entry',
      description: `Remove ${principalLabel(entry)}'s ${entry.permission} ${entry.type} entry?`,
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/acls/${entry.id}`);
      showToast({ tone: 'success', title: 'ACL entry removed' });
      await loadAcls();
      onChanged();
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Failed to remove ACL',
        message: err instanceof Error ? err.message : 'Unknown error.',
      });
    }
  };

  const explicitAcls = acls.filter((a) => !a.inheritedFrom);
  const inheritedAcls = acls.filter((a) => a.inheritedFrom);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <section className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
        <header className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
          <ShieldIcon size={17} className="text-sky-700" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">Manage permissions</p>
            <p className="truncate text-xs text-slate-500">{file.name}</p>
          </div>
          <button
            type="button"
            className="dms-icon-button"
            aria-label="Close permissions"
            onClick={onClose}
          >
            <XIcon size={15} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-auto p-4">
          {loading && <p className="text-sm text-slate-500">Loading permissions...</p>}
          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          {!loading && !error && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-950">Explicit ACL entries</h3>
                <button
                  type="button"
                  className="dms-button-primary h-9"
                  onClick={() =>
                    setAddForm((prev) => ({
                      ...prev,
                      ...initialAddForm,
                      show: true,
                    }))
                  }
                >
                  <PlusIcon size={14} />
                  Add entry
                </button>
              </div>

              {addForm.show && (
                <div className="rounded-lg border border-sky-200 bg-sky-50 p-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-sky-700">
                    Add new ACL entry
                  </h4>
                  <div className="mt-3 space-y-3">
                    {addForm.selectedUser ? (
                      <div className="flex items-center gap-2 rounded-md border border-sky-300 bg-white px-3 py-2">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-100 text-xs font-semibold text-sky-700">
                          {addForm.selectedUser.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-800">
                            {addForm.selectedUser.name}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {addForm.selectedUser.email}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="ml-auto shrink-0 text-slate-400 hover:text-slate-600"
                          onClick={() =>
                            setAddForm((f) => ({
                              ...f,
                              selectedUser: null,
                              searchQuery: '',
                              searchResults: [],
                            }))
                          }
                        >
                          <XIcon size={14} />
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <label className="relative block">
                          <SearchIcon
                            size={14}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                          />
                          <input
                            value={addForm.searchQuery}
                            onChange={(e) => {
                              const q = e.target.value;
                              setAddForm((prev) => ({ ...prev, searchQuery: q }));
                              debouncedSearch(q);
                            }}
                            placeholder="Search users by name or email"
                            className="dms-focus h-10 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800"
                          />
                        </label>
                        {addForm.searching && (
                          <p className="text-xs text-slate-500">Searching...</p>
                        )}
                        {addForm.searchResults.length > 0 && (
                          <ul className="max-h-40 overflow-auto rounded-md border border-slate-200 bg-white">
                            {addForm.searchResults.map((user) => (
                              <li key={user.id}>
                                <button
                                  type="button"
                                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-sky-50"
                                  onClick={() =>
                                    setAddForm((f) => ({
                                      ...f,
                                      selectedUser: user,
                                      searchQuery: '',
                                      searchResults: [],
                                    }))
                                  }
                                >
                                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                                    {user.name.slice(0, 1).toUpperCase()}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-medium text-slate-800">
                                      {user.name}
                                    </p>
                                    <p className="truncate text-xs text-slate-500">{user.email}</p>
                                  </div>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {addForm.selectedUser && (
                      <div className="flex flex-wrap items-end gap-3">
                        <label className="block">
                          <span className="text-xs font-medium text-slate-600">Permission</span>
                          <select
                            value={addForm.permission}
                            onChange={(e) =>
                              setAddForm((f) => ({ ...f, permission: e.target.value }))
                            }
                            className="dms-focus mt-1 block rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-700"
                          >
                            {permissionOptions.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-xs font-medium text-slate-600">Type</span>
                          <select
                            value={addForm.type}
                            onChange={(e) =>
                              setAddForm((f) => ({ ...f, type: e.target.value }))
                            }
                            className="dms-focus mt-1 block rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-700"
                          >
                            {typeOptions.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="dms-button-primary h-[38px]"
                          disabled={addForm.submitting}
                          onClick={() => addAcl()}
                        >
                          {addForm.submitting ? 'Adding...' : 'Add'}
                        </button>
                        <button
                          type="button"
                          className="dms-button-secondary h-[38px]"
                          onClick={() => setAddForm(initialAddForm)}
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {explicitAcls.length === 0 && inheritedAcls.length === 0 && (
                <div className="rounded-lg border border-dashed border-slate-200 px-3 py-6 text-center text-sm text-slate-500">
                  No ACL entries for this resource.
                </div>
              )}

              {explicitAcls.length > 0 && (
                <ul className="space-y-2">
                  {explicitAcls.map((entry) => (
                    <li
                      key={entry.id}
                      className="rounded-lg border border-slate-200 bg-white p-3"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {principalLabel(entry)}
                          </p>
                          <div className="mt-0.5 flex items-center gap-2">
                            <span
                              className={clsx(
                                'rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize',
                                entry.type === 'allow'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-red-50 text-red-700',
                              )}
                            >
                              {entry.type}
                            </span>
                            {entry.expiresAt && (
                              <span className="text-[11px] text-slate-400">
                                Expires {new Date(entry.expiresAt).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <select
                            className="dms-focus rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700"
                            value={entry.permission}
                            onChange={(e) => {
                              if (e.target.value === entry.permission) return;
                              updateAcl(entry, e.target.value).catch(() => undefined);
                            }}
                          >
                            {permissionOptions.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="dms-focus rounded-md px-2 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                            onClick={() => removeAcl(entry)}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {inheritedAcls.length > 0 && (
                <div className="mt-4">
                  <h3 className="mb-2 text-sm font-semibold text-slate-500">
                    Inherited from parent folder
                  </h3>
                  <ul className="space-y-2">
                    {inheritedAcls.map((entry) => (
                      <li
                        key={entry.id}
                        className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3"
                      >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-700">
                              {principalLabel(entry)}
                            </p>
                            <div className="mt-0.5 flex items-center gap-2">
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                                {entry.permission}
                              </span>
                              <span
                                className={clsx(
                                  'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                  entry.type === 'allow'
                                    ? 'bg-emerald-50 text-emerald-600'
                                    : 'bg-red-50 text-red-600',
                                )}
                              >
                                {entry.type}
                              </span>
                              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-600">
                                inherited
                              </span>
                            </div>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
