import { useCallback, useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { clsx } from 'clsx';
import { api } from '../lib/api';
import { useDialog } from './AppFeedback';
import { CheckIcon, XIcon } from './icons';
import type { FileItem, Folder, Tag } from '../lib/types';
import {
  type BulkExecutionState,
  type BulkItemProgress,
  type BulkItemStatus,
  type BulkOperation,
} from './FileManagerShared';

type PerFileOpFn = (
  file: FileItem,
  config?: Record<string, unknown>,
) => Promise<{ ok: boolean; error?: string; downloadUrl?: string }>;

function perFileOperators(
  workspaceId: string,
  operation: Exclude<BulkOperation, 'tag'>,
  config?: Record<string, unknown>,
): PerFileOpFn {
  switch (operation) {
    case 'download':
      return async (file) => {
        const res = await api.get(`/files/${file.id}/download-url`, { params: { workspaceId } });
        const payload = res.data?.data ?? res.data;
        const url = payload?.downloadUrl as string | undefined;
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
        return { ok: true, downloadUrl: url };
      };
    case 'move':
      return async (file) => {
        await api.patch(`/files/${file.id}/move`, { targetFolderId: config?.targetFolderId }, { params: { workspaceId } });
        return { ok: true };
      };
    case 'copy':
      return async (file) => {
        await api.post(`/files/${file.id}/copy`, { targetFolderId: config?.targetFolderId }, { params: { workspaceId } });
        return { ok: true };
      };
    case 'delete':
      return async (file) => {
        await api.delete(`/files/${file.id}`, { params: { workspaceId } });
        return { ok: true };
      };
    case 'restore':
      return async (file) => {
        await api.post(`/files/${file.id}/restore`, null, { params: { workspaceId } });
        return { ok: true };
      };
    case 'share':
      return async (file) => {
        await api.post('/shares', {
          workspaceId,
          resourceType: 'file',
          resourceId: file.id,
          grantedToEmail: config?.grantedToEmail,
          permission: config?.sharePermission || 'view',
        });
        return { ok: true };
      };
    default:
      throw new Error(`Unknown bulk operation: ${operation}`);
  }
}

async function runWithConcurrency(
  items: FileItem[],
  opFn: PerFileOpFn,
  onProgress: (items: BulkItemProgress[]) => void,
  abortSignal: AbortSignal,
  maxConcurrent = 10,
): Promise<{ succeeded: string[]; failed: Array<{ fileId: string; error: string }> }> {
  const progressMap = new Map<string, BulkItemProgress>(
    items.map((f) => [f.id, { fileId: f.id, fileName: f.name, status: 'pending' }]),
  );

  const updateProgress = (id: string, update: Partial<BulkItemProgress>) => {
    const current = progressMap.get(id);
    if (current) {
      const next = { ...current, ...update };
      progressMap.set(id, next);
      onProgress(Array.from(progressMap.values()));
    }
  };

  const succeeded: string[] = [];
  const failed: Array<{ fileId: string; error: string }> = [];

  const queue = [...items];
  let active = 0;
  let resolve: () => void;
  const done = new Promise<void>((r) => { resolve = r; });

  const processNext = async () => {
    if (abortSignal.aborted || queue.length === 0) {
      if (active === 0) resolve();
      return;
    }

    const file = queue.shift()!;
    active++;
    updateProgress(file.id, { status: 'processing' });

    try {
      if (abortSignal.aborted) {
        updateProgress(file.id, { status: 'failed', error: 'Cancelled' });
        failed.push({ fileId: file.id, error: 'Cancelled' });
      } else {
        const result = await opFn(file);
        if (result.ok) {
          updateProgress(file.id, { status: 'done' });
          succeeded.push(file.id);
        } else {
          updateProgress(file.id, { status: 'failed', error: result.error });
          failed.push({ fileId: file.id, error: result.error ?? 'Unknown error' });
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Operation failed';
      updateProgress(file.id, { status: 'failed', error: message });
      failed.push({ fileId: file.id, error: message });
    }

    active--;
    if (queue.length > 0 && !abortSignal.aborted) {
      while (active < maxConcurrent && queue.length > 0 && !abortSignal.aborted) {
        processNext();
      }
    }
    if (active === 0) resolve();
  };

  const batchSize = Math.min(maxConcurrent, queue.length);
  for (let i = 0; i < batchSize; i++) {
    processNext();
  }

  await done;
  return { succeeded, failed };
}

export function useBulkExecutor() {
  const dialog = useDialog();
  const abortRef = useRef<AbortController | null>(null);

  const execute = useCallback(
    async (
      workspaceId: string,
      operation: BulkOperation,
      files: FileItem[],
      folders: Folder[],
      onStateChange: (state: BulkExecutionState | null) => void,
      onComplete: () => void,
    ) => {
      const MAX_BULK = 1000;
      const sliced = files.slice(0, MAX_BULK);

      const abortController = new AbortController();
      abortRef.current = abortController;

      let items: BulkItemProgress[] = sliced.map((f) => ({
        fileId: f.id,
        fileName: f.name,
        status: 'pending',
      }));

      const initialState: BulkExecutionState = {
        operation,
        overallStatus: 'running',
        total: sliced.length,
        succeeded: 0,
        failed: 0,
        items,
        message: `Starting ${operation} for ${sliced.length} files...`,
        abortController,
      };
      onStateChange(initialState);

      const updateItems = (updatedItems: BulkItemProgress[]) => {
        items = updatedItems;
        const done = items.filter((i) => i.status === 'done').length;
        const failed = items.filter((i) => i.status === 'failed').length;
        const msg =
          failed > 0
            ? `${done} completed, ${failed} failed`
            : `${done} of ${items.length} completed`;
        onStateChange({
          operation,
          overallStatus: 'running',
          total: items.length,
          succeeded: done,
          failed,
          items,
          message: msg,
          abortController,
        });
      };

      let aborted = false;

      try {
        if (operation === 'tag') {
          const tagNames = await promptTagSelection(dialog, workspaceId);
          if (!tagNames || tagNames.length === 0) {
            onStateChange(null);
            return;
          }

          onStateChange({
            ...initialState,
            message: `Tagging ${sliced.length} files...`,
          });

          for (let i = 0; i < sliced.length; i++) {
            if (abortController.signal.aborted) {
            aborted = true;
            const doneCnt = items.filter((i) => i.status === 'done').length;
            const failedCnt = items.filter((i) => i.status === 'failed' || i.status === 'processing').length;
            const finalTagItems = items.map((item) =>
              item.status === 'processing' ? { ...item, status: 'failed' as BulkItemStatus, error: 'Cancelled' } : item,
            );
            onStateChange({
              operation,
              overallStatus: 'cancelled',
              total: sliced.length,
              succeeded: doneCnt,
              failed: failedCnt,
              items: finalTagItems,
              message: 'Bulk tag operation cancelled.',
              abortController,
            });
            break;
          }
            const file = sliced[i];
            updateProgressInternal(i, file, 'processing', items, updateItems);
            try {
              await api.post(`/files/${file.id}/tags`, { workspaceId, tags: tagNames });
              updateProgressInternal(i, file, 'done', items, updateItems);
            } catch (err) {
              const errMsg = err instanceof Error ? err.message : 'Tag operation failed';
              updateProgressInternal(i, file, 'failed', items, updateItems, errMsg);
            }
          }
        } else {
          const config = await collectOperationConfig(operation, dialog, folders, sliced.length);
          if (config === null) {
            onStateChange(null);
            return;
          }

          const opFn = perFileOperators(workspaceId, operation, config);

          const { succeeded, failed } = await runWithConcurrency(
            sliced,
            opFn,
            (updatedItems) => {
              items = updatedItems;
              const done = items.filter((i) => i.status === 'done').length;
              const failedCnt = items.filter((i) => i.status === 'failed').length;
              onStateChange({
                operation,
                overallStatus: 'running',
                total: items.length,
                succeeded: done,
                failed: failedCnt,
                items,
                message: failedCnt > 0 ? `${done} completed, ${failedCnt} failed` : `${done} of ${items.length} completed`,
                abortController,
              });
            },
            abortController.signal,
          );

          if (abortController.signal.aborted) {
            aborted = true;
            const finalItems = items.map((item) =>
              item.status === 'processing' ? { ...item, status: 'failed' as BulkItemStatus, error: 'Cancelled' } : item,
            );
            onStateChange({
              operation,
              overallStatus: 'cancelled',
              total: sliced.length,
              succeeded: items.filter((i) => i.status === 'done').length,
              failed: items.filter((i) => i.status === 'failed' || i.status === 'processing').length,
              items: finalItems,
              message: 'Bulk operation cancelled.',
              abortController,
            });
          } else {
            const finalItems = items.map((item) => {
              if (item.status === 'processing') {
                if (succeeded.includes(item.fileId)) return { ...item, status: 'done' as BulkItemStatus };
                return { ...item, status: 'failed' as BulkItemStatus, error: 'Unknown outcome' };
              }
              return item;
            });

            onStateChange({
              operation,
              overallStatus: succeeded.length === sliced.length ? 'completed' : (failed.length > 0 ? 'completed' : 'completed'),
              total: sliced.length,
              succeeded: succeeded.length,
              failed: failed.length,
              items: finalItems,
              message: failed.length > 0 ? `${succeeded.length} completed, ${failed.length} failed` : `${succeeded.length} files completed successfully`,
              abortController,
            });
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Bulk operation failed';
        onStateChange({
          operation,
          overallStatus: abortController.signal.aborted ? 'cancelled' : 'completed',
          total: sliced.length,
          succeeded: items.filter((i) => i.status === 'done').length,
          failed: items.filter((i) => i.status === 'failed').length + 1,
          items,
          message: msg,
          abortController,
        });
      }

      if (!aborted && !abortController.signal.aborted) {
        onComplete();
      }
    },
    [dialog],
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  return { execute, cancel };
}

function updateProgressInternal(
  index: number,
  file: FileItem,
  status: BulkItemStatus,
  items: BulkItemProgress[],
  onUpdate: (items: BulkItemProgress[]) => void,
  error?: string,
) {
  const next = [...items];
  next[index] = {
    fileId: file.id,
    fileName: file.name,
    status,
    ...(error ? { error } : {}),
  };
  onUpdate(next);
}

async function collectOperationConfig(
  operation: Exclude<BulkOperation, 'tag'>,
  dialog: ReturnType<typeof useDialog>,
  folders: Folder[],
  count: number,
): Promise<Record<string, unknown> | null> {
  if (operation === 'download' || operation === 'delete' || operation === 'restore') {
    if (operation === 'delete') {
      const confirmed = await dialog.confirm({
        title: 'Delete selected files',
        description: `Move ${count} files to the recycle bin?`,
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (!confirmed) return null;
    }
    return {};
  }

  if (operation === 'move' || operation === 'copy') {
    const targetableFolders = folders.map((f) => ({ value: f.id, label: f.path || f.name }));
    if (targetableFolders.length === 0) throw new Error('Create a destination folder before running bulk move or copy.');
    const values = await dialog.prompt({
      title: operation === 'move' ? 'Move selected files' : 'Copy selected files',
      description: `${count} files selected.`,
      submitLabel: operation === 'move' ? 'Move' : 'Copy',
      fields: [
        {
          name: 'targetFolderId',
          label: 'Destination folder',
          type: 'select' as const,
          required: true,
          options: targetableFolders,
        },
      ],
    });
    if (!values?.targetFolderId) return null;
    return { targetFolderId: values.targetFolderId };
  }

  if (operation === 'share') {
    const values = await dialog.prompt({
      title: 'Share selected files',
      description: `${count} files selected. Workspace sharing policy still applies.`,
      submitLabel: 'Share',
      fields: [
        { name: 'email', label: 'User email', type: 'email' as const, required: true },
        {
          name: 'permission',
          label: 'Permission',
          type: 'select' as const,
          defaultValue: 'view',
          required: true,
          options: [
            { value: 'view', label: 'View' },
            { value: 'download', label: 'Download' },
            { value: 'comment', label: 'Comment' },
            { value: 'edit', label: 'Edit' },
          ],
        },
      ],
    });
    if (!values?.email) return null;
    return { grantedToEmail: values.email.trim(), sharePermission: values.permission || 'view' };
  }

  return {};
}

async function promptTagSelection(
  dialog: ReturnType<typeof useDialog>,
  workspaceId: string,
): Promise<string[] | null> {
  try {
    const tagsRes = await api.get(`/tags/workspace/${workspaceId}`);
    const tags: Tag[] = tagsRes.data?.data ?? tagsRes.data ?? [];

    if (tags.length === 0) {
      const values = await dialog.prompt({
        title: 'Create and apply tag',
        description: 'No tags exist in this workspace. Create a new tag to apply to all selected files.',
        submitLabel: 'Create & Apply',
        fields: [{ name: 'name', label: 'Tag name', required: true }],
      });
      const name = values?.name?.trim();
      if (!name) return null;
      const createRes = await api.post('/tags', { workspaceId, name });
      const created = createRes.data?.data ?? createRes.data;
      return [created?.name ?? name];
    }

    const values = await dialog.prompt({
      title: 'Apply tag to files',
      description: 'Select an existing tag or create a new one.',
      submitLabel: 'Apply',
      fields: [
        {
          name: 'tagMode',
          label: 'Mode',
          type: 'select' as const,
          required: true,
          defaultValue: 'existing',
          options: [
            { value: 'existing', label: 'Use existing tag' },
            { value: 'new', label: 'Create new tag' },
          ],
        },
        {
          name: 'existingTagId',
          label: 'Tag',
          type: 'select' as const,
          required: false,
          options: tags.map((t) => ({ value: t.id, label: t.name })),
        },
        { name: 'newTagName', label: 'New tag name', required: false },
      ],
    });

    if (!values) return null;

    if (values.tagMode === 'new') {
      const name = values.newTagName?.trim();
      if (!name) return null;
      const createRes = await api.post('/tags', { workspaceId, name });
      const created = createRes.data?.data ?? createRes.data;
      return [created?.name ?? name];
    }

    if (values.existingTagId) {
      const tag = tags.find((t) => t.id === values.existingTagId);
      if (tag) return [tag.name];
    }

    return null;
  } catch {
    return null;
  }
}

export function BulkProgressModal({
  state,
  onDismiss,
  onCancel,
}: {
  state: BulkExecutionState | null;
  onDismiss: () => void;
  onCancel: () => void;
}): JSX.Element | null {
  if (!state || state.overallStatus === 'idle') return null;

  const running = state.overallStatus === 'running';
  const complete = state.overallStatus === 'completed' || state.overallStatus === 'cancelled';
  const progressValue = state.total > 0 ? (state.succeeded + state.failed) / state.total : 0;
  const failedItems = state.items.filter((i) => i.status === 'failed');
  const operationLabel: Record<BulkOperation, string> = {
    download: 'Downloading',
    move: 'Moving',
    copy: 'Copying',
    delete: 'Deleting',
    restore: 'Restoring',
    share: 'Sharing',
    tag: 'Tagging',
  };

  return (
    <Dialog.Root open modal={false}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-slate-950/30" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-[71] w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-slate-200 bg-white shadow-2xl focus:outline-none"
          onPointerDownOutside={(e) => running && e.preventDefault()}
          onEscapeKeyDown={(e) => running && e.preventDefault()}
        >
          <div className="border-b border-slate-100 px-5 py-4">
            <Dialog.Title className="text-base font-semibold text-slate-900">
              {operationLabel[state.operation] ?? 'Bulk operation'}
            </Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-slate-500">
              {state.message}
            </Dialog.Description>
          </div>

          <div className="px-5 py-3">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
              <span>
                {state.succeeded + state.failed} of {state.total} processed
              </span>
              {running && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="text-red-600 hover:text-red-700 font-medium"
                >
                  Cancel
                </button>
              )}
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className={clsx(
                  'h-full rounded-full transition-all',
                  state.overallStatus === 'cancelled'
                    ? 'bg-slate-400'
                    : failedItems.length > 0
                      ? 'bg-amber-500'
                      : 'bg-sky-600',
                )}
                style={{ width: `${Math.max(4, Math.round(progressValue * 100))}%` }}
              />
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto border-t border-slate-100 px-5 py-3">
            <ul className="space-y-1">
              {state.items.map((item) => (
                <li key={item.fileId} className="flex items-center gap-2 text-sm">
                  <span
                    className={clsx(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                      item.status === 'done' && 'bg-emerald-100 text-emerald-600',
                      item.status === 'failed' && 'bg-red-100 text-red-600',
                      item.status === 'processing' && 'bg-sky-100 text-sky-600',
                      item.status === 'pending' && 'bg-slate-100 text-slate-400',
                    )}
                  >
                    {item.status === 'done' && <CheckIcon size={10} />}
                    {item.status === 'failed' && <XIcon size={10} />}
                    {item.status === 'processing' && (
                      <svg className="animate-spin" width="10" height="10" viewBox="0 0 16 16" fill="none">
                        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="2" strokeDasharray="8 4" />
                      </svg>
                    )}
                    {item.status === 'pending' && (
                      <div className="h-1.5 w-1.5 rounded-full bg-current" />
                    )}
                  </span>
                  <span
                    className={clsx(
                      'truncate',
                      item.status === 'failed' && 'text-red-700',
                      item.status === 'pending' && 'text-slate-400',
                    )}
                    title={item.error}
                  >
                    {item.fileName}
                  </span>
                  {item.error && (
                    <span className="shrink-0 text-xs text-red-500" title={item.error}>
                      {item.error.length > 40 ? `${item.error.slice(0, 40)}...` : item.error}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {complete && (
            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
              {failedItems.length > 0 && (
                <p className="flex-1 text-xs text-amber-700 self-center">
                  {failedItems.length} file{failedItems.length === 1 ? '' : 's'} failed
                </p>
              )}
              <button
                type="button"
                onClick={onDismiss}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
