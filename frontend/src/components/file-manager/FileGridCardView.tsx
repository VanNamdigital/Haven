
import { t, useI18n } from '../../lib/i18n';
import { clsx } from 'clsx';
import { DownloadIcon, FileTextIcon, FolderIcon, LockIcon, MoreVertIcon } from '../icons';
import { FileTypeIcon } from '../FileTypeIcon';

import type { FileItem, Folder } from '../../lib/types';

import { FileStatusBadge, formatBytes, getFileAvailability } from '../FileManagerShared';

export function GridView({
  folders,
  files,
  onFolderClick,
  onDownload,
  onPreview,
  onDetails,
  isTrashView,
  selectedFileIds,
  onToggleFile,
  canDownloadFile,
}: {
  folders: Folder[];
  files: FileItem[];
  onFolderClick: (id: string) => void;
  onDownload: (f: FileItem) => void;
  onPreview: (f: FileItem) => void;
  onDetails: (f: FileItem) => void;
  isTrashView: boolean;
  selectedFileIds: Set<string>;
  onToggleFile: (fileId: string, checked: boolean) => void;
  canDownloadFile: boolean;
}): JSX.Element {
  return (
    <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
      {folders.map((folder) => (
        <button
          key={folder.id}
          type="button"
          onClick={() => onFolderClick(folder.id)}
          className="dms-focus group flex min-h-[126px] flex-col items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-center transition-colors hover:border-sky-300 hover:bg-sky-50/40"
        >
          <FolderIcon size={36} className="text-sky-600" />
          <span className="w-full truncate text-xs font-medium text-slate-700">{folder.name}</span>
        </button>
      ))}

      {files.map((file) => (
        <FileGridCard
          key={file.id}
          file={file}
          isTrashView={isTrashView}
          selected={selectedFileIds.has(file.id)}
          onPreview={onPreview}
          onDownload={onDownload}
          onDetails={onDetails}
          onToggleSelected={onToggleFile}
          canDownloadFile={canDownloadFile}
        />
      ))}
    </div>
  );
}

function FileGridCard({
  file,
  isTrashView,
  selected,
  onPreview,
  onDownload,
  onDetails,
  onToggleSelected,
  canDownloadFile,
}: {
  file: FileItem;
  isTrashView: boolean;
  selected: boolean;
  onPreview: (f: FileItem) => void;
  onDownload: (f: FileItem) => void;
  onDetails: (f: FileItem) => void;
  onToggleSelected: (fileId: string, checked: boolean) => void;
  canDownloadFile: boolean;
}): JSX.Element {
  const { locale } = useI18n();
  const availability = getFileAvailability(file);
  const actionsDisabled = isTrashView || !availability.available;

  return (
    <div
      className={clsx(
        'group relative flex min-h-[150px] flex-col items-center gap-2 rounded-lg border bg-white p-3 text-center transition-colors hover:border-sky-300 hover:bg-sky-50/40',
        availability.available ? 'border-slate-200' : 'border-amber-200 bg-amber-50/40',
        selected && 'border-sky-400 bg-sky-50 ring-1 ring-sky-200',
      )}
      title={availability.reason}
    >
      <input
        type="checkbox"
        checked={selected}
        onChange={(event) => onToggleSelected(file.id, event.target.checked)}
        onClick={(event) => event.stopPropagation()}
        aria-label={t(locale, 'cde.select0', file.name)}
        className="absolute left-2 top-2 z-10 h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-500"
      />
      <FileTypeIcon extension={file.extension} mimeType={file.mimeType} size={36} />
      <span className="w-full truncate text-xs font-medium text-slate-700">{file.name}</span>
      <span className="text-[10px] text-slate-400">{formatBytes(file.sizeBytes)}</span>
      <FileStatusBadge file={file} />

      <div className="file-card-actions absolute inset-0 flex items-center justify-center gap-2 rounded-lg bg-white/90 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
        {!isTrashView && (
          <button
            type="button"
            onClick={() => onPreview(file)}
            disabled={actionsDisabled}
            className={clsx(
              'dms-focus flex h-8 w-8 items-center justify-center rounded-md bg-slate-700 text-white transition-colors',
              actionsDisabled
                ? 'cursor-not-allowed opacity-40'
                : 'cursor-pointer hover:bg-slate-800',
            )}
            aria-label={t(locale, 'files.preview')}
          >
            <FileTextIcon size={14} />
          </button>
        )}
        <button
          type="button"
          onClick={() => onDetails(file)}
          className="dms-focus flex h-8 w-8 items-center justify-center rounded-md bg-slate-100 text-slate-700 transition-colors hover:bg-slate-200"
          aria-label={t(locale, 'files.details')}
        >
          <MoreVertIcon size={14} />
        </button>
        <button
          type="button"
          onClick={() => onDownload(file)}
          disabled={actionsDisabled || !canDownloadFile}
          className={clsx(
            'dms-focus flex h-8 w-8 items-center justify-center rounded-md bg-sky-700 text-white transition-colors',
            actionsDisabled || !canDownloadFile
              ? 'cursor-not-allowed opacity-40'
              : 'cursor-pointer hover:bg-sky-800',
          )}
          aria-label={t(locale, 'viewer.download')}
        >
          <DownloadIcon size={14} />
        </button>
      </div>

      {file.lockedBy && (
        <span className="absolute right-2 top-2">
          <LockIcon size={12} className="text-amber-500" />
        </span>
      )}
    </div>
  );
}

export { GridView as FileGridCardView };
