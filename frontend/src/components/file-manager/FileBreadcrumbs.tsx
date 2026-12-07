import React from 'react';
import { clsx } from 'clsx';
import { ChevronRightIcon, FolderIcon } from '../icons';
import type { Folder } from '../../lib/types';
import { getFolderHierarchy, isWorkspaceRoot } from '../../lib/folderHierarchy';
import { useI18n } from '../../lib/i18n';

type BreadcrumbProps = {
  folders: Folder[];
  currentFolderId: string | null;
  onNavigate: (folderId: string) => void;
  workspaceId?: string | null;
  workspaceName?: string;
  onHomeNavigate?: () => void;
};

export function Breadcrumb({
  folders,
  currentFolderId,
  onNavigate,
  workspaceId,
  workspaceName,
  onHomeNavigate,
}: BreadcrumbProps): JSX.Element {
  const { t } = useI18n();
  const hierarchy = getFolderHierarchy(folders, currentFolderId, workspaceId);
  const path = hierarchy.filter((folder) => !isWorkspaceRoot(folder));
  const root =
    hierarchy.find(isWorkspaceRoot) ??
    folders.find(
      (folder) => (!workspaceId || folder.workspaceId === workspaceId) && isWorkspaceRoot(folder),
    );

  return (
    <nav aria-label={t('cde.breadcrumb')} className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
      <button
        type="button"
        onClick={() => (onHomeNavigate ? onHomeNavigate() : onNavigate(root?.id ?? ''))}
        className={clsx(
          'dms-focus flex items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-colors',
          !currentFolderId
            ? 'text-slate-900'
            : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700',
        )}
      >
        <FolderIcon size={14} className="text-slate-400" />
        {t('nav.home')}
      </button>

      <ChevronRightIcon size={14} className="shrink-0 text-slate-300" />
      <button
        type="button"
        title={workspaceName ?? t('common.project')}
        aria-current={path.length ? undefined : 'page'}
        onClick={() => onNavigate(root?.id ?? '')}
        className="dms-focus max-w-[220px] truncate rounded-md px-1.5 py-1 font-semibold text-slate-800 hover:bg-slate-100"
      >
        {workspaceName ?? t('common.project')}
      </button>

      {path.map((folder, i) => (
        <React.Fragment key={folder.id}>
          <ChevronRightIcon size={14} className="shrink-0 text-slate-300" />
          <button
            type="button"
            onClick={() => onNavigate(folder.id)}
            title={folder.name}
            aria-current={i === path.length - 1 ? 'page' : undefined}
            className={clsx(
              'dms-focus max-w-[140px] truncate rounded px-1.5 py-0.5 font-medium transition-colors',
              i === path.length - 1
                ? 'text-slate-900'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700',
            )}
          >
            {folder.name}
          </button>
        </React.Fragment>
      ))}
    </nav>
  );
}

export { Breadcrumb as FileBreadcrumbs };
