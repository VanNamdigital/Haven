import { presetStateLabel } from '../../lib/cdeLabels';
import React, { useState } from 'react';
import { clsx } from 'clsx';
import { DownloadIcon, FileTextIcon, FolderIcon, LockIcon, MoreVertIcon } from '../icons';
import { FileTypeIcon } from '../FileTypeIcon';

import type { FileItem, Folder } from '../../lib/types';
import type { LifecycleState, LifecycleTransition } from '../../features/presets/presetTypes';

import { type ContextMenuState, FileStatusBadge, type SortDir, type SortField, formatBytes, formatDate, getFileAvailability, getFileVersionLabel } from '../FileManagerShared';
import { ActionBtn, SortTh } from '../FileManagerUiParts';
import type { FileManagerBusinessAction, FileManagerBusinessActionId } from '../../capabilities/actionRegistry';

import { useFileExplorerActions } from './useFileExplorerActions';
import { useFileContextMenu } from './FileContextMenu';
import { useI18n } from '../../lib/i18n';
export function ListView({
  folders,
  allFolders,
  files,
  sortField,
  sortDir,
  onSort,
  onFolderClick,
  onDownload,
  onPreview,
  onVersions,
  onDetails,
  onManageShare,
  onManagePermissions,
  activeMenu,
  onMenuToggle,
  workspaceId,
  onRefresh,
  onError,
  isTrashView,
  selectedFileIds,
  onToggleFile,
  onToggleAllFiles,
  canDownloadFile,
  canEditFile,
  canShareFile,
  canDeleteFile,
  canManageLegalHold,
  getBusinessActionsForFile,
  onBusinessAction,
  lifecycleStates,
  lifecycleTransitions,
  canTransitionLifecycle,
  onLifecycleTransition,
}: {
  folders: Folder[];
  allFolders: Folder[];
  files: FileItem[];
  sortField: SortField;
  sortDir: SortDir;
  onSort: (f: SortField) => void;
  onFolderClick: (id: string) => void;
  onDownload: (f: FileItem) => void;
  onPreview: (f: FileItem) => void;
  onVersions: (f: FileItem) => void;
  onDetails: (f: FileItem) => void;
  onManageShare: (f: FileItem) => void;
  onManagePermissions: (f: FileItem) => void;
  activeMenu: string | null;
  onMenuToggle: (id: string | null) => void;
  workspaceId: string | null;
  onRefresh: () => void;
  onError: (err: string) => void;
  isTrashView: boolean;
  selectedFileIds: Set<string>;
  onToggleFile: (fileId: string, checked: boolean) => void;
  onToggleAllFiles: (checked: boolean) => void;
  canDownloadFile: boolean;
  canEditFile: boolean;
  canShareFile: boolean;
  canDeleteFile: boolean;
  canManageLegalHold: boolean;
  getBusinessActionsForFile?: (file: FileItem) => readonly FileManagerBusinessAction[];
  onBusinessAction?: (actionId: FileManagerBusinessActionId, file: FileItem) => void;
  lifecycleStates: LifecycleState[];
  lifecycleTransitions: LifecycleTransition[];
  canTransitionLifecycle: boolean;
  onLifecycleTransition: (file: FileItem, toState: string) => Promise<void>;
}): JSX.Element {
  const { t, locale } = useI18n();
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const { handleRenameFolder, handleDeleteFolder, handleRestoreFolder, handleMoveFolder, handleCopyFolder, handleShareFolder, handleRenameFile, handleDeleteFile, handleRestoreFile, handleMoveFile, handleCopyFile, handleShareFile, handlePublicLink, handleToggleLock, handleLegalHold, handleFavorite } = useFileExplorerActions({ workspaceId, allFolders, onRefresh, onError, onManageShare });

  const closeMenus = () => {
    onMenuToggle(null);
    setContextMenu(null);
  };

  const openContextMenu = (event: React.MouseEvent, type: 'file' | 'folder', id: string) => {
    event.preventDefault();
    event.stopPropagation();

    const menuWidth = 192;
    const menuHeight = 560;
    const x = Math.min(event.clientX, window.innerWidth - menuWidth - 8);
    const y = Math.min(event.clientY, window.innerHeight - menuHeight - 8);

    onMenuToggle(null);
    setContextMenu({
      type,
      id,
      x: Math.max(8, x),
      y: Math.max(8, y),
    });
  };

  const runMenuAction = (event: React.MouseEvent, action: () => void | Promise<void>) => {
    event.stopPropagation();
    closeMenus();
    void action();
  };

  const { renderFolderMenu, renderFileMenu } = useFileContextMenu({ onManagePermissions, isTrashView, canEditFile, canShareFile, canDeleteFile, canManageLegalHold, getBusinessActionsForFile, onBusinessAction, lifecycleStates, lifecycleTransitions, canTransitionLifecycle, onLifecycleTransition, onDetails, onPreview, onVersions, handleRenameFolder, handleDeleteFolder, handleRestoreFolder, handleMoveFolder, handleCopyFolder, handleShareFolder, handleRenameFile, handleDeleteFile, handleRestoreFile, handleMoveFile, handleCopyFile, handleShareFile, handlePublicLink, handleToggleLock, handleLegalHold, handleFavorite, runMenuAction });

  const contextFolder =
    contextMenu?.type === 'folder'
      ? folders.find((folder) => folder.id === contextMenu.id)
      : undefined;
  const contextFile =
    contextMenu?.type === 'file' ? files.find((file) => file.id === contextMenu.id) : undefined;
  const allFilesSelected = files.length > 0 && files.every((file) => selectedFileIds.has(file.id));

  return (
    <div className="w-full min-w-0" onClick={() => setContextMenu(null)}>
      <div className="file-list w-full min-w-0">
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/60">
              <th scope="col" className="file-list-select w-12 px-4 py-3">
                <input
                  type="checkbox"
                  checked={allFilesSelected}
                  disabled={files.length === 0}
                  onChange={(event) => onToggleAllFiles(event.target.checked)}
                  aria-label={t(locale, 'files.selectAll')}
                  className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-500"
                />
              </th>
              <SortTh
                field="name"
                active={sortField}
                dir={sortDir}
                onSort={onSort}
                className="px-3"
              >
                {t(locale, 'files.name')}
              </SortTh>
              <SortTh
                field="size"
                active={sortField}
                dir={sortDir}
                onSort={onSort}
                className="file-list-size w-32 px-4 text-right"
              >
                {t(locale, 'files.size')}
              </SortTh>
              <SortTh
                field="version"
                active={sortField}
                dir={sortDir}
                onSort={onSort}
                className="file-list-version w-32 px-4 text-center"
              >
                {t(locale, 'files.version')}
              </SortTh>
              <SortTh
                field="type"
                active={sortField}
                dir={sortDir}
                onSort={onSort}
                className="file-list-type w-40 px-4"
              >
                {t(locale, 'files.type')}
              </SortTh>
              <SortTh
                field="updatedAt"
                active={sortField}
                dir={sortDir}
                onSort={onSort}
                className="file-list-modified w-40 px-4"
              >
                {t(locale, 'files.modified')}
              </SortTh>
              <th scope="col" className="file-list-actions w-32 whitespace-nowrap px-4 py-3 text-right text-xs font-medium text-slate-500 uppercase tracking-wide">
                {t(locale, 'files.actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {folders.map((folder) => (
              <tr
                key={folder.id}
                className="file-row cursor-pointer"
                onClick={() => onFolderClick(folder.id)}
                onContextMenu={(e) => openContextMenu(e, 'folder', folder.id)}
                title={t(locale, 'files.clickToOpen')}
              >
                <td className="file-list-select px-4 py-3" />
                <td className="px-3 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <FolderIcon size={18} className="shrink-0 text-blue-400" />
                    <span className="min-w-0 truncate font-medium text-slate-800" title={folder.name}>
                      {folder.name}
                    </span>
                  </div>
                </td>
                <td className="file-list-size px-4 py-3 text-right text-slate-400">-</td>
                <td className="file-list-version px-4 py-3 text-center text-slate-400">-</td>
                <td className="file-list-type px-4 py-3 text-slate-400">{t(locale, 'files.folder')}</td>
                <td className="file-list-modified px-4 py-3 text-slate-400">-</td>
                <td className="file-list-actions px-4 py-3 text-right">
                  <div className="relative inline-block text-left">
                    <ActionBtn
                      label={t(locale, 'common.moreOptions')}
                      onClick={(e) => {
                        e.stopPropagation();
                        setContextMenu(null);
                        onMenuToggle(activeMenu === folder.id ? null : folder.id);
                      }}
                    >
                      <MoreVertIcon size={14} />
                    </ActionBtn>
                    {activeMenu === folder.id && (
                      <div className="absolute right-0 z-10 mt-2 w-48 origin-top-right rounded-md bg-white shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none">
                        {renderFolderMenu(folder)}
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ))}

            {files.map((file) => (
              <FileTableRow
                key={file.id}
                file={file}
                isTrashView={isTrashView}
                selected={selectedFileIds.has(file.id)}
                activeMenu={activeMenu}
                onPreview={onPreview}
                onDownload={onDownload}
                onToggleSelected={onToggleFile}
                onContextMenu={openContextMenu}
                onMenuToggle={onMenuToggle}
                renderFileMenu={renderFileMenu}
                canDownloadFile={canDownloadFile}
                lifecycleStates={lifecycleStates}
              />
            ))}
          </tbody>
        </table>
      </div>

      {contextMenu && (
        <div
          className="fixed inset-0 z-40"
          onClick={closeMenus}
          onContextMenu={(e) => {
            e.preventDefault();
            closeMenus();
          }}
        >
          <div
            className="dms-menu absolute w-48 overflow-y-auto focus:outline-none"
            style={{
              left: contextMenu.x,
              top: contextMenu.y,
              maxHeight: `calc(100dvh - ${contextMenu.y + 8}px)`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {contextFolder && renderFolderMenu(contextFolder)}
            {contextFile && renderFileMenu(contextFile)}
          </div>
        </div>
      )}
    </div>
  );
}

function FileTableRow({
  file,
  isTrashView,
  selected,
  activeMenu,
  onPreview,
  onDownload,
  onToggleSelected,
  onContextMenu,
  onMenuToggle,
  renderFileMenu,
  canDownloadFile,
  lifecycleStates,
}: {
  file: FileItem;
  isTrashView: boolean;
  selected: boolean;
  activeMenu: string | null;
  onPreview: (f: FileItem) => void;
  onDownload: (f: FileItem) => void;
  onToggleSelected: (fileId: string, checked: boolean) => void;
  onContextMenu: (event: React.MouseEvent, type: 'file' | 'folder', id: string) => void;
  onMenuToggle: (id: string | null) => void;
  renderFileMenu: (file: FileItem) => React.ReactNode;
  canDownloadFile: boolean;
  lifecycleStates: LifecycleState[];
}): JSX.Element {
  const { t, locale } = useI18n();
  const availability = getFileAvailability(file);
  const actionsDisabled = isTrashView || !availability.available;

  return (
    <tr
      className={clsx('file-row group cursor-default', !availability.available && 'bg-amber-50/40')}
      onDoubleClick={() => {
        if (!actionsDisabled) onPreview(file);
      }}
      onContextMenu={(e) => onContextMenu(e, 'file', file.id)}
      title={actionsDisabled ? availability.reason : t(locale, 'files.doubleClickToPreview')}
    >
      <td className="file-list-select px-4 py-3">
        <input
          type="checkbox"
          checked={selected}
          onChange={(event) => onToggleSelected(file.id, event.target.checked)}
          onClick={(event) => event.stopPropagation()}
          aria-label={t(locale, 'cde.select0', file.name)}
          className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-500"
        />
      </td>
      <td className="px-3 py-3">
        <div className="flex min-w-0 items-start gap-2">
          <span className="shrink-0 pt-0.5">
            <FileTypeIcon extension={file.extension} mimeType={file.mimeType} size={18} />
          </span>
          <div className="file-list-labels flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 max-w-full truncate font-medium text-slate-800" title={file.name}>{file.name}</span>
            {file.lockedBy && <LockIcon size={13} className="shrink-0 text-amber-500" />}
            <FileStatusBadge file={file} />
            {isTrashView && file.purgeRequestedAt && (
              <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200">
                {t(locale, 'files.trashPurgeQueued')}
              </span>
            )}
            {(() => {
              const stateKey = file.stateKey ?? file.state_key ?? lifecycleStates[0]?.key;
              const state = lifecycleStates.find((item) => item.key === stateKey);
              return state ? (
                <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider" style={{ backgroundColor: `${state.color}22`, border: `1px solid ${state.color}66`, color: state.color }} title={presetStateLabel(locale, state)}>
                  {presetStateLabel(locale, state)}
                </span>
              ) : null;
            })()}
            {file.ocrMatch && (
              <span className="inline-flex items-center rounded-full bg-purple-50 px-2 py-0.5 text-[11px] font-medium text-purple-700" title={file.ocrMatch.context ?? file.ocrMatch.text}>
                OCR
              </span>
            )}
          </div>
        </div>
      </td>
      <td className="file-list-size whitespace-nowrap px-4 py-3 text-right text-slate-500 tabular-nums">
        {formatBytes(file.sizeBytes)}
      </td>
      <td className="file-list-version whitespace-nowrap px-4 py-3 text-center text-slate-500 tabular-nums">
        {getFileVersionLabel(file)}
      </td>
      <td className="file-list-type px-4 py-3 text-slate-400">
        <span className="block truncate" title={file.mimeType}>{file.mimeType}</span>
      </td>
      <td className="file-list-modified whitespace-nowrap px-4 py-3 text-slate-400">{formatDate(file.updatedAt)}</td>
      <td className="file-list-actions px-4 py-3">
        <div className="flex items-center justify-end gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <ActionBtn
            label={t(locale, 'files.preview')}
            disabled={actionsDisabled}
            onClick={(e) => {
              e.stopPropagation();
              onPreview(file);
            }}
          >
            <FileTextIcon size={14} />
          </ActionBtn>
          <ActionBtn
            label={t(locale, 'common.download')}
            disabled={actionsDisabled || !canDownloadFile}
            onClick={(e) => {
              e.stopPropagation();
              onDownload(file);
            }}
          >
            <DownloadIcon size={14} />
          </ActionBtn>
          <div className="relative inline-block text-left">
            <ActionBtn
              label={t(locale, 'common.moreOptions')}
              onClick={(e) => {
                e.stopPropagation();
                onMenuToggle(activeMenu === file.id ? null : file.id);
              }}
            >
              <MoreVertIcon size={14} />
            </ActionBtn>
            {activeMenu === file.id && (
              <div className="absolute right-0 z-10 mt-2 w-48 origin-top-right rounded-md bg-white shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none">
                {renderFileMenu(file)}
              </div>
            )}
          </div>
        </div>
      </td>
    </tr>
  );
}

export { ListView as FileTableListView };
