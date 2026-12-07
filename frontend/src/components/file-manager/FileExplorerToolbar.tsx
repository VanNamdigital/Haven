import { t, useI18n } from '../../lib/i18n';

import { clsx } from 'clsx';
import { RefreshIcon, XIcon } from '../icons';

import { AVAILABILITY_FILTER_OPTIONS, KIND_FILTER_OPTIONS, type AvailabilityFilter, type KindFilter } from '../FileManagerShared';

export function FileExplorerToolbar({
  availabilityFilter,
  kindFilter,
  folderCount,
  fileCount,
  totalFolderCount,
  loadedFileCount,
  totalFileCount,
  blockedFileCount,
  pendingScanCount,
  searchActive,
  hasMoreFiles,
  loadingMoreFiles,
  onAvailabilityFilterChange,
  onKindFilterChange,
  onLoadMoreFiles,
  onClearFilters,
}: {
  availabilityFilter: AvailabilityFilter;
  kindFilter: KindFilter;
  folderCount: number;
  fileCount: number;
  totalFolderCount: number;
  loadedFileCount: number;
  totalFileCount: number;
  blockedFileCount: number;
  pendingScanCount: number;
  searchActive: boolean;
  hasMoreFiles: boolean;
  loadingMoreFiles: boolean;
  onAvailabilityFilterChange: (value: AvailabilityFilter) => void;
  onKindFilterChange: (value: KindFilter) => void;
  onLoadMoreFiles?: () => void | Promise<void>;
  onClearFilters: () => void;
}): JSX.Element {
  const { locale } = useI18n();
  const filtersActive = availabilityFilter !== 'all' || kindFilter !== 'all';
  const totalVisible = folderCount + fileCount;
  const totalLoaded = totalFolderCount + loadedFileCount;

  return (
    <div
      className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-4 py-2"
      aria-live="polite"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-semibold text-slate-700">
          {t(locale, 'cde.shownCount', totalVisible)}
          {(filtersActive || searchActive) && t(locale, 'cde.loadedCount', totalLoaded)}
          <span className="font-normal text-slate-500">
            {' '}
            - {t(locale, 'cde.folderFileCounts', folderCount, fileCount)}
          </span>
        </p>
        {(blockedFileCount > 0 || pendingScanCount > 0) && (
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {pendingScanCount > 0 && t(locale, 'cde.pendingScanCount', pendingScanCount)}
            {pendingScanCount > 0 && blockedFileCount > pendingScanCount && ' - '}
            {blockedFileCount > pendingScanCount &&
              t(locale, 'cde.blockedScanCount', blockedFileCount - pendingScanCount)}
          </p>
        )}
      </div>

      {hasMoreFiles && (
        <button
          type="button"
          className="dms-button-secondary h-9 px-2.5 text-xs"
          disabled={loadingMoreFiles}
          aria-label={t(locale, 'cde.loadMoreFiles')}
          title={t(locale, 'cde.loaded0Of1Files', loadedFileCount, totalFileCount)}
          onClick={() => {
            void onLoadMoreFiles?.();
          }}
        >
          <RefreshIcon size={13} className={clsx(loadingMoreFiles && 'animate-spin')} />
          {loadingMoreFiles ? t(locale, 'common.loading') : `${loadedFileCount}/${totalFileCount}`}
        </button>
      )}

      <select
        value={availabilityFilter}
        onChange={(event) =>
          onAvailabilityFilterChange(event.currentTarget.value as AvailabilityFilter)
        }
        aria-label={t(locale, 'cde.scanStatusFilter')}
        className="dms-focus h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
      >
        {AVAILABILITY_FILTER_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {t(locale, option.labelKey)}
          </option>
        ))}
      </select>

      <select
        value={kindFilter}
        onChange={(event) => onKindFilterChange(event.currentTarget.value as KindFilter)}
        aria-label={t(locale, 'cde.fileTypeFilter')}
        className="dms-focus h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
      >
        {KIND_FILTER_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {t(locale, option.labelKey)}
          </option>
        ))}
      </select>

      {filtersActive && (
        <button
          type="button"
          onClick={onClearFilters}
          className="dms-button-secondary h-9 px-2.5 text-xs"
        >
          <XIcon size={13} />
          {t(locale, 'cde.clear')}
        </button>
      )}
    </div>
  );
}
