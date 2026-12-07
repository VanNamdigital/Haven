import { t, useI18n } from '../lib/i18n';
import { cdeValueLabel } from '../lib/cdeLabels';
import { useCallback, useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { FileTextIcon, PlusIcon, ShareIcon, XIcon } from './icons';
import { FileTypeIcon } from './FileTypeIcon';
import { useDialog, useToast } from './AppFeedback';
import { FileCommentsPanel } from './FileCommentsPanel';
import { DynamicMetadataForm } from '../features/metadata/DynamicMetadataForm';
import { useCapabilityContext } from '../capabilities/CapabilityContext';
import { isCapabilityWritable } from '../capabilities/capabilityTypes';
import type {
  EffectiveAccessResponse,
  FileItem,
  IssueItem,
  PublicLinkItem,
  ShareItem,
} from '../lib/types';
import { api } from '../lib/api';
import { unwrapListPayload } from '../lib/pagination';
import {
  FileStatusBadge,
  type FileDetailState,
  formatBytes,
  formatDate,
  getFileAvailability,
  getFileVersionLabel,
} from './FileManagerShared';

export function ShareManagerDialog({
  file,
  workspaceId,
  onClose,
  onChanged,
}: {
  file: FileItem;
  workspaceId: string;
  onClose: () => void;
  onChanged: () => void;
}): JSX.Element {
  const { locale } = useI18n();
  const dialog = useDialog();
  const { showToast } = useToast();
  const [access, setAccess] = useState<EffectiveAccessResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const permissionOptions = [
    { value: 'view', label: t(locale, 'common.view') },
    { value: 'download', label: t(locale, 'viewer.download') },
    { value: 'comment', label: t(locale, 'cde.comment') },
    { value: 'edit', label: t(locale, 'transmittal.edit') },
  ];

  const loadAccess = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/shares/resource/${file.id}/effective-access`, {
        params: { workspaceId, resourceType: 'file' },
      });
      setAccess((res.data?.data ?? res.data) as EffectiveAccessResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'cde.failedToLoadSharingAccess'));
    } finally {
      setLoading(false);
    }
  }, [file.id, workspaceId, locale]);

  useEffect(() => {
    loadAccess().catch(() => undefined);
  }, [loadAccess]);

  const createShare = async (): Promise<void> => {
    const values = await dialog.prompt({
      title: t(locale, 'cde.shareFile'),
      description: t(locale, 'cde.grantDirectAccessTo0EnterEmailsSeparatedByCommas', file.name),
      submitLabel: t(locale, 'viewer.share'),
      fields: [
        { name: 'emails', label: t(locale, 'cde.userEmails'), type: 'textarea', required: true, placeholder: 'user1@example.com, user2@example.com' },
        {
          name: 'permission',
          label: t(locale, 'permissions.permission'),
          type: 'select',
          defaultValue: 'view',
          required: true,
          options: permissionOptions,
        },
        { name: 'expiresAt', label: t(locale, 'cde.expiresAtOptionalISOdate'), defaultValue: '' },
      ],
    });
    if (!values) return;
    const emails = values.emails.split(/[,\n]/).map((e: string) => e.trim()).filter(Boolean);
    if (emails.length === 0) return;
    let successCount = 0;
    let failCount = 0;
    for (const email of emails) {
      try {
        await api.post('/shares', {
          workspaceId,
          resourceType: 'file',
          resourceId: file.id,
          grantedToEmail: email,
          permission: values.permission || 'view',
          ...(values.expiresAt.trim() ? { expiresAt: values.expiresAt.trim() } : {}),
        });
        successCount++;
      } catch {
        failCount++;
      }
    }
    if (successCount > 0) {
      showToast({ tone: 'success', title: t(locale, 'cde.fileShared'), message: t(locale, 'cde.sharingGrantedCount', successCount) + (failCount > 0 ? t(locale, 'cde.sharingFailedCount', failCount) : '') });
      await loadAccess();
      onChanged();
    }
    if (failCount > 0 && successCount === 0) {
      showToast({ tone: 'error', title: t(locale, 'cde.shareFailed'), message: t(locale, 'cde.couldNotShareWithAnyOfTheSpecifiedUsers') });
    }
  };

  const updateShare = async (share: ShareItem, permission: string): Promise<void> => {
    try {
      await api.patch(`/shares/${share.id}`, { permission });
      showToast({ tone: 'success', title: t(locale, 'cde.shareUpdated'), message: permission });
      await loadAccess();
      onChanged();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.shareUpdateFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotUpdateShare'),
      });
    }
  };

  const revokeShare = async (share: ShareItem): Promise<void> => {
    const confirmed = await dialog.confirm({
      title: t(locale, 'cde.revokeShare'),
      description: t(locale, 'cde.removeDirectAccessFor0', share.grantedToUser?.email ?? share.grantedTo ?? t(locale, 'cde.thisUser')),
      confirmLabel: t(locale, 'admin.users.revokeSession'),
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/shares/${share.id}`);
      showToast({ tone: 'success', title: t(locale, 'cde.shareRevoked') });
      await loadAccess();
      onChanged();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.revokeFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotRevokeShare'),
      });
    }
  };

  const createPublicLink = async (): Promise<void> => {
    const values = await dialog.prompt({
      title: t(locale, 'cde.createPublicLink'),
      description:
        t(locale, 'cde.publicLinkPolicyHint'),
      submitLabel: t(locale, 'cde.createLink'),
      fields: [
        { name: 'password', label: t(locale, 'cde.password'), type: 'password', defaultValue: '' },
        { name: 'expiresAt', label: t(locale, 'cde.expiresAtOptionalISOdate'), defaultValue: '' },
        { name: 'downloadLimit', label: t(locale, 'cde.downloadLimit'), type: 'number', defaultValue: '' },
      ],
    });
    if (!values) return;
    try {
      const res = await api.post('/shares/public', {
        workspaceId,
        resourceType: 'file',
        resourceId: file.id,
        ...(values.password.trim() ? { password: values.password.trim() } : {}),
        ...(values.expiresAt.trim() ? { expiresAt: values.expiresAt.trim() } : {}),
        ...(values.downloadLimit.trim()
          ? { downloadLimit: Number(values.downloadLimit.trim()) }
          : {}),
      });
      const payload = res.data?.data ?? res.data;
      const url = String(payload.publicUrl ?? payload.downloadUrl ?? '');
      await navigator.clipboard?.writeText(url).catch(() => undefined);
      showToast({
        tone: 'success',
        title: t(locale, 'cde.publicLinkCreated'),
        message: url ? t(locale, 'cde.linkCopiedToClipboard') : undefined,
      });
      await loadAccess();
      onChanged();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.publicLinkFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotCreatePublicLink'),
      });
    }
  };

  const revokePublicLink = async (link: PublicLinkItem): Promise<void> => {
    const confirmed = await dialog.confirm({
      title: t(locale, 'cde.revokePublicLink'),
      description: t(locale, 'cde.disableThisPublicLinkImmediately'),
      confirmLabel: t(locale, 'admin.users.revokeSession'),
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/shares/public/${link.id}`);
      showToast({ tone: 'success', title: t(locale, 'cde.publicLinkRevoked') });
      await loadAccess();
      onChanged();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.revokeFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotRevokePublicLink'),
      });
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4">
      <section className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
        <header className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
          <ShareIcon size={17} className="text-sky-700" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">{t(locale, 'cde.manageAccess')}</p>
            <p className="truncate text-xs text-slate-500">{file.name}</p>
          </div>
          <button
            type="button"
            className="dms-icon-button"
            aria-label={t(locale, 'cde.closeSharing')}
            onClick={onClose}
          >
            <XIcon size={15} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-auto p-4">
          <div className="mb-4 rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs leading-5 text-sky-800">
            {t(locale, 'cde.sharingPolicyHint')}
          </div>
          {loading && <p className="text-sm text-slate-500">{t(locale, 'cde.loadingAccess')}</p>}
          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          {!loading && !error && (
            <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
              <section className="dms-panel-muted p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-950">{t(locale, 'cde.directShares')}</h3>
                  <button
                    type="button"
                    className="dms-button-primary h-9"
                    onClick={() => createShare()}
                  >
                    <PlusIcon size={14} />
                    {t(locale, 'cde.addShare')}
                  </button>
                </div>
                <ul className="mt-3 space-y-2">
                  {(access?.shares ?? []).map((share) => (
                    <li key={share.id} className="rounded-lg border border-slate-200 bg-white p-3">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {share.grantedToUser?.email ??
                              share.grantedToUser?.name ??
                              share.grantedTo ??
                              t(locale, 'cde.sharedUser')}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {share.expiresAt
                              ? t(locale, 'cde.expires0', formatDate(share.expiresAt))
                              : t(locale, 'cde.noExpiry')}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <select
                            className="dms-focus rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700"
                            value={cdeValueLabel(locale, share.permission)}
                            onChange={(event) =>
                              updateShare(share, event.currentTarget.value).catch(() => undefined)
                            }
                          >
                            {permissionOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="dms-focus rounded-md px-2 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                            onClick={() => revokeShare(share)}
                          >
                            {t(locale, 'admin.users.revokeSession')}
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                  {(access?.shares ?? []).length === 0 && (
                    <li className="rounded-lg border border-dashed border-slate-200 px-3 py-5 text-sm text-slate-500">
                      {t(locale, 'cde.noDirectSharesForThisFile')}
                    </li>
                  )}
                </ul>
              </section>

              <section className="grid gap-4">
                <div className="dms-panel-muted p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-950">{t(locale, 'cde.publicLinks')}</h3>
                    <button
                      type="button"
                      className="dms-button-secondary h-9"
                      onClick={() => createPublicLink()}
                    >
                      <PlusIcon size={14} />
                      {t(locale, 'cde.create')}
                    </button>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {(access?.publicLinks ?? []).map((link) => (
                      <li key={link.id} className="rounded-lg border border-slate-200 bg-white p-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {link.hasPassword || link.passwordHash
                                ? t(locale, 'cde.passwordProtected')
                                : t(locale, 'cde.openLink')}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {link.expiresAt
                                ? t(locale, 'cde.expires0', formatDate(link.expiresAt))
                                : t(locale, 'cde.noExpiry')}{' '}
                              - {t(locale, 'cde.downloadsCount', (link.downloadCount ?? 0) + '/' + (link.downloadLimit ?? t(locale, 'cde.unlimited')))}
                            </p>
                          </div>
                          <button
                            type="button"
                            className="dms-focus rounded-md px-2 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                            onClick={() => revokePublicLink(link)}
                          >
                            {t(locale, 'admin.users.revokeSession')}
                          </button>
                        </div>
                      </li>
                    ))}
                    {(access?.publicLinks ?? []).length === 0 && (
                      <li className="rounded-lg border border-dashed border-slate-200 px-3 py-5 text-sm text-slate-500">
                        {t(locale, 'cde.noActivePublicLinks')}
                      </li>
                    )}
                  </ul>
                </div>

                <div className="dms-panel-muted p-4">
                  <h3 className="text-sm font-semibold text-slate-950">{t(locale, 'cde.workspaceRoleAccess')}</h3>
                  <ul className="mt-3 max-h-60 space-y-2 overflow-auto">
                    {(access?.members ?? []).slice(0, 80).map((member) => (
                      <li
                        key={member.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-800">
                            {member.user?.name ?? member.user?.email ?? member.userId}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {member.user?.email ?? t(locale, 'cde.noEmail')}
                          </p>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700">
                          {member.customRoleName ?? member.role}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export function FileDetailPanel({
  state,
  loading,
  workspaceFiles,
  canComment,
  canCreateIssue,
  canManageTasks,
  onChanged,
  onClose,
}: {
  state: FileDetailState;
  loading: boolean;
  workspaceFiles: FileItem[];
  canComment: boolean;
  canCreateIssue: boolean;
  canManageTasks: boolean;
  onChanged: () => void;
  onClose: () => void;
}): JSX.Element {
  const { locale } = useI18n();
  const { file, shares, preview } = state;
  const [activeTab, setActiveTab] = useState<'details' | 'metadata'>('details');
  const availability = getFileAvailability(file);
  const ocr =
    preview?.processing &&
    typeof preview.processing.ocr === 'object' &&
    preview.processing.ocr !== null
      ? (preview.processing.ocr as Record<string, unknown>)
      : null;
  const viewerStatus = preview
    ? preview.kind === 'model'
      ? t(locale, 'viewer.modelView')
      : t(locale, 'files.preview')
    : availability.available
      ? t(locale, 'cde.previewMetadataUnavailable')
      : availability.reason;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40">
      <aside className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <header className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
          <FileTypeIcon extension={file.extension} mimeType={file.mimeType} size={20} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-800">{file.name}</p>
            <p className="truncate text-xs text-slate-500">
              {file.mimeType || file.extension || 'file'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(locale, 'cde.closeDetails')}
            className="dms-icon-button"
          >
            <XIcon size={15} />
          </button>
        </header>

        <div className="flex border-b border-slate-100 px-4">
          <button
            type="button"
            data-testid="file-detail-tab-details"
            onClick={() => setActiveTab('details')}
            className={clsx(
              'border-b-2 px-3 py-2 text-sm font-medium',
              activeTab === 'details'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-700',
            )}
          >
            {t(locale, 'files.details')}
          </button>
          <button
            type="button"
            data-testid="file-detail-tab-metadata"
            onClick={() => setActiveTab('metadata')}
            className={clsx(
              'border-b-2 px-3 py-2 text-sm font-medium',
              activeTab === 'metadata'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-700',
            )}
          >
            {t(locale, 'viewer.properties')}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-4 py-4">
          {loading && <p className="mb-3 text-sm text-slate-500">{t(locale, 'cde.loadingFileDetails')}</p>}

          {activeTab === 'metadata' ? (
            <section className="space-y-3" data-testid="file-metadata-panel">
              <h3 className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'viewer.properties')}</h3>
              <DynamicMetadataForm
                fileId={file.id}
                workspaceId={file.workspaceId}
                readOnly={!canComment}
                onSave={() => onChanged()}
              />
            </section>
          ) : (
            <>
              <section className="space-y-3 border-b border-slate-100 pb-4">
                <DetailRow label={t(locale, 'files.size')} value={formatBytes(file.sizeBytes)} />
                <DetailRow label={t(locale, 'files.version')} value={getFileVersionLabel(file)} />
                <DetailRow label={t(locale, 'common.updated')} value={formatDate(file.updatedAt)} />
                <DetailRow label={t(locale, 'admin.users.workspaces')} value={file.workspaceId} />
                <DetailRow label={t(locale, 'files.folder')} value={file.folderId || t(locale, 'cde.root')} />
              </section>

              <section className="space-y-3 border-b border-slate-100 py-4">
                <h3 className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'topbar.security')}</h3>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-slate-600">{t(locale, 'admin.tabAntivirus')}</span>
                  <FileStatusBadge file={file} />
                </div>
                <DetailRow label={t(locale, 'cde.scanEngine')} value={file.antivirusScanEngine || t(locale, 'cde.notReported')} />
                <DetailRow
                  label={t(locale, 'cde.scannedAt')}
                  value={file.antivirusScannedAt ? formatDate(file.antivirusScannedAt) : t(locale, 'transmittal.reviewPending')}
                />
                <DetailRow
                  label={t(locale, 'common.lock')}
                  value={file.lockedBy ? t(locale, 'cde.lockedBy0', file.lockedBy) : t(locale, 'cde.unlocked')}
                />
              </section>

              <section className="space-y-3 border-b border-slate-100 py-4">
                <h3 className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'cde.sharingAndAccess')}</h3>
                {shares.length === 0 ? (
                  <p className="text-sm text-slate-500">{t(locale, 'cde.noDirectSharesFound')}</p>
                ) : (
                  <ul className="space-y-2">
                    {shares.map((share) => {
                      const principal =
                        share.grantedToUser?.email ||
                        share.grantedToUser?.name ||
                        share.grantedToEmail ||
                        t(locale, 'cde.sharedPrincipal');
                      return (
                        <li key={share.id} className="rounded-md border border-slate-200 px-3 py-2">
                          <p className="truncate text-sm font-medium text-slate-700">{principal}</p>
                          <p className="text-xs text-slate-500">{cdeValueLabel(locale, share.permission)}</p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section className="space-y-3 py-4">
                <h3 className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'cde.processing')}</h3>
                <DetailRow label={t(locale, 'cde.viewer')} value={viewerStatus} />
                <DetailRow
                  label={t(locale, 'cde.versionId')}
                  value={preview?.versionId || t(locale, 'cde.currentMetadataUnavailable')}
                />
                <DetailRow
                  label={t(locale, 'cde.ocrStatus')}
                  value={ocr?.status ? cdeValueLabel(locale, String(ocr.status)) : t(locale, 'cde.notIndexed')}
                />
                {ocr?.completedAt ? (
                  <DetailRow label={t(locale, 'cde.ocrCompleted')} value={formatDate(String(ocr.completedAt))} />
                ) : null}
                {ocr?.textLength ? (
                  <DetailRow label={t(locale, 'cde.ocrText')} value={t(locale, 'cde.charactersCount', String(ocr.textLength))} />
                ) : null}
              </section>

              <div className="py-4">
                <FileCommentsPanel
                  file={file}
                  workspaceId={file.workspaceId}
                  workspaceFiles={workspaceFiles}
                  canComment={canComment}
                  canCreateIssue={canCreateIssue}
                  canManageTasks={canManageTasks}
                  compact
                  onChanged={onChanged}
                />
              </div>

              <IssuePanel
                file={file}
                canComment={canComment}
                canCreateIssue={canCreateIssue}
              />
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-sm text-slate-500">{label}</span>
      <span className="min-w-0 break-words text-right text-sm font-medium text-slate-700">
        {value}
      </span>
    </div>
  );
}

function IssuePanel({
  file,
  canComment,
  canCreateIssue,
}: {
  file: FileItem;
  canComment: boolean;
  canCreateIssue: boolean;
}): JSX.Element {
  const { locale } = useI18n();
  const dialog = useDialog();
  const { showToast } = useToast();
  const capabilityContext = useCapabilityContext();
  const canWriteIssues = isCapabilityWritable(capabilityContext.capabilities, 'issues');
  const effectiveCanCreateIssue = canCreateIssue && canWriteIssues;
  const effectiveCanWriteMessages = canComment && canWriteIssues;
  const effectiveCanUpdateIssue = canCreateIssue && effectiveCanWriteMessages;
  const [issues, setIssues] = useState<IssueItem[]>([]);
  const [selectedIssue, setSelectedIssue] = useState<IssueItem | null>(null);
  const [messageDraft, setMessageDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadIssues = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get(`/files/${file.id}/issues`);
      setIssues(unwrapListPayload<IssueItem>(response.data));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'cde.failedToLoadIssues'));
    } finally {
      setLoading(false);
    }
  }, [file.id, locale]);

  useEffect(() => {
    loadIssues().catch(() => undefined);
  }, [loadIssues]);

  const loadIssueDetail = async (issue: IssueItem): Promise<void> => {
    setError(null);
    try {
      const response = await api.get(`/issues/${issue.id}`);
      setSelectedIssue((response.data?.data ?? response.data) as IssueItem);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'cde.failedToLoadIssue'));
    }
  };

  const createIssue = async (): Promise<void> => {
    if (!effectiveCanCreateIssue) return;
    const values = await dialog.prompt({
      title: t(locale, 'cde.createIssue'),
      description: t(locale, 'cde.createATrackedDiscussionForThisFile'),
      submitLabel: t(locale, 'cde.create'),
      fields: [
        { name: 'title', label: t(locale, 'cde.title'), required: true },
        { name: 'description', label: t(locale, 'transmittal.description'), required: true },
        { name: 'assignedTo', label: t(locale, 'cde.assigneeUserId'), defaultValue: '' },
      ],
    });
    if (!values) return;
    try {
      const response = await api.post('/issues', {
        workspaceId: file.workspaceId,
        targetType: 'file',
        targetId: file.id,
        title: values.title.trim(),
        description: values.description.trim(),
        ...(values.assignedTo.trim() ? { assignedTo: values.assignedTo.trim() } : {}),
      });
      const issue = (response.data?.data ?? response.data) as IssueItem;
      setSelectedIssue(issue);
      await loadIssues();
      showToast({ tone: 'success', title: t(locale, 'cde.issueCreated') });
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.issueFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.failedToCreateIssue'),
      });
    }
  };

  const sendMessage = async (): Promise<void> => {
    const message = messageDraft.trim();
    if (!selectedIssue || !message || !effectiveCanWriteMessages) return;
    const mentionedUserIds = Array.from(message.matchAll(/@([0-9a-fA-F-]{36})/g)).map(
      (match) => match[1],
    );
    try {
      await api.post(`/issues/${selectedIssue.id}/messages`, {
        message,
        ...(mentionedUserIds.length > 0 ? { mentionedUserIds } : {}),
      });
      setMessageDraft('');
      await loadIssueDetail(selectedIssue);
      await loadIssues();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.messageFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotSendMessage'),
      });
    }
  };

  const updateStatus = async (issue: IssueItem, status: IssueItem['status']): Promise<void> => {
    if (!effectiveCanUpdateIssue) return;
    try {
      await api.patch(`/issues/${issue.id}`, { status });
      await loadIssueDetail(issue);
      await loadIssues();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.statusUpdateFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotUpdateIssue'),
      });
    }
  };

  const attachCurrentFile = async (): Promise<void> => {
    if (!selectedIssue || !effectiveCanWriteMessages) return;
    try {
      await api.post(`/issues/${selectedIssue.id}/attachments`, {
        fileId: file.id,
        attachmentType: 'workspace_file',
      });
      await loadIssueDetail(selectedIssue);
      await loadIssues();
      showToast({ tone: 'success', title: t(locale, 'cde.attachmentAdded') });
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.attachmentFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotAttachFile'),
      });
    }
  };

  return (
    <section className="space-y-3 border-t border-slate-100 py-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'cde.issues')}</h3>
        {effectiveCanCreateIssue && (
          <button
            type="button"
            className="dms-button-secondary h-8 px-3 text-xs"
            onClick={createIssue}
          >
            <PlusIcon size={13} />
            {t(locale, 'cde.createIssue')}
          </button>
        )}
      </div>
      {loading && <p className="text-sm text-slate-500">{t(locale, 'cde.loadingIssues')}</p>}
      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {!loading && issues.length === 0 && (
        <p className="rounded-md border border-dashed border-slate-200 px-3 py-4 text-sm text-slate-500">
          {t(locale, 'cde.noIssuesForThisFile')}
        </p>
      )}
      <ul className="space-y-2">
        {issues.map((issue) => (
          <li key={issue.id}>
            <button
              type="button"
              className={clsx(
                'dms-focus w-full rounded-md border px-3 py-2 text-left hover:bg-slate-50',
                selectedIssue?.id === issue.id
                  ? 'border-sky-300 bg-sky-50'
                  : 'border-slate-200 bg-white',
              )}
              onClick={() => loadIssueDetail(issue)}
            >
              <span className="block truncate text-sm font-semibold text-slate-900">
                {issue.title}
              </span>
              <span className="mt-1 flex flex-wrap gap-2 text-[11px] font-medium text-slate-500">
                <span>{cdeValueLabel(locale, issue.status)}</span>
                <span>{cdeValueLabel(locale, issue.priority)}</span>
                <span>{t(locale, 'cde.messagesCount', issue.messageCount ?? 0)}</span>
                <span>{t(locale, 'cde.attachmentsCount', issue.attachmentCount ?? 0)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {selectedIssue && (
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{selectedIssue.title}</p>
              <p className="mt-1 text-xs leading-5 text-slate-600">{selectedIssue.description}</p>
            </div>
            <select
              className="dms-focus rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700"
              value={selectedIssue.status}
              disabled={!effectiveCanUpdateIssue}
              onChange={(event) =>
                updateStatus(selectedIssue, event.currentTarget.value as IssueItem['status'])
              }
            >
              <option value="open">{t(locale, 'viewer.open')}</option>
              <option value="in_progress">{t(locale, 'transmittal.reviewInProgress')}</option>
              <option value="resolved">{t(locale, 'transmittal.resolved')}</option>
              <option value="closed">{t(locale, 'transmittal.statusClosed')}</option>
              <option value="reopened">{t(locale, 'cde.reopened')}</option>
            </select>
          </div>
          <div className="mt-3 max-h-48 space-y-2 overflow-auto border-y border-slate-100 py-3">
            {(selectedIssue.messages ?? []).length === 0 && (
              <p className="text-sm text-slate-500">{t(locale, 'cde.noDiscussionMessagesYet')}</p>
            )}
            {(selectedIssue.messages ?? []).map((message) => (
              <div key={message.id} className="rounded-md bg-slate-50 px-3 py-2">
                <p className="text-xs font-semibold text-slate-500">{message.senderId}</p>
                <p className="mt-1 text-sm leading-5 text-slate-700">{message.message}</p>
              </div>
            ))}
          </div>
          <textarea
            value={messageDraft}
            onChange={(event) => setMessageDraft(event.currentTarget.value)}
            className="dms-focus mt-3 min-h-20 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
            placeholder={
              effectiveCanWriteMessages
                ? t(locale, 'cde.writeAMessageUseUseridToMention')
                : t(locale, 'cde.issueDiscussionIsReadonlyForYourCurrentAccess')
            }
            disabled={!effectiveCanWriteMessages}
          />
          <div className="mt-2 flex flex-wrap justify-between gap-2">
            <button
              type="button"
              className="dms-button-secondary h-8 px-3 text-xs"
              onClick={attachCurrentFile}
              disabled={!effectiveCanWriteMessages}
            >
              <FileTextIcon size={13} />
              {t(locale, 'cde.attachFile')}
            </button>
            <button
              type="button"
              className="dms-button-primary h-8 px-3 text-xs"
              onClick={sendMessage}
              disabled={!effectiveCanWriteMessages || !messageDraft.trim()}
            >
              {t(locale, 'transmittal.send')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
