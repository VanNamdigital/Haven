

import { InboxIcon, SearchIcon, XIcon } from '../icons';
import { useI18n } from '../../lib/i18n';

export function EmptyState(): JSX.Element {
  const { t, locale } = useI18n();
  return (
    <div className="dms-state-card">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
        <InboxIcon size={28} />
      </div>
      <p className="text-sm font-semibold text-slate-800">{t(locale, 'files.emptyFolder')}</p>
      <p className="mt-1 max-w-sm text-sm leading-6 text-slate-500">
        {t(locale, 'files.emptyFolderHint')}
      </p>
    </div>
  );
}

export function NoMatchesState({
  filtersActive,
  hasMoreFiles,
  onClearFilters,
}: {
  filtersActive: boolean;
  searchActive: boolean;
  hasMoreFiles: boolean;
  onClearFilters: () => void;
}): JSX.Element {
  const { t, locale } = useI18n();
  const message = t(locale, hasMoreFiles ? 'files.noMatchesMore' : 'files.noMatchesHint');

  return (
    <div className="dms-state-card">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
        <SearchIcon size={26} />
      </div>
      <p className="text-sm font-semibold text-slate-800">{t(locale, 'files.noMatches')}</p>
      <p className="mt-1 max-w-sm text-sm leading-6 text-slate-500">{message}</p>
      {filtersActive && (
        <button type="button" className="dms-button-secondary mt-4" onClick={onClearFilters}>
          <XIcon size={14} />
          {t(locale, 'files.clearFilters')}
        </button>
      )}
    </div>
  );
}

export function FileManagerSkeleton(): JSX.Element {
  return (
    <div className="space-y-3 p-4" role="status" aria-label="Loading files">
      <div className="dms-skeleton h-10 w-full" />
      <div className="dms-skeleton h-12 w-full" />
      <div className="dms-skeleton h-12 w-full" />
      <div className="dms-skeleton h-12 w-5/6" />
    </div>
  );
}


