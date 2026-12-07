import { t, useI18n } from '../lib/i18n';
﻿import React, { useRef, useState } from 'react';
import { clsx } from 'clsx';
import { UploadIcon, XIcon, CheckIcon } from './icons';
import { api } from '../lib/api';
import { useDialog } from './AppFeedback';
import { IsoNamingModal, type NamingRule } from './IsoNamingModal';

type UploadButtonProps = {
  workspaceId: string | null;
  folderId: string | null;
  disabled?: boolean;
  disabledReason?: string;
  namingRule?: NamingRule | null;
  onComplete: () => void;
};

type UploadStatus = 'idle' | 'uploading' | 'pending_scan' | 'done' | 'error' | 'skipped';
type CompleteUploadResponse = {
  antivirusScanStatus?: 'pending' | 'scanning' | 'clean' | 'infected' | 'error' | 'deferred' | 'skipped' | 'unsupported' | 'timeout';
};
type UploadQueueItem = {
  id: string;
  name: string;
  status: UploadStatus;
  progress: number;
  error?: string;
};

const CHUNK_SIZE = 50 * 1024 * 1024;
const CHUNK_MAX_RETRIES = 3;

export function UploadButton({
  workspaceId,
  folderId,
  disabled: disabledByPermission = false,
  disabledReason,
  namingRule: configuredNamingRule,
  onComplete,
}: UploadButtonProps): JSX.Element {
  const { locale } = useI18n();
  const dialog = useDialog();
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<UploadStatus>('idle');
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [fileName, setFileName] = useState('');
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [skippedCount, setSkippedCount] = useState(0);
  const [namingRule, setNamingRule] = useState<NamingRule | null>(null);
  const [namingFile, setNamingFile] = useState<File | null>(null);
  const [namingResolver, setNamingResolver] = useState<((file: File | null) => void) | null>(null);

  const disabled = !workspaceId || !folderId || disabledByPermission;
  const disabledTitle = disabledByPermission ? disabledReason : undefined;

  const requestNaming = (file: File, rule: NamingRule): Promise<File | null> =>
    new Promise((resolve) => {
      setNamingRule(rule);
      setNamingFile(file);
      setNamingResolver(() => resolve);
    });

  const resolveNaming = (file: File | null) => {
    namingResolver?.(file);
    setNamingRule(null);
    setNamingFile(null);
    setNamingResolver(null);
  };

  const ensureFolderPath = async (relativePath: string): Promise<string> => {
    if (!workspaceId || !folderId) return folderId ?? '';
    const parts = relativePath.split('/').filter(Boolean).slice(0, -1);
    let parentId = folderId;
    const cache = new Map<string, string>();

    for (const part of parts) {
      const key = `${parentId}:${part}`;
      const cached = cache.get(key);
      if (cached) {
        parentId = cached;
        continue;
      }

      try {
        const res = await api.post(`/workspaces/${workspaceId}/folders`, {
          name: part,
          parentId,
        });
        const created = res.data?.data ?? res.data;
        parentId = created.id as string;
        cache.set(key, parentId);
      } catch (err) {
        const listRes = await api.get(`/workspaces/${workspaceId}/folders`, { params: { parentId } });
        const folders = (listRes.data?.data ?? listRes.data) as Array<{ id: string; name: string }>;
        const existing = folders.find((folder) => folder.name === part);
        if (!existing) {
          throw err;
        }
        parentId = existing.id;
        cache.set(key, parentId);
      }
    }

    return parentId;
  };

  const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

  const fetchWithRetry = async (url: string, init: RequestInit, retries = CHUNK_MAX_RETRIES): Promise<Response> => {
    let lastError: unknown = null;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const res = await fetch(url, init);
        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) return res;
        lastError = new Error(t(locale, 'cde.chunkUploadFailedWithStatus0', res.status));
      } catch (err) {
        lastError = err;
      }
      if (attempt < retries) await sleep(1000 * 2 ** attempt);
    }
    throw lastError instanceof Error ? lastError : new Error(t(locale, 'cde.chunkUploadFailed'));
  };

  const completeSingleFile = async (
    file: File,
    targetFolderId: string,
    updateItem: (patch: Partial<UploadQueueItem>) => void,
  ): Promise<CompleteUploadResponse | null> => {
    const urlRes = await api.post('/files/upload/url', {
      workspaceId,
      folderId: targetFolderId,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
    });
    const payload = urlRes.data?.data ?? urlRes.data;
    updateItem({ progress: 30 });
    setProgress(30);

    const uploadHeaders = {
      ...(payload.uploadHeaders as Record<string, string> | undefined),
      'Content-Type': file.type || 'application/octet-stream',
    };
    const uploadRes = await fetch(payload.uploadUrl as string, {
      method: 'PUT',
      headers: uploadHeaders,
      body: file,
    });
    if (!uploadRes.ok) {
      if (uploadRes.status === 413) {
        throw new Error(t(locale, 'cde.fileTooLargeForSingleUpload413PleaseRetryLargeFilesUseChunkedUploadAutomatically'));
      }
      throw new Error(t(locale, 'cde.uploadToStorageFailed'));
    }
    updateItem({ progress: 70 });
    setProgress(70);

    const completePayload = {
      workspaceId,
      folderId: targetFolderId,
      fileName: file.name,
      objectKey: payload.objectKey,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
    };
    return completeAfterStorage(file.name, completePayload);
  };

  const completeAfterStorage = async (
    fileName: string,
    completePayload: {
      workspaceId: string | null;
      folderId: string;
      fileName: string;
      objectKey: string;
      mimeType: string;
      sizeBytes: number;
    },
  ): Promise<CompleteUploadResponse | null> => {
    let completed: CompleteUploadResponse | null = null;
    try {
      const completeRes = await api.post('/files/upload/complete', completePayload);
      completed = (completeRes.data?.data ?? completeRes.data) as CompleteUploadResponse;
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (!message.toLowerCase().includes('same name')) {
        throw err;
      }

      const createVersion = await dialog.confirm({
        title: t(locale, 'cde.uploadNewVersion'),
        description: t(locale, 'cde.aFileNamed0AlreadyExistsUploadThisFileAsANewVersion', fileName),
        confirmLabel: t(locale, 'cde.uploadVersion'),
      });
      if (!createVersion) {
        throw err;
      }

      const versionValues = await dialog.prompt({
        title: t(locale, 'cde.versionComment'),
        description: t(locale, 'cde.addAnOptionalNoteForThisFileVersion'),
        submitLabel: t(locale, 'cde.continue'),
        fields: [{ name: 'comment', label: t(locale, 'cde.comment'), defaultValue: '' }],
      });
      const completeRes = await api.post('/files/upload/complete', {
        ...completePayload,
        createVersion: true,
        versionComment: versionValues?.comment ?? '',
      });
      completed = (completeRes.data?.data ?? completeRes.data) as CompleteUploadResponse;
    }
    return completed;
  };

  const uploadChunkedFile = async (
    file: File,
    targetFolderId: string,
    updateItem: (patch: Partial<UploadQueueItem>) => void,
  ): Promise<CompleteUploadResponse | null> => {
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    const initRes = await api.post('/files/upload/chunk/init', {
      workspaceId,
      folderId: targetFolderId,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      totalChunks,
      chunkSize: CHUNK_SIZE,
    });
    const init = initRes.data?.data ?? initRes.data;
    const chunkUrl = String(init.chunkUploadUrl);
    const chunkHeaders = (init.chunkUploadHeaders ?? {}) as Record<string, string>;
    const objectKey = String(init.objectKey);
    const uploadId = String(init.uploadId);
    const partEtags: string[] = [];
    let uploadedBytes = 0;

    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
      const start = chunkIndex * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, file.size);
      const blob = file.slice(start, end);
      const url = `${chunkUrl}?chunkIndex=${chunkIndex}&totalChunks=${totalChunks}`;
      const res = await fetchWithRetry(url, {
        method: 'PUT',
        headers: { ...chunkHeaders, 'Content-Type': 'application/octet-stream' },
        body: blob,
      });
      if (!res.ok) throw new Error(t(locale, 'cde.chunk01FailedWithStatus2', chunkIndex + 1, totalChunks, res.status));
      try {
        const parsed = (await res.json()) as { etag?: string };
        partEtags[chunkIndex] = parsed.etag ?? '';
      } catch {
        partEtags[chunkIndex] = '';
      }
      uploadedBytes += end - start;
      const pct = Math.min(99, Math.round((uploadedBytes / file.size) * 100));
      updateItem({ progress: pct });
      setProgress(pct);
    }

    const completePayload = {
      workspaceId,
      folderId: targetFolderId,
      fileName: file.name,
      objectKey,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      uploadId,
      totalChunks,
      partEtags,
    };
    const completeRes = await api.post('/files/upload/chunk/complete', completePayload);
    const completed = (completeRes.data?.data ?? completeRes.data) as CompleteUploadResponse;
    return completed;
  };

  const handleFiles = async (files: FileList | null): Promise<void> => {
    if (!files || files.length === 0 || !workspaceId || !folderId) return;
    const selectedFiles = Array.from(files);
    const namingRuleForWorkspace = configuredNamingRule ?? null;
    const queueItems = selectedFiles.map((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      status: 'idle' as UploadStatus,
      progress: 0,
    }));
    setQueue(queueItems);
    setStatus('uploading');
    setErrorMsg('');
    setSkippedCount(0);
    let failedCount = 0;
    let skippedInRun = 0;
    let pendingCount = 0;

    for (let index = 0; index < selectedFiles.length; index += 1) {
      let file = selectedFiles[index];
      const itemId = queueItems[index].id;
      const updateItem = (patch: Partial<UploadQueueItem>) => {
        setQueue((current) => current.map((item) => (item.id === itemId ? { ...item, ...patch } : item)));
      };

      try {
        if (namingRuleForWorkspace?.pattern) {
          let matchesNaming = false;
          try {
            matchesNaming = new RegExp(namingRuleForWorkspace.pattern).test(file.name);
          } catch {
            throw new Error(t(locale, 'cde.workspaceNamingRuleIsInvalidContactTheWorkspaceAdministrator'));
          }
          if (!matchesNaming) {
            const normalizedFile = await requestNaming(file, namingRuleForWorkspace);
            if (!normalizedFile) {
              updateItem({ status: 'skipped' });
              skippedInRun += 1;
              setSkippedCount(skippedInRun);
              continue;
            }
            file = normalizedFile;
            updateItem({ name: file.name });
          }
        }
        setFileName(file.name);
        updateItem({ status: 'uploading', progress: 10, error: undefined });
        setProgress(10);
        const relativePath = (selectedFiles[index] as File & { webkitRelativePath?: string }).webkitRelativePath ?? '';
        const targetFolderId = relativePath ? await ensureFolderPath(relativePath) : folderId;
        const useChunked = file.size > CHUNK_SIZE;
        const completed =
          useChunked
            ? await uploadChunkedFile(file, targetFolderId, updateItem)
            : await completeSingleFile(file, targetFolderId, updateItem);
        const availableScanStatuses = new Set(['clean']);
        const uploadStatus = availableScanStatuses.has(completed?.antivirusScanStatus ?? '') ? 'done' : 'pending_scan';
        if (uploadStatus === 'pending_scan') {
          pendingCount += 1;
        }
        updateItem({ status: uploadStatus, progress: 100 });
        setProgress(100);
        setStatus(uploadStatus);
        onComplete();
      } catch (err) {
        const message = err instanceof Error ? err.message : t(locale, 'cde.uploadFailed');
        updateItem({ status: 'error', error: message });
        failedCount += 1;
        setStatus('error');
        setErrorMsg(message);
      }
    }

    setStatus(failedCount > 0 ? 'error' : pendingCount > 0 ? 'pending_scan' : 'done');
    if (failedCount === 0) {
      setTimeout(() => {
        setStatus('idle');
        setProgress(0);
        setFileName('');
        setQueue([]);
      }, 4000);
    }

    if (inputRef.current) inputRef.current.value = '';
    if (folderInputRef.current) folderInputRef.current.value = '';
  };

  const hasPendingQueue = queue.some((item) => item.status === 'pending_scan');
  const hasErrorQueue = queue.some((item) => item.status === 'error');

  return (
    <div className="relative inline-flex items-center gap-2">
      <input
        ref={inputRef}
        type="file"
        multiple
        className="sr-only"
        aria-label={t(locale, 'cde.uploadFiles')}
        onChange={(e) => handleFiles(e.target.files).catch(() => undefined)}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="sr-only"
        aria-label={t(locale, 'cde.uploadFolder')}
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        onChange={(e) => handleFiles(e.target.files).catch(() => undefined)}
      />
      <button
        type="button"
        disabled={disabled || status === 'uploading'}
        title={disabledTitle}
        onClick={() => inputRef.current?.click()}
        className={clsx(
          'dms-focus inline-flex h-9 items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-semibold transition-colors',
          disabled || status === 'uploading'
            ? 'cursor-not-allowed bg-slate-100 text-slate-400'
            : status === 'done'
              ? 'bg-emerald-50 text-emerald-700'
            : status === 'pending_scan'
              ? 'border border-amber-200 bg-amber-50 text-amber-700'
              : status === 'error'
                ? 'bg-red-50 text-red-700'
                : 'bg-sky-700 text-white hover:bg-sky-800',
        )}
      >
        {status === 'done' ? (
          <CheckIcon size={15} />
        ) : status === 'error' ? (
          <XIcon size={15} />
        ) : (
          <UploadIcon size={15} />
        )}
        {status === 'uploading'
          ? t(locale, 'cde.uploading0', progress)
          : status === 'pending_scan'
            ? t(locale, 'cde.pendingScan')
          : status === 'done'
            ? t(locale, 'cde.uploaded')
            : status === 'error'
              ? t(locale, 'cde.failed')
              : t(locale, 'common.upload')}
      </button>
      <button
        type="button"
        disabled={disabled || status === 'uploading'}
        title={disabledTitle}
        onClick={() => folderInputRef.current?.click()}
        className={clsx(
          'dms-focus hidden h-9 items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 lg:inline-flex',
          (disabled || status === 'uploading') && 'cursor-not-allowed opacity-50',
        )}
      >
        <UploadIcon size={15} />
        {t(locale, 'files.folder')}
      </button>

      {status === 'uploading' && (
        <div className="absolute left-0 -bottom-1 h-0.5 w-full overflow-hidden rounded-full bg-blue-100">
          <div className="h-full bg-blue-500 transition-all duration-300" style={{ width: `${progress}%` }} />
        </div>
      )}

      {(status === 'pending_scan' || status === 'error' || queue.length > 0) && (
        <div
          className="dms-menu absolute right-0 top-full z-20 mt-2 w-80 p-3 text-left"
          role="status"
          aria-live="polite"
        >
          <p className="text-xs font-semibold text-slate-800">{t(locale, 'cde.uploadQueue')}</p>
          <div className="mt-2 max-h-48 space-y-2 overflow-auto">
            {(queue.length > 0 ? queue : [{ id: 'current', name: fileName, status, progress }]).map((item) => (
              <div key={item.id} className="rounded-md border border-slate-100 bg-slate-50 p-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-xs font-medium text-slate-700">{item.name}</p>
                  <span className="shrink-0 text-[11px] font-semibold capitalize text-slate-500">{item.status === 'skipped' ? t(locale, 'cde.skipped') : item.status}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={clsx(
                      'h-full transition-all duration-300',
                      item.status === 'error'
                        ? 'bg-red-500'
                        : item.status === 'pending_scan'
                          ? 'bg-amber-500'
                          : item.status === 'done'
                            ? 'bg-emerald-500'
                            : item.status === 'skipped'
                              ? 'bg-slate-300'
                              : 'bg-sky-600',
                    )}
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
                {item.error && <p className="mt-1 text-[11px] text-red-600">{item.error}</p>}
              </div>
            ))}
          </div>
          {hasPendingQueue ? (
            <>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-amber-100">
                <div className="h-full w-full animate-pulse bg-amber-500" />
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {t(locale, 'cde.previewDownloadSharingSearchIndexingAndConversionStayBlockedUntilTheFileIsClean')}
              </p>
            </>
          ) : hasErrorQueue ? (
            <p className="mt-2 text-xs text-red-600">
              {t(locale, 'cde.someUploadsFailedTheErrorPanelStaysOpenReviewTheMessageAboveAndRetry')}
            </p>
          ) : (
            <p className="mt-2 text-xs text-emerald-700">
              {skippedCount > 0 ? `${skippedCount} file(s) skipped. ` : ''}{t(locale, 'cde.uploadCompleteProcessingContinuesInTheBackground')}
            </p>
          )}
        </div>
      )}

      {status === 'error' && errorMsg && (
        <p className="absolute left-0 top-full mt-1 whitespace-nowrap text-xs text-red-600">{errorMsg}</p>
      )}

      <IsoNamingModal
        file={namingFile}
        workspaceId={workspaceId}
        folderId={folderId}
        rule={namingRule}
        onApply={(renamedFile) => resolveNaming(renamedFile)}
        onCancel={() => resolveNaming(null)}
      />

      {fileName && status === 'uploading' && (
        <p className="absolute left-0 top-full mt-1 max-w-xs truncate text-xs text-slate-500">{fileName}</p>
      )}
    </div>
  );
}

