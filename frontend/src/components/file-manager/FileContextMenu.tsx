import { presetStateLabel } from '../../lib/cdeLabels';
import React from 'react';
import { clsx } from 'clsx';

import type { FileItem, Folder } from '../../lib/types';
import type { LifecycleState, LifecycleTransition } from '../../features/presets/presetTypes';

import { getFileAvailability } from '../FileManagerShared';

import type { FileManagerBusinessAction, FileManagerBusinessActionId } from '../../capabilities/actionRegistry';

import type { useFileExplorerActions } from './useFileExplorerActions';
import { useI18n } from '../../lib/i18n';

type MenuProps = { onManagePermissions: (file: FileItem) => void; isTrashView: boolean;
canEditFile: boolean;
canShareFile: boolean;
canDeleteFile: boolean;
canManageLegalHold: boolean;
lifecycleStates: LifecycleState[];
lifecycleTransitions: LifecycleTransition[];
canTransitionLifecycle: boolean;
onLifecycleTransition: (file: FileItem, toState: string) => Promise<void>;
getBusinessActionsForFile?: (file: FileItem) => readonly FileManagerBusinessAction[];
onBusinessAction?: (action: FileManagerBusinessActionId, file: FileItem) => void;
onDetails: (file: FileItem) => void;
onPreview: (file: FileItem) => void;
onVersions: (file: FileItem) => void; runMenuAction: (event: React.MouseEvent, action: () => void | Promise<void>) => void; } & ReturnType<typeof useFileExplorerActions>;

export function useFileContextMenu({ onManagePermissions, isTrashView, canEditFile, canShareFile, canDeleteFile, canManageLegalHold, getBusinessActionsForFile, onBusinessAction, lifecycleStates, lifecycleTransitions, canTransitionLifecycle, onLifecycleTransition, onDetails, onPreview, onVersions, handleRenameFolder, handleDeleteFolder, handleRestoreFolder, handleMoveFolder, handleCopyFolder, handleShareFolder, handleRenameFile, handleDeleteFile, handleRestoreFile, handleMoveFile, handleCopyFile, handleShareFile, handlePublicLink, handleToggleLock, handleLegalHold, handleFavorite, runMenuAction }: MenuProps) {
  const { t, locale } = useI18n();
  const emptyMenu = <p className="px-4 py-2 text-sm text-slate-500">{t(locale, 'files.noAdditionalActions')}</p>;

  const renderFolderMenu = (folder: Folder) => (
    <div className="py-1">
      {isTrashView ? (
        canEditFile ? (
          <button
            onClick={(e) => runMenuAction(e, () => handleRestoreFolder(folder))}
            className="block w-full px-4 py-2 text-left text-sm text-emerald-700 hover:bg-emerald-50"
          >
            {t(locale, 'files.restore')}
          </button>
        ) : (
          emptyMenu
        )
      ) : (
        <>
          {!canEditFile && !canShareFile && !canDeleteFile && emptyMenu}
          {canEditFile && (
            <>
              <button
                onClick={(e) => runMenuAction(e, () => handleRenameFolder(folder))}
                className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
              >
                {t(locale, 'files.rename')}
              </button>
              <button
                onClick={(e) => runMenuAction(e, () => handleMoveFolder(folder))}
                className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
              >
                {t(locale, 'files.move')}
              </button>
              <button
                onClick={(e) => runMenuAction(e, () => handleCopyFolder(folder))}
                className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
              >
                {t(locale, 'files.copy')}
              </button>
            </>
          )}
          {canShareFile && (
            <button
              onClick={(e) => runMenuAction(e, () => handleShareFolder(folder))}
              className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
            >
              {t(locale, 'files.share')}
            </button>
          )}
          {canDeleteFile && (
            <button
              onClick={(e) => runMenuAction(e, () => handleDeleteFolder(folder))}
              className="block w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50"
            >
              {t(locale, 'files.delete')}
            </button>
          )}
        </>
      )}
    </div>
  );

  const renderFileMenu = (file: FileItem) => {
    const availability = getFileAvailability(file);
    const businessActions = getBusinessActionsForFile?.(file) ?? [];
    const currentState = file.stateKey ?? file.state_key ?? lifecycleStates[0]?.key;
    const transitions = canTransitionLifecycle && currentState
      ? lifecycleTransitions.filter((transition) => transition.from === currentState)
      : [];
    const protectedActionClass = !availability.available
      ? 'cursor-not-allowed text-slate-400 hover:bg-white'
      : 'text-gray-700 hover:bg-gray-100';

    return (
      <div className="py-1">
        {isTrashView ? (
          file.purgeRequestedAt ? (
            <p className="px-4 py-2 text-sm text-amber-700">{t(locale, 'files.trashPurgeInProgress')}</p>
          ) : canEditFile ? (
            <button
              onClick={(e) => runMenuAction(e, () => handleRestoreFile(file))}
              className="block w-full px-4 py-2 text-left text-sm text-emerald-700 hover:bg-emerald-50"
            >
              {t(locale, 'files.restore')}
            </button>
          ) : (
            emptyMenu
          )
        ) : (
          <>
            <button
              onClick={(e) => runMenuAction(e, () => onDetails(file))}
              className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
            >
              {t(locale, 'files.details')}
            </button>
            <button
              disabled={!availability.available}
              title={!availability.available ? availability.reason : undefined}
              onClick={(e) => runMenuAction(e, () => onPreview(file))}
              className={clsx('block w-full px-4 py-2 text-left text-sm', protectedActionClass)}
            >
              {t(locale, 'files.preview')}
            </button>
            <button
              onClick={(e) => runMenuAction(e, () => onVersions(file))}
              className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
            >
              {t(locale, 'files.versions')}
            </button>
            <button
              onClick={(e) => runMenuAction(e, () => handleFavorite(file))}
              className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
            >
              {t(locale, 'files.addFavorite')}
            </button>
            {transitions.length > 0 && (
              <div className="my-1 border-t border-slate-100 pt-1">
                {transitions.map((transition) => {
                  const targetState = lifecycleStates.find((state) => state.key === transition.to);
                  if (!targetState) return null;
                  return (
                    <button
                      key={`${transition.from}-${transition.to}`}
                      onClick={(e) => runMenuAction(e, () => onLifecycleTransition(file, transition.to))}
                      className="block w-full px-4 py-2 text-left text-sm text-sky-700 hover:bg-sky-50"
                    >
                      {t(locale, 'files.lifecycleTransition', presetStateLabel(locale, targetState))}
                    </button>
                  );
                })}
              </div>
            )}
            {businessActions.length > 0 && (
              <div className="my-1 border-t border-slate-100 pt-1">
                {businessActions.map((action) => (
                  <button
                    key={action.id}
                    onClick={(e) => runMenuAction(e, () => onBusinessAction?.(action.id, file))}
                    className="block w-full px-4 py-2 text-left text-sm text-sky-700 hover:bg-sky-50"
                  >
                    {t(locale, action.labelKey)}
                  </button>
                ))}
              </div>
            )}
            {canEditFile && (
              <>
                <button
                  onClick={(e) => runMenuAction(e, () => handleToggleLock(file))}
                  className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
                >
                  {file.lockedBy ? t(locale, 'files.unlock') : t(locale, 'files.lock')}
                </button>
                <button
                  onClick={(e) => runMenuAction(e, () => handleRenameFile(file))}
                  className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
                >
                  {t(locale, 'files.rename')}
                </button>
                <button
                  onClick={(e) => runMenuAction(e, () => handleMoveFile(file))}
                  className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
                >
                  {t(locale, 'files.move')}
                </button>
                <button
                  onClick={(e) => runMenuAction(e, () => handleCopyFile(file))}
                  className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
                >
                  {t(locale, 'files.copy')}
                </button>
              </>
            )}
            {canShareFile && (
              <>
                <button
                  disabled={!availability.available}
                  title={!availability.available ? availability.reason : undefined}
                  onClick={(e) => runMenuAction(e, () => handleShareFile(file))}
                  className={clsx('block w-full px-4 py-2 text-left text-sm', protectedActionClass)}
                >
                  {t(locale, 'files.share')}
                </button>
                <button
                  onClick={(e) => runMenuAction(e, () => onManagePermissions(file))}
                  className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
                >
                  {t(locale, 'files.permissions')}
                </button>
                <button
                  disabled={!availability.available}
                  title={!availability.available ? availability.reason : undefined}
                  onClick={(e) => runMenuAction(e, () => handlePublicLink(file))}
                  className={clsx('block w-full px-4 py-2 text-left text-sm', protectedActionClass)}
                >
                  {t(locale, 'files.publicLink')}
                </button>
              </>
            )}
            {canManageLegalHold && (
              <button
                onClick={(e) => runMenuAction(e, () => handleLegalHold(file))}
                className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
              >
                {t(locale, 'files.legalHold')}
              </button>
            )}
            {canDeleteFile && (
              <button
                onClick={(e) => runMenuAction(e, () => handleDeleteFile(file))}
                className="block w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50"
              >
                {t(locale, 'files.delete')}
              </button>
            )}
          </>
        )}
      </div>
    );
  };

  return { renderFolderMenu, renderFileMenu };
}
