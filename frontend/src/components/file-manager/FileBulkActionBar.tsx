import { t, useI18n } from '../../lib/i18n';

import { clsx } from 'clsx';
import { CheckIcon, DownloadIcon, FileTextIcon, FolderIcon, RefreshIcon, ShareIcon, TagIcon, TrashIcon, XIcon } from '../icons';

import type { FileItem } from '../../lib/types';

import { type BulkOperation, type BulkProgress, formatBytes, getFileAvailability } from '../FileManagerShared';

import type { FileManagerBusinessAction, FileManagerBusinessActionId } from '../../capabilities/actionRegistry';

export function BulkActionBar({
  selectedCount,
  selectedFiles,
  bulkProgress,
  isTrashView,
  canDownloadFile,
  canEditFile,
  canShareFile,
  canDeleteFile,
  comparing,
  businessActions = [],
  onClear,
  onRun,
  onCompareSelected,
  onBusinessAction,
}: {
  selectedCount: number;
  selectedFiles: FileItem[];
  bulkProgress: BulkProgress | null;
  isTrashView: boolean;
  canDownloadFile: boolean;
  canEditFile: boolean;
  canShareFile: boolean;
  canDeleteFile: boolean;
  comparing: boolean;
  businessActions?: readonly FileManagerBusinessAction[];
  onClear: () => void;
  onRun: (operation: BulkOperation) => void;
  onCompareSelected: () => void;
  onBusinessAction?: (actionId: FileManagerBusinessActionId) => void;
}): JSX.Element {
  const { locale } = useI18n();
  const selectedBytes = selectedFiles.reduce((sum, file) => sum + Number(file.sizeBytes), 0);
  const running = bulkProgress?.status === 'running';
  const progressValue = bulkProgress?.total
    ? (bulkProgress.succeeded + bulkProgress.failed) / bulkProgress.total
    : 0;
  const selectedAvailable = selectedFiles.every((file) => getFileAvailability(file).available);
  const firstUnavailable = selectedFiles.find((file) => !getFileAvailability(file).available);
  const protectedActionTitle = firstUnavailable
    ? `${firstUnavailable.name}: ${getFileAvailability(firstUnavailable).reason}`
    : undefined;
  const compareDisabled = selectedCount !== 2 || running || comparing || !selectedAvailable;
  const compareTitle =
    selectedCount !== 2
      ? t(locale, 'cde.selectExactlyTwoCleanFilesToCompare')
      : !selectedAvailable
        ? t(locale, 'cde.onlyCleanAvailableFilesCanBeCompared')
        : undefined;

  return (
    <div
      className="mx-4 mt-4 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 shadow-sm"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-800">
            {selectedCount > 0 ? t(locale, 'cde.selectedCount', selectedCount) : t(locale, 'cde.bulkOperation')}
          </p>
          <p className="text-xs text-slate-500">
            {bulkProgress
              ? bulkProgress.message
              : t(locale, 'cde.selectedSize', formatBytes(selectedBytes))}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isTrashView ? (
            <button
              type="button"
              disabled={selectedCount === 0 || running || !canEditFile}
              onClick={() => onRun('restore')}
              className="dms-button-secondary"
            >
              <RefreshIcon size={14} />
              {t(locale, 'files.restore')}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={selectedCount === 0 || running || !canDownloadFile || !selectedAvailable}
                title={protectedActionTitle}
                onClick={() => onRun('download')}
                className={clsx(
                  'dms-button-secondary',
                  !selectedAvailable && 'cursor-not-allowed opacity-50',
                )}
              >
                <DownloadIcon size={14} />
                {t(locale, 'viewer.download')}
              </button>
              <button
                type="button"
                disabled={selectedCount === 0 || running || !canEditFile}
                onClick={() => onRun('move')}
                className="dms-button-secondary"
              >
                <FolderIcon size={14} />
                {t(locale, 'files.move')}
              </button>
              <button
                type="button"
                disabled={selectedCount === 0 || running || !canEditFile}
                onClick={() => onRun('copy')}
                className="dms-button-secondary"
              >
                <CheckIcon size={14} />
                {t(locale, 'files.copy')}
              </button>
              <button
                type="button"
                disabled={selectedCount === 0 || running || !canShareFile || !selectedAvailable}
                title={protectedActionTitle}
                onClick={() => onRun('share')}
                className={clsx(
                  'dms-button-secondary',
                  !selectedAvailable && 'cursor-not-allowed opacity-50',
                )}
              >
                <ShareIcon size={14} />
                {t(locale, 'viewer.share')}
              </button>
              <button
                type="button"
                disabled={selectedCount === 0 || running || !canEditFile}
                onClick={() => onRun('tag')}
                className="dms-button-secondary"
              >
                <TagIcon size={14} />
                {t(locale, 'cde.tag')}
              </button>
              <button
                type="button"
                disabled={compareDisabled}
                title={compareTitle}
                onClick={onCompareSelected}
                className={clsx(
                  'dms-button-secondary',
                  compareDisabled && 'cursor-not-allowed opacity-50',
                )}
              >
                <FileTextIcon size={14} />
                {comparing ? t(locale, 'cde.comparing') : t(locale, 'cde.compare')}
              </button>
              {businessActions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  disabled={running}
                  onClick={() => onBusinessAction?.(action.id)}
                  className={clsx(
                    'dms-button-secondary',
                    running && 'cursor-not-allowed opacity-50',
                  )}
                >
                  <FileTextIcon size={14} />
                  {t(locale, action.labelKey)}
                </button>
              ))}
              <button
                type="button"
                disabled={selectedCount === 0 || running || !canDeleteFile}
                onClick={() => onRun('delete')}
                className="dms-button-secondary text-red-700 hover:border-red-200 hover:bg-red-50"
              >
                <TrashIcon size={14} />
                {t(locale, 'transmittal.delete')}
              </button>
            </>
          )}
          <button
            type="button"
            disabled={running}
            onClick={onClear}
            className="dms-icon-button"
            aria-label={t(locale, 'cde.clearSelection')}
          >
            <XIcon size={14} />
          </button>
        </div>
      </div>
      {bulkProgress && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white">
          <div
            className={clsx(
              'h-full rounded-full transition-all',
              bulkProgress.status === 'failed' ? 'bg-amber-500' : 'bg-sky-600',
            )}
            style={{ width: `${Math.max(8, Math.round(progressValue * 100))}%` }}
          />
        </div>
      )}
    </div>
  );
}

export { BulkActionBar as FileBulkActionBar };
