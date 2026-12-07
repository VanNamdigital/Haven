import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useDialog, useToast } from './AppFeedback';
import { PlusIcon, RefreshIcon, XIcon, LinkIcon, InboxIcon } from './icons';
import { formatBytes, unwrapPayload } from '../AppShared';
import type { WorkspaceDocumentLink } from '../lib/types';

export function DocumentLinkPanel({
  currentWorkspaceId,
}: {
  currentWorkspaceId: string | null;
}): JSX.Element {
  const dialog = useDialog();
  const { showToast } = useToast();
  const [links, setLinks] = useState<WorkspaceDocumentLink[]>([]);
  const [loading, setLoading] = useState(true);

  const loadLinks = useCallback(async () => {
    if (!currentWorkspaceId) return;
    setLoading(true);
    try {
      const response = await api.get('/workspace-document-links', {
        params: { workspaceId: currentWorkspaceId },
      });
      setLinks(unwrapPayload<WorkspaceDocumentLink[]>(response.data));
    } catch {
      setLinks([]);
    } finally {
      setLoading(false);
    }
  }, [currentWorkspaceId]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  const createLink = async () => {
    const values = await dialog.prompt({
      title: 'Create document link',
      description: 'Link a file to this workspace.',
      submitLabel: 'Create link',
      fields: [
        { name: 'fileId', label: 'File ID', required: true },
        { name: 'label', label: 'Label (optional)' },
      ],
    });
    if (!values?.fileId) return;
    try {
      await api.post('/workspace-document-links', {
        workspaceId: currentWorkspaceId,
        fileId: values.fileId.trim(),
        label: values.label?.trim() || undefined,
        linkType: 'reference',
      });
      await loadLinks();
      showToast({ tone: 'success', title: 'Link created' });
    } catch (err) {
      showToast({ tone: 'error', title: 'Link was not created', message: err instanceof Error ? err.message : 'Failed to create link.' });
    }
  };

  const deleteLink = async (link: WorkspaceDocumentLink) => {
    const confirmed = await dialog.confirm({
      title: 'Delete link',
      description: `Remove link to "${link.file?.name ?? link.fileId}"?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/workspace-document-links/${link.id}`, {
        params: { workspaceId: currentWorkspaceId },
      });
      await loadLinks();
      showToast({ tone: 'success', title: 'Link deleted' });
    } catch (err) {
      showToast({ tone: 'error', title: 'Link was not deleted', message: err instanceof Error ? err.message : 'Failed to delete link.' });
    }
  };

  if (loading) {
    return (
      <div className="space-y-3 p-4" role="status">
        <div className="dms-skeleton h-10 w-2/3" />
        <div className="dms-skeleton h-16 w-full" />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {links.length} link{links.length === 1 ? '' : 's'}
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={loadLinks} className="dms-button-secondary h-8">
            <RefreshIcon size={13} />
            Refresh
          </button>
          <button type="button" onClick={createLink} className="dms-button-primary h-8">
            <PlusIcon size={13} />
            Add Link
          </button>
        </div>
      </div>
      <ul className="space-y-3 overflow-auto p-4">
        {links.map((link) => (
          <li key={link.id} className="dms-panel-muted p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <LinkIcon size={14} className="shrink-0 text-slate-400" />
                  <p className="truncate text-sm font-semibold text-slate-950">
                    {link.file?.name ?? link.fileId}
                  </p>
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-slate-500">
                  <span>{link.linkType}</span>
                  {link.label && <span className="truncate">— {link.label}</span>}
                  {link.file?.extension && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                      .{link.file.extension}
                    </span>
                  )}
                </div>
                {link.file?.sizeBytes && (
                  <p className="mt-0.5 text-xs text-slate-400">{formatBytes(link.file.sizeBytes)}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => deleteLink(link)}
                className="dms-focus shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50"
              >
                <XIcon size={13} />
              </button>
            </div>
          </li>
        ))}
        {links.length === 0 && (
          <li className="dms-state-card dms-panel-muted col-span-full">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-white text-slate-400 ring-1 ring-slate-200">
              <InboxIcon size={22} />
            </div>
            <p className="text-sm font-semibold text-slate-950">No document links</p>
            <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">
              Link files together to track relationships between documents.
            </p>
          </li>
        )}
      </ul>
    </div>
  );
}
