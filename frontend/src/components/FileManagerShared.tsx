import { t, getStoredLocale, useI18n, type TranslationKey } from '../lib/i18n';
import { cdeValueLabel } from '../lib/cdeLabels';
import type { JSX } from 'react';
import { clsx } from 'clsx';
import type { FileItem, FileVersion, Folder, PreviewInfo, ShareItem } from '../lib/types';

export function formatBytes(value: string | number): string {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let i = 0;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i++;
  }
  return `${size.toFixed(1)} ${units[i]}`;
}

export function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(getStoredLocale(), {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function getFileAvailability(file: FileItem): {
  available: boolean;
  label: string;
  className: string;
  reason: string;
} {
  switch (file.antivirusScanStatus) {
    case 'pending':
      return {
        available: false,
        label: 'pending_scan',
        className: 'border-amber-200 bg-amber-50 text-amber-700',
        reason: t(getStoredLocale(), 'cde.antivirusScanIsStillPending'),
      };
    case 'scanning':
      return {
        available: false,
        label: 'scanning',
        className: 'border-sky-200 bg-sky-50 text-sky-700',
        reason: t(getStoredLocale(), 'cde.antivirusScanIsRunning'),
      };
    case 'infected':
      return {
        available: false,
        label: 'rejected_infected',
        className: 'border-red-200 bg-red-50 text-red-700',
        reason: file.antivirusScanResult ?? t(getStoredLocale(), 'cde.antivirusRejectedThisFile'),
      };
    case 'error':
      return {
        available: false,
        label: 'scan_failed',
        className: 'border-slate-300 bg-slate-100 text-slate-700',
        reason: file.antivirusScanResult ?? t(getStoredLocale(), 'cde.antivirusScanFailed'),
      };
    case 'timeout':
      return {
        available: false,
        label: 'scan_timeout',
        className: 'border-orange-200 bg-orange-50 text-orange-700',
        reason: file.antivirusScanResult ?? t(getStoredLocale(), 'cde.antivirusScanTimedOut'),
      };
    case 'unsupported':
      return {
        available: false,
        label: 'scan_unsupported',
        className: 'border-slate-300 bg-slate-100 text-slate-700',
        reason:
          file.antivirusScanResult ?? t(getStoredLocale(), 'cde.antivirusScanningIsNotSupportedForThisFileType'),
      };
    case 'deferred':
      return {
        available: false,
        label: 'scan_deferred',
        className: 'border-amber-200 bg-amber-50 text-amber-700',
        reason: file.antivirusScanResult ?? t(getStoredLocale(), 'cde.fileIsBlockedUntilAntivirusScanReturnsClean'),
      };
    case 'skipped':
      return {
        available: false,
        label: 'scan_not_clean',
        className: 'border-amber-200 bg-amber-50 text-amber-700',
        reason: file.antivirusScanResult ?? t(getStoredLocale(), 'cde.fileIsBlockedBecauseAntivirusScanWasSkipped'),
      };
    case 'clean':
      return {
        available: true,
        label: 'available',
        className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
        reason: t(getStoredLocale(), 'cde.fileIsAvailable'),
      };
    default:
      return {
        available: false,
        label: 'scan_unknown',
        className: 'border-amber-200 bg-amber-50 text-amber-700',
        reason: t(getStoredLocale(), 'cde.antivirusScanStateIsUnknownFileIsBlockedUntilBackendReportsClean'),
      };
  }
}

export function canSubmitVersionForApproval(version: FileVersion): boolean {
  return !['waiting_approval', 'changes_requested', 'approved'].includes(version.status ?? 'draft');
}

export function FileStatusBadge({ file }: { file: FileItem }): JSX.Element {
  const { locale } = useI18n();
  const status = getFileAvailability(file);
  return (
    <span
      className={clsx(
        'inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[11px] font-medium leading-4',
        status.className,
      )}
      title={status.reason}
    >
      {cdeValueLabel(locale, status.label)}
    </span>
  );
}

export function getFileVersionNumber(file: FileItem): number | null {
  const rawVersion = file.versionNumber ?? file.currentVersionNumber;
  const versionNumber = Number(rawVersion);
  return Number.isFinite(versionNumber) && versionNumber > 0 ? versionNumber : null;
}

export function getFileVersionLabel(file: FileItem): string {
  const versionNumber = getFileVersionNumber(file);
  if (versionNumber) return `v${versionNumber}`;
  return file.currentVersionId ? 'Current' : '-';
}

export type SortField = 'name' | 'size' | 'version' | 'type' | 'updatedAt';
export type SortDir = 'asc' | 'desc';
export type ViewMode = 'list' | 'grid';
export type AvailabilityFilter =
  | 'all'
  | 'available'
  | 'blocked'
  | 'pending_scan'
  | 'scan_issue'
  | 'locked'
  | 'deleted';
export type KindFilter =
  | 'all'
  | 'folders'
  | 'documents'
  | 'images'
  | 'media'
  | 'cad'
  | 'archives'
  | 'other';
export type ContextMenuState = {
  type: 'file' | 'folder';
  id: string;
  x: number;
  y: number;
} | null;
export type BulkOperation = 'download' | 'move' | 'copy' | 'delete' | 'restore' | 'share' | 'tag';
export type BulkProgress = {
  operation: BulkOperation;
  status: 'running' | 'completed' | 'failed';
  total: number;
  succeeded: number;
  failed: number;
  message: string;
};
export type BulkItemStatus = 'pending' | 'processing' | 'done' | 'failed';
export type BulkItemProgress = {
  fileId: string;
  fileName: string;
  status: BulkItemStatus;
  error?: string;
};
export type BulkExecutionState = {
  operation: BulkOperation;
  overallStatus: 'idle' | 'running' | 'completed' | 'cancelled';
  total: number;
  succeeded: number;
  failed: number;
  items: BulkItemProgress[];
  message: string;
  abortController: AbortController | null;
};
export type FileDetailState = {
  file: FileItem;
  shares: ShareItem[];
  preview?: PreviewInfo;
};

export const AVAILABILITY_FILTER_OPTIONS: Array<{ value: AvailabilityFilter; labelKey: TranslationKey }> = [
  { value: 'all', labelKey: 'cde.allScanStates' },
  { value: 'available', labelKey: 'cde.available' },
  { value: 'blocked', labelKey: 'cde.blockedByScan' },
  { value: 'pending_scan', labelKey: 'cde.pendingOrScanning' },
  { value: 'scan_issue', labelKey: 'cde.scanIssue' },
  { value: 'locked', labelKey: 'cde.locked' },
  { value: 'deleted', labelKey: 'cde.deleted' },
];

export const KIND_FILTER_OPTIONS: Array<{ value: KindFilter; labelKey: TranslationKey }> = [
  { value: 'all', labelKey: 'transmittal.allTypes' },
  { value: 'folders', labelKey: 'cde.folders' },
  { value: 'documents', labelKey: 'transmittal.documents' },
  { value: 'images', labelKey: 'cde.images' },
  { value: 'media', labelKey: 'cde.audiovideo' },
  { value: 'cad', labelKey: 'cde.cadBim3d' },
  { value: 'archives', labelKey: 'cde.archives' },
  { value: 'other', labelKey: 'cde.otherFiles' },
];

const DOCUMENT_EXTENSIONS = new Set([
  'csv',
  'doc',
  'docx',
  'json',
  'md',
  'pdf',
  'ppt',
  'pptx',
  'rtf',
  'txt',
  'xls',
  'xlsx',
  'xml',
]);
const CAD_EXTENSIONS = new Set([
  'dwg',
  'dxf',
  'ifc',
  'iges',
  'igs',
  'nwd',
  'obj',
  'rvt',
  'skp',
  'step',
  'stp',
  'xkt',
]);
const ARCHIVE_EXTENSIONS = new Set(['7z', 'gz', 'rar', 'tar', 'tgz', 'zip']);

export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase();
}

export function folderMatchesSearch(folder: Folder, query: string): boolean {
  if (!query) return true;
  return [folder.name, folder.path].some((value) => value.toLowerCase().includes(query));
}

export function fileMatchesSearch(file: FileItem, query: string): boolean {
  if (!query) return true;
  const availability = getFileAvailability(file);
  return [
    file.name,
    file.mimeType,
    file.extension,
    getFileVersionLabel(file),
    file.antivirusScanStatus ?? '',
    availability.label,
    availability.reason,
  ].some((value) => value.toLowerCase().includes(query));
}

export function getFileKind(file: FileItem): Exclude<KindFilter, 'all' | 'folders'> {
  const extension = file.extension.toLowerCase();
  const mimeType = file.mimeType.toLowerCase();

  if (
    mimeType.startsWith('image/') ||
    ['bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'tif', 'tiff', 'webp'].includes(extension)
  ) {
    return 'images';
  }
  if (mimeType.startsWith('audio/') || mimeType.startsWith('video/')) {
    return 'media';
  }
  if (CAD_EXTENSIONS.has(extension) || mimeType.startsWith('model/')) {
    return 'cad';
  }
  if (
    ARCHIVE_EXTENSIONS.has(extension) ||
    ['application/zip', 'application/x-7z-compressed', 'application/x-rar-compressed'].includes(
      mimeType,
    )
  ) {
    return 'archives';
  }
  if (
    DOCUMENT_EXTENSIONS.has(extension) ||
    mimeType.startsWith('text/') ||
    mimeType.includes('pdf') ||
    mimeType.includes('officedocument') ||
    mimeType.includes('msword') ||
    mimeType.includes('spreadsheet') ||
    mimeType.includes('presentation')
  ) {
    return 'documents';
  }

  return 'other';
}

export function fileMatchesKindFilter(file: FileItem, filter: KindFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'folders') return false;
  return getFileKind(file) === filter;
}

export function fileMatchesAvailabilityFilter(file: FileItem, filter: AvailabilityFilter): boolean {
  const availability = getFileAvailability(file);
  switch (filter) {
    case 'available':
      return availability.available;
    case 'blocked':
      return !availability.available;
    case 'pending_scan':
      return ['pending', 'scanning', 'deferred'].includes(file.antivirusScanStatus ?? '');
    case 'scan_issue':
      return ['infected', 'error', 'timeout', 'unsupported', 'skipped'].includes(
        file.antivirusScanStatus ?? '',
      );
    case 'locked':
      return Boolean(file.lockedBy);
    case 'deleted':
      return file.isDeleted === true;
    case 'all':
    default:
      return true;
  }
}

export function isShortcutTextTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (!(target instanceof HTMLInputElement)) return false;
  return !['button', 'checkbox', 'radio', 'submit', 'reset'].includes(target.type);
}
