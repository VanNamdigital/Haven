import { api } from '../lib/api';
import { useDialog, useToast } from './AppFeedback';
import { PlusIcon, TagIcon, XIcon } from './icons';
import type { Tag } from '../lib/types';

export function TagManagerPanel({
  currentWorkspaceId,
  tags,
  onRefresh,
}: {
  currentWorkspaceId: string | null;
  tags: Tag[];
  onRefresh?: () => void;
}): JSX.Element {
  const dialog = useDialog();
  const { showToast } = useToast();

  const handleCreate = async () => {
    if (!currentWorkspaceId) return;
    const values = await dialog.prompt({
      title: 'Create tag',
      description: 'Add a new tag to this workspace.',
      submitLabel: 'Create tag',
      fields: [
        { name: 'name', label: 'Tag name', required: true },
        { name: 'parentId', label: 'Parent tag ID (optional)' },
      ],
    });
    const name = values?.name?.trim();
    if (!name) return;
    try {
      const parentId = values?.parentId?.trim() || undefined;
      await api.post('/tags', { workspaceId: currentWorkspaceId, name, parentId });
      if (onRefresh) onRefresh();
      showToast({ tone: 'success', title: 'Tag created', message: name });
    } catch (err) {
      showToast({ tone: 'error', title: 'Tag was not created', message: err instanceof Error ? err.message : 'Failed to create tag.' });
    }
  };

  const handleRename = async (tag: Tag) => {
    if (!currentWorkspaceId) return;
    const values = await dialog.prompt({
      title: 'Rename tag',
      submitLabel: 'Save',
      fields: [
        { name: 'name', label: 'Tag name', defaultValue: tag.name, required: true },
        { name: 'parentId', label: 'Parent tag ID (optional)', defaultValue: tag.parentId ?? '' },
      ],
    });
    const name = values?.name?.trim();
    if (!name || name === tag.name) return;
    try {
      const parentId = values?.parentId?.trim() || tag.parentId || undefined;
      await api.patch(`/tags/${tag.id}`, { name, parentId });
      if (onRefresh) onRefresh();
      showToast({ tone: 'success', title: 'Tag updated', message: name });
    } catch (err) {
      showToast({ tone: 'error', title: 'Tag was not updated', message: err instanceof Error ? err.message : 'Failed to update tag.' });
    }
  };

  const handleDelete = async (tag: Tag) => {
    const confirmed = await dialog.confirm({
      title: 'Delete tag',
      description: `Delete "${tag.name}"? Tags assigned to files will be removed.`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/tags/${tag.id}`);
      if (onRefresh) onRefresh();
      showToast({ tone: 'success', title: 'Tag deleted', message: tag.name });
    } catch (err) {
      showToast({ tone: 'error', title: 'Tag was not deleted', message: err instanceof Error ? err.message : 'Failed to delete tag.' });
    }
  };

  const rootTags = tags.filter((t) => !t.parentId);
  const childTags = tags.filter((t) => t.parentId);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-slate-100 p-4">
        <button type="button" onClick={handleCreate} className="dms-button-primary w-full">
          <PlusIcon size={15} />
          Create Tag
        </button>
      </div>
      <ul className="space-y-3 overflow-auto p-4">
        {rootTags.map((tag) => (
          <li key={tag.id} className="dms-panel-muted p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <TagIcon size={15} className="shrink-0 text-slate-400" />
                  <p className="truncate text-sm font-semibold text-slate-950">{tag.name}</p>
                </div>
                {childTags.filter((ct) => ct.parentId === tag.id).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {childTags
                      .filter((ct) => ct.parentId === tag.id)
                      .map((child) => (
                        <span
                          key={child.id}
                          className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700"
                        >
                          {child.name}
                        </span>
                      ))}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => handleRename(tag)}
                  className="dms-focus rounded-md px-2 py-1 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(tag)}
                  className="dms-focus rounded-md px-2 py-1 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50"
                >
                  <XIcon size={13} />
                </button>
              </div>
            </div>
          </li>
        ))}
        {rootTags.length === 0 && (
          <li className="dms-state-card dms-panel-muted col-span-full">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-white text-slate-400 ring-1 ring-slate-200">
              <TagIcon size={22} />
            </div>
            <p className="text-sm font-semibold text-slate-950">No tags found</p>
            <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">
              Create tags to organize files by metadata, project stage, or custom categories.
            </p>
          </li>
        )}
      </ul>
    </div>
  );
}
