import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { GridIcon, ListIcon, PlusIcon, RefreshIcon, AlertTriangleIcon, TrashIcon } from '../icons';
import { Breadcrumb } from '../Breadcrumb';
import { UploadButton } from '../UploadButton';
import { useDialog, useToast } from '../AppFeedback';
import type { FileItem, FileVersion, Folder, PreviewInfo, VersionComparisonResult } from '../../lib/types';
import { api } from '../../lib/api';
import { localizeValidationRule } from '../../features/presets/presetLocalization';
import { presetStateLabel } from '../../lib/cdeLabels';
import { formatErrorMessage, useI18n } from '../../lib/i18n';

import { useCapabilityContext } from '../../capabilities/CapabilityContext';
import { isCapabilityReadable, isCapabilityWritable } from '../../capabilities/capabilityTypes';
import { FILE_MANAGER_BUSINESS_ACTIONS, filterAvailableActions, type FileManagerActionSelection, type FileManagerBusinessAction } from '../../capabilities/actionRegistry';
import { type AvailabilityFilter, type BulkExecutionState, type BulkOperation, type BulkProgress, type FileDetailState, type KindFilter, type SortDir, type SortField, type ViewMode, fileMatchesAvailabilityFilter, fileMatchesKindFilter, fileMatchesSearch, folderMatchesSearch, getFileAvailability, getFileVersionNumber, isShortcutTextTarget, normalizeQuery } from '../FileManagerShared';
import { BulkActionBar, EmptyState, FileDetailPanel, FileExplorerToolbar, FileManagerSkeleton, GridView, ListView, NoMatchesState, PreviewDialog, ShareManagerDialog, VersionCompareDialog, VersionsDialog, ViewToggle } from '../FileManagerParts';
import { FilePermissionPanel } from '../FilePermissionPanel';
import { useBulkExecutor, BulkProgressModal } from '../BulkOperations';

import { useFileBusinessActions } from './useFileBusinessActions';
import { useWorkspacePreset } from '../../features/presets/usePresetApi';
import type { LifecycleState } from '../../features/presets/presetTypes';
type FileManagerProps = {
  workspaceId: string | null;
  workspaceName?: string;
  onHomeNavigate?: () => void;
  folders: Folder[];
  files: FileItem[];
  currentFolderId: string | null;
  loading: boolean;
  loadingMoreFiles?: boolean;
  error: string | null;
  searchQuery: string;
  isTrashView?: boolean;
  showAllFolders?: boolean;
  serverFileTotal?: number;
  defaultView?: ViewMode;
  canUpload?: boolean;
  canCreateFolder?: boolean;
  canDownloadFile?: boolean;
  canEditFile?: boolean;
  canShareFile?: boolean;
  canDeleteFile?: boolean;
  canManageLegalHold?: boolean;
  canPurgeTrash?: boolean;
  canComment?: boolean;
  canCreateIssue?: boolean;
  canManageTasks?: boolean;
  onActiveFileChange?: (file: FileItem | null) => void;
  onFolderNavigate: (folderId: string) => void;
  onLoadMoreFiles?: () => void | Promise<void>;
  onRefresh: () => void;
};

export function FileManager({
  workspaceId,
  workspaceName,
  onHomeNavigate,
  folders,
  files,
  currentFolderId,
  loading,
  loadingMoreFiles = false,
  error,
  searchQuery,
  isTrashView = false,
  showAllFolders = false,
  serverFileTotal,
  defaultView = 'list',
  canUpload: hasUploadPermission = true,
  canCreateFolder: hasCreateFolderPermission = true,
  canDownloadFile: hasDownloadPermission = true,
  canEditFile: hasEditPermission = true,
  canShareFile: hasSharePermission = true,
  canDeleteFile: hasDeletePermission = true,
  canManageLegalHold: hasLegalHoldPermission = true,
  canPurgeTrash = false,
  canComment: hasCommentPermission = true,
  canCreateIssue: hasIssueManagePermission = true,
  canManageTasks: hasTaskManagePermission = true,
  onActiveFileChange,
  onFolderNavigate,
  onLoadMoreFiles,
  onRefresh,
}: FileManagerProps): JSX.Element {
  const { t, locale } = useI18n();
  const { preset: workspacePreset, loading: presetLoading } = useWorkspacePreset(workspaceId);
  const lifecycleStates: LifecycleState[] = (workspacePreset?.lifecycleStates ?? []).map(state => ({ ...state, name: presetStateLabel(locale, state, workspacePreset?.i18n) }));
  const rawNamingRule = workspacePreset?.validationRules.find((rule) => rule.kind === 'naming') ?? null;
  const namingRule = useMemo(() => rawNamingRule ? localizeValidationRule(locale, workspacePreset?.i18n, rawNamingRule) : null, [locale, workspacePreset?.i18n, rawNamingRule]);
  const dialog = useDialog();
  const { showToast } = useToast();
  const capabilityContext = useCapabilityContext();
  const canReadFiles = isCapabilityReadable(capabilityContext.capabilities, 'files');
  const canWriteFiles = isCapabilityWritable(capabilityContext.capabilities, 'files');
  const canUpload = hasUploadPermission && canWriteFiles;
  const canCreateFolder = hasCreateFolderPermission && canWriteFiles;
  const canDownloadFile = hasDownloadPermission && canReadFiles;
  const canEditFile = hasEditPermission && canWriteFiles;
  const canShareFile =
    hasSharePermission && canReadFiles && isCapabilityWritable(capabilityContext.capabilities, 'sharing');
  const canDeleteFile = hasDeletePermission && canWriteFiles;
  const canManageLegalHold = hasLegalHoldPermission && canWriteFiles;
  const canComment = hasCommentPermission && isCapabilityWritable(capabilityContext.capabilities, 'issues');
  const canCreateIssue =
    hasIssueManagePermission && isCapabilityWritable(capabilityContext.capabilities, 'issues');
  const canManageTasks =
    hasTaskManagePermission && isCapabilityWritable(capabilityContext.capabilities, 'tasks');
  const canTransitionLifecycle = canEditFile && isCapabilityWritable(capabilityContext.capabilities, 'workflow');
  const explorerRootRef = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState<ViewMode>(defaultView);
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [dragOver, setDragOver] = useState(false);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewInfo | null>(null);
  const [previewSourceFile, setPreviewSourceFile] = useState<FileItem | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [versionsFile, setVersionsFile] = useState<FileItem | null>(null);
  const [versions, setVersions] = useState<FileVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionCompare, setVersionCompare] = useState<VersionComparisonResult | null>(null);
  const [versionCompareLoading, setVersionCompareLoading] = useState(false);
  const [details, setDetails] = useState<FileDetailState | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [shareManagerFile, setShareManagerFile] = useState<FileItem | null>(null);
  const [permissionFile, setPermissionFile] = useState<FileItem | null>(null);
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [bulkProgress, setBulkProgress] = useState<BulkProgress | null>(null);
  const [bulkExecutionState, setBulkExecutionState] = useState<BulkExecutionState | null>(null);
  const { execute: executeBulk, cancel: cancelBulk } = useBulkExecutor();

  useEffect(() => {
    setView(defaultView);
  }, [defaultView]);

  const normalizedSearch = useMemo(() => normalizeQuery(searchQuery), [searchQuery]);

  const scopedFolders = useMemo(
    () =>
      showAllFolders ? folders : folders.filter((f) => f.parentId === (currentFolderId ?? null)),
    [folders, currentFolderId, showAllFolders],
  );

  const childFolders = useMemo(() => {
    let list = scopedFolders.filter((folder) => folderMatchesSearch(folder, normalizedSearch));

    if (kindFilter !== 'all' && kindFilter !== 'folders') {
      list = [];
    }
    if (availabilityFilter !== 'all') {
      list =
        availabilityFilter === 'deleted' ? list.filter((folder) => folder.isDeleted === true) : [];
    }

    return list;
  }, [availabilityFilter, kindFilter, normalizedSearch, scopedFolders]);

  const filteredFiles = useMemo(() => {
    let list = [...files];
    list = list.filter(
      (file) =>
        fileMatchesSearch(file, normalizedSearch) &&
        fileMatchesAvailabilityFilter(file, availabilityFilter) &&
        fileMatchesKindFilter(file, kindFilter),
    );
    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortField === 'size') cmp = Number(a.sizeBytes) - Number(b.sizeBytes);
      else if (sortField === 'version')
        cmp = (getFileVersionNumber(a) ?? 0) - (getFileVersionNumber(b) ?? 0);
      else if (sortField === 'type') cmp = a.mimeType.localeCompare(b.mimeType);
      else if (sortField === 'updatedAt') cmp = a.updatedAt.localeCompare(b.updatedAt);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [availabilityFilter, files, kindFilter, normalizedSearch, sortField, sortDir]);

  const blockedFileCount = useMemo(
    () => files.filter((file) => !getFileAvailability(file).available).length,
    [files],
  );
  const pendingScanCount = useMemo(
    () =>
      files.filter((file) =>
        ['pending', 'scanning', 'deferred'].includes(file.antivirusScanStatus ?? ''),
      ).length,
    [files],
  );
  const selectedCount = selectedFileIds.size;
  const selectedFiles = useMemo(
    () => files.filter((file) => selectedFileIds.has(file.id)),
    [files, selectedFileIds],
  );
  const selectedVisibleFiles = useMemo(
    () => filteredFiles.filter((file) => selectedFileIds.has(file.id)),
    [filteredFiles, selectedFileIds],
  );
  const businessActionPermissions = useMemo(
    () => ({
      edit: canEditFile,
      issue_manage: canCreateIssue,
    }),
    [canCreateIssue, canEditFile],
  );
  const getAvailableBusinessActions = useCallback(
    (selection: readonly FileManagerActionSelection[]): FileManagerBusinessAction[] =>
      filterAvailableActions(FILE_MANAGER_BUSINESS_ACTIONS, {
        capabilities: capabilityContext.capabilities,
        permissions: businessActionPermissions,
        selection,
      }),
    [businessActionPermissions, capabilityContext.capabilities],
  );
  const selectedBusinessActions = useMemo(
    () => getAvailableBusinessActions(selectedFiles),
    [getAvailableBusinessActions, selectedFiles],
  );

  useEffect(() => {
    if (!onActiveFileChange) return;
    onActiveFileChange(selectedFiles.length === 1 ? selectedFiles[0] : null);
  }, [onActiveFileChange, selectedFiles]);

  useEffect(() => {
    setSelectedFileIds((current) => {
      const visibleIds = new Set(filteredFiles.map((file) => file.id));
      const next = new Set(Array.from(current).filter((fileId) => visibleIds.has(fileId)));
      return next.size === current.size ? current : next;
    });
  }, [filteredFiles]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const handleDownload = async (file: FileItem) => {
    if (!workspaceId) return;
    const availability = getFileAvailability(file);
    if (!availability.available) {
      setActionError(`Download blocked: ${availability.reason}`);
      return;
    }

    setActionError(null);
    try {
      const res = await api.get(`/files/${file.id}/download-url`, { params: { workspaceId } });
      const payload = res.data?.data ?? res.data;
      window.open(payload.downloadUrl as string, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to generate download link.');
    }
  };

  const toggleFileSelection = (fileId: string, checked: boolean) => {
    setSelectedFileIds((current) => {
      const next = new Set(current);
      if (checked) next.add(fileId);
      else next.delete(fileId);
      return next;
    });
  };

  const toggleAllFiles = (checked: boolean) => {
    setSelectedFileIds(checked ? new Set(filteredFiles.map((file) => file.id)) : new Set());
  };

  const runBulkOperation = async (operation: BulkOperation) => {
    if (!workspaceId || selectedFileIds.size === 0) return;
    if (
      (operation === 'download' && !canDownloadFile) ||
      (['move', 'copy', 'restore', 'tag'].includes(operation) && !canEditFile) ||
      (operation === 'share' && !canShareFile) ||
      (operation === 'delete' && !canDeleteFile)
    ) {
      setActionError('You do not have permission for this bulk operation.');
      return;
    }
    if (['download', 'share'].includes(operation)) {
      const unavailable = selectedFiles.find((file) => !getFileAvailability(file).available);
      if (unavailable) {
        setActionError(
          `${operation === 'download' ? 'Download' : 'Share'} blocked for "${unavailable.name}": ${getFileAvailability(unavailable).reason}`,
        );
        return;
      }
    }

    setActionError(null);
    setBulkProgress({
      operation,
      status: 'running',
      total: selectedFileIds.size,
      succeeded: 0,
      failed: 0,
      message: 'Running bulk operation...',
    });

    void executeBulk(
      workspaceId,
      operation,
      selectedFiles,
      folders,
      (execState) => {
        setBulkExecutionState(execState);
        if (execState) {
          setBulkProgress({
            operation,
            status: execState.overallStatus === 'running' ? 'running' : (execState.failed > 0 ? 'failed' : 'completed'),
            total: execState.total,
            succeeded: execState.succeeded,
            failed: execState.failed,
            message: execState.message,
          });
        } else {
          setBulkProgress(null);
        }
      },
      () => {
        setSelectedFileIds(new Set());
        onRefresh();
      },
    );
  };

  const handlePreview = async (file: FileItem, versionId?: string) => {
    if (!workspaceId) return;
    const availability = getFileAvailability(file);
    if (!availability.available) {
      setActionError(`Preview blocked: ${availability.reason}`);
      return;
    }

    setActionError(null);
    setPreviewLoading(true);
    try {
      const res = await api.get(`/files/${file.id}/preview`, {
        params: { workspaceId, ...(versionId ? { versionId } : {}) },
      });
      setPreviewSourceFile(file);
      setPreview(res.data?.data ?? res.data);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to open preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handlePreviewRetry = async (): Promise<void> => {
    if (!workspaceId || !preview || !previewSourceFile) return;
    setActionError(null);
    setPreviewLoading(true);
    try {
      await api.post(`/files/${preview.fileId}/preview/retry`, {
        workspaceId,
        versionId: preview.versionId,
      });
      const res = await api.get(`/files/${preview.fileId}/preview`, {
        params: { workspaceId, versionId: preview.versionId },
      });
      setPreview(res.data?.data ?? res.data);
      showToast({ tone: 'success', title: 'Preview retry queued', message: preview.fileName });
      onRefresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to retry preview.';
      setActionError(message);
      showToast({ tone: 'error', title: 'Preview retry failed', message });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleVersions = async (file: FileItem) => {
    if (!workspaceId) return;

    setVersionsFile(file);
    setVersionsLoading(true);
    setActionError(null);
    try {
      const res = await api.get(`/files/${file.id}/versions`, { params: { workspaceId } });
      setVersions((res.data?.data ?? res.data) as FileVersion[]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load version history.');
    } finally {
      setVersionsLoading(false);
    }
  };

  const handleCompareVersions = async (leftVersionId: string, rightVersionId: string) => {
    if (!workspaceId || !versionsFile) return;

    setVersionCompareLoading(true);
    setActionError(null);
    try {
      const res = await api.get(`/files/${versionsFile.id}/versions/compare`, {
        params: { workspaceId, leftVersionId, rightVersionId },
      });
      setVersionCompare((res.data?.data ?? res.data) as VersionComparisonResult);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to compare versions.';
      setActionError(message);
      showToast({ tone: 'error', title: 'Compare failed', message });
    } finally {
      setVersionCompareLoading(false);
    }
  };

  const handleCompareSelectedFiles = async () => {
    if (!workspaceId || selectedFiles.length !== 2) return;

    const unavailable = selectedFiles.find((file) => !getFileAvailability(file).available);
    if (unavailable) {
      const reason = getFileAvailability(unavailable).reason;
      showToast({
        tone: 'error',
        title: 'Compare blocked',
        message: `${unavailable.name}: ${reason}`,
      });
      return;
    }

    const [leftFile, rightFile] = selectedFiles;
    setVersionCompareLoading(true);
    setActionError(null);
    try {
      const res = await api.get('/files/compare', {
        params: {
          workspaceId,
          leftFileId: leftFile.id,
          rightFileId: rightFile.id,
        },
      });
      setVersionCompare((res.data?.data ?? res.data) as VersionComparisonResult);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to compare selected files.';
      setActionError(message);
      showToast({ tone: 'error', title: 'Compare failed', message });
    } finally {
      setVersionCompareLoading(false);
    }
  };

  const { handleStartWorkflow, handleBusinessAction, isBusinessActionAvailable } = useFileBusinessActions({ workspaceId, workspacePreset, getAvailableBusinessActions, handleVersions, setActionError, onRefresh });

  const handleEmptyTrash = async (): Promise<void> => {
    if (!workspaceId || !canPurgeTrash || !isTrashView) return;
    try {
      const previewResponse = await api.get(`/files/workspace/${workspaceId}/trash/purge-preview`);
      const preview = (previewResponse.data?.data ?? previewResponse.data) as {
        eligibleFileCount: number;
        eligibleBytes: string;
        heldFileCount: number;
        retainedFileCount: number;
        pendingCleanupCount: number;
      };
      const formatSize = (value: string): string => {
        const bytes = Number(value);
        if (bytes < 1024) return `${bytes} B`;
        const units = ['KB', 'MB', 'GB', 'TB'];
        let amount = bytes;
        let unit = -1;
        do { amount /= 1024; unit += 1; } while (amount >= 1024 && unit < units.length - 1);
        return `${amount.toFixed(1)} ${units[unit]}`;
      };
      if (preview.eligibleFileCount === 0) {
        const pendingMessage = preview.pendingCleanupCount > 0
          ? t(locale, 'files.trashPurgePending', preview.pendingCleanupCount)
          : `${preview.heldFileCount} held, ${preview.retainedFileCount} within retention.`;
        showToast({ tone: 'info', title: t(locale, 'files.trashPurge'), message: pendingMessage });
        return;
      }
      const confirmed = await dialog.confirm({
        title: t(locale, 'files.trashPurge'),
        description: t(locale, 'files.trashPurgeConfirm', preview.eligibleFileCount, formatSize(preview.eligibleBytes)),
        confirmLabel: t(locale, 'files.trashPurge'),
        destructive: true,
      });
      if (!confirmed) return;
      const response = await api.post(`/files/workspace/${workspaceId}/trash/purge`);
      const result = (response.data?.data ?? response.data) as {
        deletedCount: number;
        releasedBytes: string;
        pendingCleanupCount: number;
        heldFileCount: number;
        referencedFileCount: number;
      };
      await onRefresh();
      if (result.pendingCleanupCount > 0) {
        showToast({ tone: 'info', title: t(locale, 'files.trashPurge'), message: t(locale, 'files.trashPurgeBlocked', result.referencedFileCount, result.pendingCleanupCount) });
      } else {
        showToast({
          tone: 'success',
          title: t(
            locale,
            'files.trashPurgeComplete',
            result.deletedCount,
            formatSize(result.releasedBytes),
          ),
          message: `${result.heldFileCount} held, ${result.referencedFileCount} referenced.`,
        });
      }
    } catch (err) {
      const message = formatErrorMessage(err, locale);
      setActionError(message);
      showToast({ tone: 'error', title: t(locale, 'files.trashPurgeFailed'), message });
    }
  };

  const handleLifecycleTransition = async (file: FileItem, toState: string): Promise<void> => {
    const fromState = file.stateKey ?? file.state_key ?? lifecycleStates[0]?.key;
    if (!fromState) return;
    setActionError(null);
    try {
      const edge = workspacePreset?.lifecycleTransitions.find(item => item.from === fromState && item.to === toState);
      let reason: string | undefined;
      if (edge?.guards?.some(guard => guard.type === 'reason_required')) {
        const values = await dialog.prompt({ title: t('cdeFlow.reopenTitle'), fields: [{ name: 'reason', label: t('cdeFlow.reason'), type: 'textarea', required: true }] });
        if (!values) return; reason = values.reason;
      }
      const response = await api.post(`/files/${file.id}/lifecycle/transition`, {
        fromState,
        toState,
        reason,
      });
      const result = (response.data?.data ?? response.data) as {
        allowed: boolean;
        violations: Array<{ message: string; code?: string }>;
      };
      if (!result.allowed) {
        if (result.violations.some(violation => violation.code === 'APPROVAL_INCOMPLETE')) {
          showToast({ tone: 'info', title: t('cdeFlow.approvalPending'), message: file.name });
          return;
        }
        const message = result.violations.map((violation) => violation.message).join(' ')
          || t(locale, 'files.lifecycleTransitionFailed');
        setActionError(message);
        showToast({ tone: 'error', title: t(locale, 'files.lifecycleTransitionFailed'), message });
        return;
      }
      showToast({ tone: 'success', title: t(locale, 'files.lifecycleTransitioned'), message: file.name });
      onRefresh();
    } catch (err) {
      const message = formatErrorMessage(err, locale);
      setActionError(message);
      showToast({ tone: 'error', title: t(locale, 'files.lifecycleTransitionFailed'), message });
    }
  };

  const handleDetails = async (file: FileItem) => {
    if (!workspaceId) return;
    onActiveFileChange?.(file);
    setDetails({ file, shares: [] });
    setDetailsLoading(true);
    setActionError(null);
    try {
      const [sharesRes, previewRes] = await Promise.allSettled([
        api.get(`/shares/resource/${file.id}`, { params: { workspaceId } }),
        getFileAvailability(file).available
          ? api.get(`/files/${file.id}/preview`, { params: { workspaceId } })
          : Promise.resolve({ data: null }),
      ]);
      const shares =
        sharesRes.status === 'fulfilled'
          ? ((sharesRes.value.data?.data ?? sharesRes.value.data) as FileDetailState['shares'])
          : [];
      const previewPayload =
        previewRes.status === 'fulfilled' && previewRes.value.data
          ? ((previewRes.value.data?.data ?? previewRes.value.data) as PreviewInfo)
          : undefined;
      setDetails({ file, shares, preview: previewPayload });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load file details.');
    } finally {
      setDetailsLoading(false);
    }
  };

  const filtersActive = availabilityFilter !== 'all' || kindFilter !== 'all';
  const searchActive = Boolean(normalizedSearch);
  const remoteFileTotal = serverFileTotal ?? files.length;
  const hasMoreFiles = Boolean(onLoadMoreFiles && files.length < remoteFileTotal);
  const hasBaseItems = scopedFolders.length > 0 || files.length > 0;
  const contentReady = !loading && !error;
  const resultEmpty = childFolders.length === 0 && filteredFiles.length === 0 && contentReady;
  const showNoMatches = resultEmpty && hasBaseItems && (filtersActive || searchActive);
  const showEmpty = resultEmpty && !showNoMatches;
  const overlayOpen = Boolean(preview || versionsFile || versionCompare || details || shareManagerFile || permissionFile);

  const clearLocalFilters = () => {
    setAvailabilityFilter('all');
    setKindFilter('all');
  };

  const handleExplorerKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || overlayOpen || isShortcutTextTarget(event.target)) return;

    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === 'a') {
      event.preventDefault();
      toggleAllFiles(true);
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      if (selectedCount === 2) {
        handleCompareSelectedFiles().catch(() => undefined);
      }
      return;
    }

    if (event.key === 'Enter' && selectedVisibleFiles.length === 1) {
      event.preventDefault();
      handlePreview(selectedVisibleFiles[0]).catch(() => undefined);
      return;
    }

    if (event.key === 'Delete' && selectedCount > 0 && canDeleteFile && !isTrashView) {
      event.preventDefault();
      runBulkOperation('delete').catch(() => undefined);
      return;
    }

    if (event.key === 'Escape') {
      if (selectedCount > 0 || actionError || bulkProgress || bulkExecutionState) {
        event.preventDefault();
        if (bulkExecutionState?.overallStatus === 'running') {
          cancelBulk();
        } else {
          setSelectedFileIds(new Set());
          setActionError(null);
          setBulkProgress(null);
          setBulkExecutionState(null);
        }
      }
    }
  };

  if (!canReadFiles) {
    return (
      <div className="dms-panel flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <p className="font-semibold">{t(locale, 'cde.filesAreNotEnabledForThisWorkspace')}</p>
          <p className="mt-1 text-amber-700">
            {t(locale, 'cde.theWorkspaceProfileChangedWhileFilesWasOpenChooseAnAvailableSectionFromTheSidebar')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={explorerRootRef}
      tabIndex={-1}
      className={clsx(
        'dms-panel relative flex flex-1 flex-col overflow-hidden transition-colors focus:outline-none',
        dragOver && 'drag-over',
      )}
      onKeyDown={handleExplorerKeyDown}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
      }}
    >
      <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <Breadcrumb
            folders={folders}
            currentFolderId={currentFolderId}
            onNavigate={onFolderNavigate}
            workspaceId={workspaceId}
            workspaceName={workspaceName}
            onHomeNavigate={onHomeNavigate}
          />
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 sm:flex-nowrap">
          {isTrashView && canPurgeTrash && (
            <button type="button" className="dms-button-secondary h-9 border-red-200 text-red-700 hover:bg-red-50" onClick={() => void handleEmptyTrash()}>
              <TrashIcon size={14} />
              <span>{t(locale, 'files.trashPurge')}</span>
            </button>
          )}
          <UploadButton
            workspaceId={workspaceId}
            folderId={currentFolderId}
            disabled={!canUpload || presetLoading || (Boolean(workspaceId) && workspacePreset === null)}
            disabledReason={!canUpload ? t(locale, 'errors.PERMISSION_DENIED') : t(locale, 'cde.workspaceUploadRulesAreLoadingOrUnavailable')}
            namingRule={namingRule}
            onComplete={onRefresh}
          />

          <button
            type="button"
            disabled={!workspaceId || !currentFolderId || !canCreateFolder}
            title={
              canCreateFolder
                ? undefined
                : t(locale, 'errors.PERMISSION_DENIED')
            }
            onClick={async () => {
              if (!workspaceId || !currentFolderId || !canCreateFolder) return;
              const values = await dialog.prompt({
                title: t(locale, 'files.createFolder'),
                description: t(locale, 'files.createFolderDesc'),
                submitLabel: t(locale, 'preset.create'),
                fields: [{ name: 'name', label: t(locale, 'files.folderName'), required: true }],
              });
              const name = values?.name.trim();
              if (!name) return;
              setActionError(null);
              try {
                await api.post(`/workspaces/${workspaceId}/folders`, {
                  name,
                  parentId: currentFolderId,
                });
                onRefresh();
              } catch (err) {
                setActionError(formatErrorMessage(err, locale));
              }
            }}
            className={clsx(
              'dms-button-secondary h-9',
              (!workspaceId || !currentFolderId || !canCreateFolder) &&
                'cursor-not-allowed opacity-50',
            )}
          >
            <PlusIcon size={14} />
            <span className="hidden sm:inline">{t(locale, 'files.newFolder')}</span>
          </button>

          <div className="flex overflow-hidden rounded-md border border-slate-200">
            <ViewToggle active={view === 'list'} onClick={() => setView('list')} label={t(locale, 'common.listView')}>
              <ListIcon size={15} />
            </ViewToggle>
            <ViewToggle active={view === 'grid'} onClick={() => setView('grid')} label={t(locale, 'common.gridView')}>
              <GridIcon size={15} />
            </ViewToggle>
          </div>
        </div>
      </div>

      <FileExplorerToolbar
        availabilityFilter={availabilityFilter}
        kindFilter={kindFilter}
        folderCount={childFolders.length}
        fileCount={filteredFiles.length}
        totalFolderCount={scopedFolders.length}
        loadedFileCount={files.length}
        totalFileCount={remoteFileTotal}
        blockedFileCount={blockedFileCount}
        pendingScanCount={pendingScanCount}
        searchActive={Boolean(normalizedSearch)}
        hasMoreFiles={hasMoreFiles}
        loadingMoreFiles={loadingMoreFiles}
        onAvailabilityFilterChange={setAvailabilityFilter}
        onKindFilterChange={setKindFilter}
        onLoadMoreFiles={onLoadMoreFiles}
        onClearFilters={clearLocalFilters}
      />

      <div className="flex-1 overflow-auto">
        {loading && <FileManagerSkeleton />}

        {!loading && error && (
          <div
            className="m-4 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            role="alert"
          >
            <AlertTriangleIcon size={18} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">{t(locale, 'files.couldNotLoad')}</p>
              <p className="mt-0.5 text-red-600">{error}</p>
            </div>
          </div>
        )}

        {!loading && !error && actionError && (
          <div
            className="m-4 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
            role="alert"
          >
            <AlertTriangleIcon size={18} className="mt-0.5 shrink-0" />
            <p>{actionError}</p>
          </div>
        )}

        {!loading && !error && (selectedCount > 0 || bulkProgress) && (
          <BulkActionBar
            selectedCount={selectedCount}
            selectedFiles={selectedFiles}
            bulkProgress={bulkProgress}
            isTrashView={isTrashView}
            canDownloadFile={canDownloadFile}
            canEditFile={canEditFile}
            canShareFile={canShareFile}
            canDeleteFile={canDeleteFile}
            comparing={versionCompareLoading}
            businessActions={selectedBusinessActions}
            onClear={() => setSelectedFileIds(new Set())}
            onRun={runBulkOperation}
            onCompareSelected={handleCompareSelectedFiles}
            onBusinessAction={(actionId) => {
              void handleBusinessAction(actionId, selectedFiles);
            }}
          />
        )}

        {contentReady && showNoMatches && (
          <NoMatchesState
            filtersActive={filtersActive}
            searchActive={searchActive}
            hasMoreFiles={hasMoreFiles}
            onClearFilters={clearLocalFilters}
          />
        )}

        {contentReady && showEmpty && <EmptyState />}

        {contentReady && !resultEmpty && view === 'list' && (
          <ListView
            folders={childFolders}
            allFolders={folders}
            files={filteredFiles}
            sortField={sortField}
            sortDir={sortDir}
            onSort={toggleSort}
            onFolderClick={onFolderNavigate}
            onDownload={handleDownload}
            onPreview={handlePreview}
            onVersions={handleVersions}
            onDetails={handleDetails}
            onManageShare={setShareManagerFile}
            onManagePermissions={setPermissionFile}
            activeMenu={activeMenu}
            onMenuToggle={setActiveMenu}
            workspaceId={workspaceId}
            onRefresh={onRefresh}
            onError={setActionError}
            isTrashView={isTrashView}
            selectedFileIds={selectedFileIds}
            onToggleFile={toggleFileSelection}
            onToggleAllFiles={toggleAllFiles}
            canDownloadFile={canDownloadFile}
            canEditFile={canEditFile}
            canShareFile={canShareFile}
            canDeleteFile={canDeleteFile}
            canManageLegalHold={canManageLegalHold}
            getBusinessActionsForFile={(file) => getAvailableBusinessActions([file])}
            onBusinessAction={(actionId, file) => {
              void handleBusinessAction(actionId, [file]);
            }}
            lifecycleStates={lifecycleStates}
            lifecycleTransitions={workspacePreset?.lifecycleTransitions ?? []}
            canTransitionLifecycle={canTransitionLifecycle}
            onLifecycleTransition={handleLifecycleTransition}
          />
        )}

        {contentReady && !resultEmpty && view === 'grid' && (
          <GridView
            folders={childFolders}
            files={filteredFiles}
            onFolderClick={onFolderNavigate}
            onDownload={handleDownload}
            onPreview={handlePreview}
            onDetails={handleDetails}
            isTrashView={isTrashView}
            selectedFileIds={selectedFileIds}
            onToggleFile={toggleFileSelection}
            canDownloadFile={canDownloadFile}
          />
        )}

        {contentReady && !resultEmpty && hasMoreFiles && (
          <div className="flex items-center justify-center border-t border-slate-100 px-4 py-3">
            <button
              type="button"
              className="dms-button-secondary"
              disabled={loadingMoreFiles}
              onClick={() => {
                void onLoadMoreFiles?.();
              }}
            >
              <RefreshIcon size={14} className={clsx(loadingMoreFiles && 'animate-spin')} />
              {loadingMoreFiles
                ? t(locale, 'common.loading')
                : t(locale, 'cde.loadMoreFiles0Of1', files.length, remoteFileTotal)}
            </button>
          </div>
        )}
      </div>
      {previewLoading && (
        <div
          className="absolute inset-0 z-20 flex items-center justify-center bg-white/70 text-sm text-slate-500"
          role="status"
          aria-live="polite"
        >
          {t(locale, 'viewer.opening')}
        </div>
      )}
      {preview && (
        <PreviewDialog
          preview={preview}
          sourceFile={previewSourceFile}
          onRetry={handlePreviewRetry}
          onPreviewUpdate={setPreview}
          onShare={canShareFile && previewSourceFile ? () => setShareManagerFile(previewSourceFile) : undefined}
          onOpenVersions={previewSourceFile ? () => { void handleVersions(previewSourceFile); } : undefined}
          onClose={() => {
            setPreview(null);
            setPreviewSourceFile(null);
            explorerRootRef.current?.focus();
          }}
        />
      )}
      {shareManagerFile && workspaceId && canShareFile && (
        <ShareManagerDialog
          file={shareManagerFile}
          workspaceId={workspaceId}
          onClose={() => setShareManagerFile(null)}
          onChanged={() => {
            onRefresh();
            if (details?.file.id === shareManagerFile.id) {
              handleDetails(shareManagerFile).catch(() => undefined);
            }
          }}
        />
      )}
      {permissionFile && workspaceId && canShareFile && (
        <FilePermissionPanel
          file={permissionFile}
          workspaceId={workspaceId}
          onClose={() => setPermissionFile(null)}
          onChanged={onRefresh}
        />
      )}
      {versionsFile && workspaceId && (
        <VersionsDialog
          file={versionsFile}
          workspaceId={workspaceId}
          versions={versions}
          loading={versionsLoading}
          onClose={() => {
            setVersionsFile(null);
            setVersions([]);
            setVersionCompare(null);
          }}
          onPreview={(versionId) => {
            if (!versionsFile) return;
            const file = versionsFile;
            setVersionsFile(null);
            handlePreview(file, versionId).catch(() => undefined);
          }}
          onStartWorkflow={(versionId) => handleStartWorkflow(versionsFile, versionId)}
          canStartWorkflow={isBusinessActionAvailable('start-workflow', [versionsFile])}
          canRollback={canEditFile}
          onCompare={handleCompareVersions}
          comparing={versionCompareLoading}
          onRollback={async (versionId) => {
            try {
              await api.post(`/files/${versionsFile.id}/versions/${versionId}/rollback`, null, {
                params: { workspaceId },
              });
              await handleVersions(versionsFile);
              onRefresh();
            } catch (err) {
              setActionError(err instanceof Error ? err.message : 'Failed to roll back version.');
            }
          }}
        />
      )}
      {versionCompare && (
        <VersionCompareDialog result={versionCompare} onClose={() => setVersionCompare(null)} />
      )}
      {details && (
        <FileDetailPanel
          state={details}
          loading={detailsLoading}
          workspaceFiles={files}
          canComment={canComment}
          canCreateIssue={isBusinessActionAvailable('create-issue', [details.file])}
          canManageTasks={canManageTasks}
          onChanged={onRefresh}
          onClose={() => setDetails(null)}
        />
      )}
      <BulkProgressModal
        state={bulkExecutionState}
        onDismiss={() => {
          setBulkExecutionState(null);
          setBulkProgress(null);
        }}
        onCancel={cancelBulk}
      />
    </div>
  );
}
