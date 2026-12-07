

import { useDialog } from '../AppFeedback';
import type { FileItem, Folder } from '../../lib/types';
import { api } from '../../lib/api';
import { getFileAvailability } from '../FileManagerShared';
import { formatErrorMessage, useI18n } from '../../lib/i18n';

export function useFileExplorerActions({ workspaceId, allFolders, onRefresh, onError, onManageShare }: { workspaceId: string | null; allFolders: Folder[]; onRefresh: () => void; onError: (message: string) => void; onManageShare: (file: FileItem) => void; }) {
  const dialog = useDialog();
  const { t, locale } = useI18n();
  const permissionOptions = [
    { value: 'view', label: 'View' },
    { value: 'download', label: 'Download' },
    { value: 'comment', label: 'Comment' },
    { value: 'edit', label: 'Edit' },
  ];
  const folderOptions = allFolders.map((folder) => ({
    value: folder.id,
    label: folder.path || folder.name,
  }));

  const handleRenameFolder = async (folder: Folder) => {
    if (!workspaceId) return;
    const values = await dialog.prompt({
      title: t(locale, 'files.renameFolder'),
      submitLabel: t(locale, 'files.rename'),
      fields: [{ name: 'name', label: t(locale, 'files.folderName'), defaultValue: folder.name, required: true }],
    });
    const name = values?.name.trim();
    if (!name || name === folder.name) return;
    try {
      await api.patch(`/workspaces/${workspaceId}/folders/${folder.id}/rename`, { name });
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleDeleteFolder = async (folder: Folder) => {
    if (!workspaceId) return;
    const confirmed = await dialog.confirm({
      title: t(locale, 'files.deleteFolder'),
      description: `Move "${folder.name}" to the recycle bin?`,
      confirmLabel: t(locale, 'files.delete'),
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/workspaces/${workspaceId}/folders/${folder.id}`);
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleRestoreFolder = async (folder: Folder) => {
    if (!workspaceId) return;
    try {
      await api.post(`/workspaces/${workspaceId}/folders/${folder.id}/restore`);
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleMoveFolder = async (folder: Folder) => {
    if (!workspaceId) return;
    const values = await dialog.prompt({
      title: t(locale, 'files.moveFolder'),
      description: `Choose a destination for "${folder.name}".`,
      submitLabel: t(locale, 'files.move'),
      fields: [
        {
          name: 'targetFolderId',
          label: t(locale, 'files.destinationFolder'),
          type: 'select',
          required: true,
          options: folderOptions.filter((option) => option.value !== folder.id),
        },
      ],
    });
    const targetFolderId = values?.targetFolderId;
    if (!targetFolderId) return;
    try {
      const target = allFolders.find((item) => item.id === targetFolderId);
      if (!target) throw new Error('Target folder not found.');
      await api.patch(`/workspaces/${workspaceId}/folders/${folder.id}/move`, {
        targetParentId: target.id,
      });
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleCopyFolder = async (folder: Folder) => {
    if (!workspaceId) return;
    const values = await dialog.prompt({
      title: t(locale, 'files.copyFolder'),
      description: `Choose a destination and name for a copy of "${folder.name}".`,
      submitLabel: t(locale, 'files.copy'),
      fields: [
        {
          name: 'targetFolderId',
          label: t(locale, 'files.destinationFolder'),
          type: 'select',
          required: true,
          options: folderOptions,
        },
        { name: 'name', label: 'Copy name', defaultValue: `Copy of ${folder.name}` },
      ],
    });
    const targetFolderId = values?.targetFolderId;
    const name = values?.name.trim();
    if (!targetFolderId) return;
    try {
      const target = allFolders.find((item) => item.id === targetFolderId);
      if (!target) throw new Error('Target folder not found.');
      await api.post(`/workspaces/${workspaceId}/folders/${folder.id}/copy`, {
        targetParentId: target.id,
        ...(name ? { name } : {}),
      });
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleShareFolder = async (folder: Folder) => {
    if (!workspaceId) return;
    const values = await dialog.prompt({
      title: t(locale, 'files.shareFolder'),
      description: `Grant access to "${folder.name}".`,
      submitLabel: t(locale, 'files.share'),
      fields: [
        { name: 'email', label: t(locale, 'files.userEmail'), type: 'email', required: true },
        {
          name: 'permission',
          label: t(locale, 'files.permission'),
          type: 'select',
          defaultValue: 'view',
          required: true,
          options: permissionOptions,
        },
      ],
    });
    if (!values) return;
    const email = values?.email.trim();
    const permission = values?.permission ?? 'view';
    if (!email) return;
    try {
      await api.post('/shares', {
        workspaceId,
        resourceType: 'folder',
        resourceId: folder.id,
        grantedToEmail: email.trim(),
        permission,
      });
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleRenameFile = async (file: FileItem) => {
    if (!workspaceId) return;
    const values = await dialog.prompt({
      title: t(locale, 'files.renameFile'),
      submitLabel: t(locale, 'files.rename'),
      fields: [{ name: 'name', label: t(locale, 'files.fileName'), defaultValue: file.name, required: true }],
    });
    const name = values?.name.trim();
    if (!name || name === file.name) return;
    try {
      await api.patch(`/files/${file.id}/rename`, { name }, { params: { workspaceId } });
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleDeleteFile = async (file: FileItem) => {
    if (!workspaceId) return;
    const confirmed = await dialog.confirm({
      title: t(locale, 'files.deleteFile'),
      description: `Move "${file.name}" to the recycle bin?`,
      confirmLabel: t(locale, 'files.delete'),
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/files/${file.id}`, { params: { workspaceId } });
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleRestoreFile = async (file: FileItem) => {
    if (!workspaceId) return;
    try {
      await api.post(`/files/${file.id}/restore`, null, { params: { workspaceId } });
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleMoveFile = async (file: FileItem) => {
    if (!workspaceId) return;
    const values = await dialog.prompt({
      title: t(locale, 'files.moveFile'),
      description: `Choose a destination for "${file.name}".`,
      submitLabel: t(locale, 'files.move'),
      fields: [
        {
          name: 'targetFolderId',
          label: t(locale, 'files.destinationFolder'),
          type: 'select',
          required: true,
          options: folderOptions,
        },
      ],
    });
    const targetFolderId = values?.targetFolderId;
    if (!targetFolderId) return;
    try {
      const target = allFolders.find((item) => item.id === targetFolderId);
      if (!target) throw new Error('Target folder not found.');
      await api.patch(
        `/files/${file.id}/move`,
        { targetFolderId: target.id },
        { params: { workspaceId } },
      );
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleCopyFile = async (file: FileItem) => {
    if (!workspaceId) return;
    const values = await dialog.prompt({
      title: t(locale, 'files.copyFile'),
      description: `Choose a destination and name for a copy of "${file.name}".`,
      submitLabel: t(locale, 'files.copy'),
      fields: [
        {
          name: 'targetFolderId',
          label: t(locale, 'files.destinationFolder'),
          type: 'select',
          required: true,
          options: folderOptions,
        },
        { name: 'name', label: 'Copy name', defaultValue: `Copy of ${file.name}` },
      ],
    });
    const targetFolderId = values?.targetFolderId;
    const name = values?.name.trim();
    if (!targetFolderId) return;
    try {
      const target = allFolders.find((item) => item.id === targetFolderId);
      if (!target) throw new Error('Target folder not found.');
      await api.post(
        `/files/${file.id}/copy`,
        {
          targetFolderId: target.id,
          ...(name ? { name } : {}),
        },
        { params: { workspaceId } },
      );
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleShareFile = async (file: FileItem) => {
    if (!workspaceId) return;
    const availability = getFileAvailability(file);
    if (!availability.available) {
      onError(`Share blocked: ${availability.reason}`);
      return;
    }
    onManageShare(file);
  };

  const handlePublicLink = async (file: FileItem) => {
    if (!workspaceId) return;
    const availability = getFileAvailability(file);
    if (!availability.available) {
      onError(`Public link blocked: ${availability.reason}`);
      return;
    }
    onManageShare(file);
  };

  const handleToggleLock = async (file: FileItem) => {
    if (!workspaceId) return;
    try {
      await api.patch(
        `/files/${file.id}/lock`,
        { lock: !file.lockedBy },
        { params: { workspaceId } },
      );
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleLegalHold = async (file: FileItem) => {
    if (!workspaceId) return;
    const values = await dialog.prompt({
      title: t(locale, 'files.legalHold'),
      description: `Set or clear legal hold for "${file.name}". Leave date empty to clear.`,
      submitLabel: t(locale, 'files.apply'),
      fields: [
        { name: 'legalHoldUntil', label: t(locale, 'files.holdUntil'), defaultValue: '' },
        { name: 'legalHoldReason', label: t(locale, 'files.reason'), defaultValue: '' },
      ],
    });
    if (!values) return;
    try {
      await api.patch(
        `/files/${file.id}/legal-hold`,
        {
          legalHoldUntil: values.legalHoldUntil.trim() || null,
          legalHoldReason: values.legalHoldReason.trim() || null,
        },
        { params: { workspaceId } },
      );
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  const handleFavorite = async (file: FileItem) => {
    try {
      await api.post(`/favorites/${file.id}`);
      onRefresh();
    } catch (err) {
      onError(formatErrorMessage(err, locale));
    }
  };

  return { handleRenameFolder, handleDeleteFolder, handleRestoreFolder, handleMoveFolder, handleCopyFolder, handleShareFolder, handleRenameFile, handleDeleteFile, handleRestoreFile, handleMoveFile, handleCopyFile, handleShareFile, handlePublicLink, handleToggleLock, handleLegalHold, handleFavorite };
}
