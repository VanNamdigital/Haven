import { cdeValueLabel } from '../../lib/cdeLabels';
import { useCallback, useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { api } from '../../lib/api';
import { t, formatDateTime } from '../../lib/i18n';
import type { SupportedLocale, TranslationKey } from '../../lib/i18n';
import { unwrapPayload } from '../../AppShared';
import { useDialog, useToast } from '../AppFeedback';
import {
  AlertTriangleIcon,
  ChevronLeftIcon,
  FileIcon,
  InboxIcon,
  ShieldIcon,
} from '../icons';
import { CommentThread } from '../transmittal/CommentThread';
import type {
  Transmittal,
  TransmittalApproval,
  TransmittalComment,
  TransmittalDocument,
  TransmittalRecipient,
  TransmittalReview,
} from '../../lib/types';

type DetailTab = 'overview' | 'documents' | 'recipients' | 'reviews' | 'approvals' | 'comments' | 'history';

const STATUS_LABELS: Record<string, TranslationKey> = {
  draft: 'transmittal.statusDraft',
  pending_submission: 'transmittal.statusPendingSubmission',
  submitted: 'transmittal.statusSubmitted',
  sent: 'transmittal.statusSent',
  delivered: 'transmittal.statusDelivered',
  acknowledged: 'transmittal.statusAcknowledged',
  under_review: 'transmittal.statusUnderReview',
  partially_responded: 'transmittal.statusPartiallyResponded',
  responded: 'transmittal.statusResponded',
  revision_required: 'transmittal.statusRevisionRequired',
  resubmitted: 'transmittal.statusResubmitted',
  approved: 'transmittal.statusApproved',
  rejected: 'transmittal.statusRejected',
  closed: 'transmittal.statusClosed',
  cancelled: 'transmittal.statusCancelled',
  recalled: 'transmittal.statusRecalled',
  superseded: 'transmittal.statusSuperseded',
  overdue: 'transmittal.statusOverdue',
};

const TYPE_LABELS: Record<string, TranslationKey> = {
  document_transmittal: 'transmittal.typeDocumentTransmittal',
  shop_drawing: 'transmittal.typeShopDrawing',
  material_submittal: 'transmittal.typeMaterialSubmittal',
  rfi: 'transmittal.typeRfi',
};

const PURPOSE_LABELS: Record<string, TranslationKey> = {
  for_review: 'transmittal.purposeForReview',
  for_approval: 'transmittal.purposeForApproval',
  for_information: 'transmittal.purposeForInformation',
  for_construction: 'transmittal.purposeForConstruction',
  for_record: 'transmittal.purposeForRecord',
};

const REVIEW_RESULT_LABELS: Record<string, TranslationKey> = {
  approved: 'transmittal.reviewApproved',
  approved_with_comments: 'transmittal.reviewApprovedWithComments',
  revise_resubmit: 'transmittal.reviewReviseResubmit',
  rejected: 'transmittal.reviewRejected',
  no_comment: 'transmittal.reviewNoComment',
};

const ROLE_LABELS: Record<string, TranslationKey> = {
  to_user: 'transmittal.recipientTypeToUser',
  to_organization: 'transmittal.recipientTypeToOrg',
  cc_user: 'transmittal.recipientTypeCcUser',
  cc_organization: 'transmittal.recipientTypeCcOrg',
  reviewer: 'transmittal.recipientTypeReviewer',
  approver: 'transmittal.recipientTypeApprover',
  observer: 'transmittal.recipientTypeObserver',
};

const ACTION_LABELS: Record<string, TranslationKey> = {
  send: 'transmittal.send', recall: 'transmittal.recall', cancel: 'transmittal.cancel',
  acknowledge: 'transmittal.acknowledge', close: 'transmittal.close',
};

function actionLabel(action: string, locale: SupportedLocale): string {
  return ACTION_LABELS[action] ? t(locale, ACTION_LABELS[action]) : cdeValueLabel(locale, action);
}

function humanize(value: string | null | undefined, locale: SupportedLocale): string {
  return value ? cdeValueLabel(locale, value) : '';
}

function statusTone(status: string): string {
  if (['approved', 'closed'].includes(status))
    return 'bg-emerald-50 text-emerald-700 ring-emerald-100';
  if (['rejected', 'cancelled', 'recalled'].includes(status))
    return 'bg-red-50 text-red-700 ring-red-100';
  if (['under_review', 'partially_responded', 'revision_required'].includes(status))
    return 'bg-amber-50 text-amber-700 ring-amber-100';
  if (status === 'sent' || status === 'delivered') return 'bg-blue-50 text-blue-700 ring-blue-100';
  if (status === 'overdue') return 'bg-red-50 text-red-700 ring-red-100';
  if (['responded', 'acknowledged'].includes(status)) return 'bg-emerald-50 text-emerald-700 ring-emerald-100';
  return 'bg-slate-50 text-slate-700 ring-slate-200';
}

function reviewResultTone(result: string): string {
  if (result === 'approved') return 'bg-emerald-50 text-emerald-700 ring-emerald-100';
  if (['rejected', 'revise_resubmit'].includes(result)) return 'bg-red-50 text-red-700 ring-red-100';
  if (result === 'approved_with_comments') return 'bg-amber-50 text-amber-700 ring-amber-100';
  return 'bg-slate-50 text-slate-700 ring-slate-200';
}

export function TransmittalDetail({
  workspaceId,
  transmittalId,
  locale,
  timeZone,
  onBack,
}: {
  workspaceId: string;
  transmittalId: string;
  locale: SupportedLocale;
  timeZone: string;
  onBack: () => void;
}): JSX.Element {
  const { showToast } = useToast();
  const dialog = useDialog();
  const [data, setData] = useState<Transmittal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [actionLoading, setActionLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/transmittals/${transmittalId}`);
      setData(unwrapPayload<Transmittal>(res.data));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'transmittal.loadError'));
    } finally {
      setLoading(false);
    }
  }, [transmittalId, locale]);

  useEffect(() => {
    load().catch((err) => {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.loadError'),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    });
  }, [load, locale, showToast]);

  const CONFIRM_TITLES: Record<string, string> = {
    send: t(locale, 'transmittal.confirmSend'),
    recall: t(locale, 'transmittal.confirmRecall'),
    cancel: t(locale, 'transmittal.confirmCancel'),
    acknowledge: t(locale, 'transmittal.confirmAcknowledge'),
    close: t(locale, 'transmittal.confirmClose'),
  };

  const CONFIRM_DESCS: Record<string, string> = {
    send: t(locale, 'transmittal.confirmSendDesc'),
    acknowledge: t(locale, 'transmittal.confirmAcknowledgeDesc'),
    close: t(locale, 'transmittal.confirmCloseDesc'),
  };

  const runAction = async (action: string): Promise<void> => {
    if (['recall', 'cancel'].includes(action)) {
      const reasonKey = action === 'recall' ? 'transmittal.confirmRecallReason' : 'transmittal.confirmCancelReason';
      const values = await dialog.prompt({
        title: CONFIRM_TITLES[action],
        description: t(locale, reasonKey),
        submitLabel: actionLabel(action, locale),
        fields: [{ name: 'reason', label: t(locale, 'transmittal.rejectionReason'), required: true, type: 'textarea' }],
      });
      if (!values?.reason) return;
      setActionLoading(true);
      try {
        await api.post(`/transmittals/${transmittalId}/${action}`, { reason: values.reason.trim() });
        showToast({ tone: 'success', title: t(locale, 'cde.actionSucceeded', actionLabel(action, locale)) });
        await load();
      } catch (err) {
        showToast({
          tone: 'error',
          title: t(locale, 'cde.actionFailed', actionLabel(action, locale)),
          message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
        });
      } finally {
        setActionLoading(false);
      }
      return;
    }

    const confirmed = await dialog.confirm({
      title: CONFIRM_TITLES[action],
      description: CONFIRM_DESCS[action] ?? '',
      confirmLabel: actionLabel(action, locale),
      destructive: false,
    });
    if (!confirmed) return;

    setActionLoading(true);
    try {
      await api.post(`/transmittals/${transmittalId}/${action}`);
      showToast({ tone: 'success', title: t(locale, 'cde.actionSucceeded', actionLabel(action, locale)) });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.actionFailed', actionLabel(action, locale)),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    } finally {
      setActionLoading(false);
    }
  };

  const openFile = async (fileId: string, versionId?: string | null): Promise<void> => {
    try {
      const params: Record<string, string> = { workspaceId };
      if (versionId) params.versionId = versionId;
      const res = await api.get(`/files/${fileId}/preview/open-tab-url`, { params });
      const payload = unwrapPayload<{ openUrl?: string; previewUrl?: string }>(res.data);
      const url = payload.openUrl ?? payload.previewUrl;
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.previewFailed'),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    }
  };

  if (loading) {
    return (
      <div className="space-y-3 p-4" role="status">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="dms-skeleton h-16 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="m-4 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        <AlertTriangleIcon size={18} className="mt-0.5 shrink-0" />
        <div>
          <p className="font-semibold">{t(locale, 'transmittal.loadError')}</p>
          <p className="mt-0.5 text-red-600">{error}</p>
          <button type="button" className="dms-button-secondary mt-3" onClick={load}>
            {t(locale, 'common.refresh')}
          </button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center m-4">
        <p className="text-sm font-semibold text-slate-900">{t(locale, 'transmittal.noTransmittals')}</p>
      </div>
    );
  }

  const statusLabel = STATUS_LABELS[data.status];
  const tabKeys: DetailTab[] = ['overview', 'documents', 'recipients', 'reviews', 'approvals', 'comments', 'history'];

  const showAction = (action: string): boolean => {
    const s = data.status;
    if (action === 'edit') return s === 'draft';
    if (action === 'send') return s === 'draft';
    if (action === 'recall') return s === 'sent';
    if (action === 'cancel') return ['draft', 'sent', 'under_review', 'pending_submission', 'submitted'].includes(s);
    if (action === 'acknowledge') return s === 'sent';
    if (action === 'close') return ['approved', 'responded'].includes(s);
    return false;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <button type="button" className="dms-icon-button" onClick={onBack}>
            <ChevronLeftIcon size={18} />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold text-sky-700">{data.transmittalNumber}</span>
              <span className={clsx('rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', statusTone(data.status))}>
                {statusLabel ? t(locale, statusLabel) : humanize(data.status, locale)}
              </span>
            </div>
            <h3 className="mt-0.5 text-base font-semibold text-slate-950">{data.title}</h3>
          </div>
        </div>
        <div className="flex gap-2">
          {showAction('send') && (
            <button type="button" className="dms-button-primary h-9" disabled={actionLoading}
              onClick={() => runAction('send')}>
              {t(locale, 'transmittal.send')}
            </button>
          )}
          {showAction('recall') && (
            <button type="button" className="dms-button-secondary h-9" disabled={actionLoading}
              onClick={() => runAction('recall')}>
              {t(locale, 'transmittal.recall')}
            </button>
          )}
          {showAction('cancel') && (
            <button type="button" className="dms-focus rounded-md px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50" disabled={actionLoading}
              onClick={() => runAction('cancel')}>
              {t(locale, 'transmittal.cancel')}
            </button>
          )}
          {showAction('acknowledge') && (
            <button type="button" className="dms-button-secondary h-9" disabled={actionLoading}
              onClick={() => runAction('acknowledge')}>
              {t(locale, 'transmittal.acknowledge')}
            </button>
          )}
          {showAction('close') && (
            <button type="button" className="dms-button-secondary h-9" disabled={actionLoading}
              onClick={() => runAction('close')}>
              {t(locale, 'transmittal.close')}
            </button>
          )}
        </div>
      </div>

      <div className="dms-panel-muted flex flex-wrap gap-2 p-2">
        {tabKeys.map((tabId) => (
          <button
            key={tabId}
            type="button"
            className={clsx(
              'dms-focus rounded-md px-3 py-2 text-sm font-semibold transition-colors',
              activeTab === tabId
                ? 'bg-white text-sky-800 shadow-sm ring-1 ring-slate-200'
                : 'text-slate-600 hover:bg-white/70',
            )}
            onClick={() => setActiveTab(tabId)}
          >
            {t(locale, `transmittal.${tabId}` as TranslationKey)}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {activeTab === 'overview' && <OverviewTab data={data} locale={locale} timeZone={timeZone} />}
        {activeTab === 'documents' && <DocumentsTab documents={data.documents ?? []} locale={locale} onOpenFile={openFile} />}
        {activeTab === 'recipients' && <RecipientsTab recipients={data.recipients ?? []} locale={locale} timeZone={timeZone} />}
        {activeTab === 'reviews' && <ReviewsTab reviews={data.reviews ?? []} locale={locale} timeZone={timeZone} />}
        {activeTab === 'approvals' && <ApprovalsTab approvals={data.approvals ?? []} locale={locale} timeZone={timeZone} />}
        {activeTab === 'comments' && <CommentsTab transmittalId={transmittalId} comments={data.comments ?? []} locale={locale} timeZone={timeZone} onChanged={load} />}
        {activeTab === 'history' && <HistoryTab data={data} locale={locale} timeZone={timeZone} />}
      </div>
    </div>
  );
}

function MetricRow({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2.5">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 truncate text-sm font-semibold text-slate-950">{value}</dd>
    </div>
  );
}

function OverviewTab({
  data,
  locale,
  timeZone,
}: {
  data: Transmittal;
  locale: SupportedLocale;
  timeZone: string;
}): JSX.Element {
  const typeLabel = TYPE_LABELS[data.type];
  const purposeLabel = PURPOSE_LABELS[data.purpose];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <h4 className="text-sm font-semibold text-slate-950">{t(locale, 'transmittal.description')}</h4>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {data.description || t(locale, 'transmittal.noDescription')}
        </p>
      </div>
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <h4 className="text-sm font-semibold text-slate-950">{t(locale, 'files.details')}</h4>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricRow label={t(locale, 'transmittal.type')} value={typeLabel ? t(locale, typeLabel) : humanize(data.type, locale)} />
          <MetricRow label={t(locale, 'transmittal.purpose')} value={purposeLabel ? t(locale, purposeLabel) : humanize(data.purpose, locale)} />
          <MetricRow label={t(locale, 'transmittal.priority')} value={humanize(data.priority, locale)} />
          <MetricRow label={t(locale, 'transmittal.confidentiality')} value={humanize(data.confidentiality, locale)} />
          <MetricRow label={t(locale, 'transmittal.senderOrg')} value={data.senderOrgName || '-'} />
          <MetricRow label={t(locale, 'transmittal.recipientOrg')} value={data.recipientOrgName || '-'} />
          <MetricRow label={t(locale, 'transmittal.discipline')} value={data.discipline || '-'} />
          <MetricRow label={t(locale, 'transmittal.contractPackage')} value={data.contractPackage || '-'} />
          <MetricRow label={t(locale, 'transmittal.referenceNumber')} value={data.referenceNumber || '-'} />
          <MetricRow label={t(locale, 'transmittal.responseDueDate')} value={data.responseDueDate ? formatDateTime(data.responseDueDate, locale, timeZone) : '-'} />
          <MetricRow label={t(locale, 'transmittal.createdBy')} value={data.createdByName ?? data.createdBy} />
          <MetricRow label={t(locale, 'transmittal.createdAt')} value={formatDateTime(data.createdAt, locale, timeZone)} />
        </dl>
        {data.tags.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {data.tags.map((tag) => (
              <span key={tag} className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 ring-1 ring-sky-100">
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function DocumentsTab({
  documents,
  locale,
  onOpenFile,
}: {
  documents: TransmittalDocument[];
  locale: SupportedLocale;
  onOpenFile: (fileId: string, versionId?: string | null) => void;
}): JSX.Element {
  const RESPONSE_LABELS: Record<string, TranslationKey> = {
    review_and_approve: 'transmittal.responseReviewAndApprove',
    review_only: 'transmittal.responseReviewOnly',
    approve_only: 'transmittal.responseApproveOnly',
    for_information: 'transmittal.responseForInformation',
    no_response: 'transmittal.responseNoResponse',
  };

  if (documents.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-slate-50 text-slate-400">
          <FileIcon size={20} />
        </div>
        <p className="mt-3 text-sm font-semibold text-slate-900">{t(locale, 'transmittal.noDocuments')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {documents.map((doc) => {
        const approvalStatus = doc.approvalStatus;
        const responseLabel = RESPONSE_LABELS[doc.requiredResponse];
        return (
          <div key={doc.id} className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate font-semibold text-slate-900">
                    {doc.pinnedFileName || doc.fileName}
                  </p>
                  {doc.fileVersionId && (
                    <span
                      className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
                      data-testid="transmittal-pinned-version"
                      title={t(locale, 'cde.pinnedVersionAtIssueUnaffectedByNewerUploads')}
                    >
                      {t(locale, 'cde.pinned')}
                    </span>
                  )}
                  {doc.documentCode && (
                    <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">{doc.documentCode}</span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {doc.fileMimeType} - {t(locale, 'transmittal.revision')} {doc.revision || '1'}
                  {doc.fileVersionId ? ` · v pin ${doc.fileVersionId.slice(0, 8)}` : ''}
                  {doc.purposeOfIssue ? ` - ${doc.purposeOfIssue}` : ''}
                </p>
                <div className="mt-1 flex flex-wrap gap-2 text-xs">
                  {responseLabel && (
                    <span className="rounded-full bg-slate-50 px-2 py-0.5 font-medium text-slate-600 ring-1 ring-slate-200">
                      {t(locale, responseLabel)}
                    </span>
                  )}
                  {approvalStatus && (
                    <span className={clsx('rounded-full px-2 py-0.5 font-semibold ring-1', reviewResultTone(approvalStatus))}>
                      {REVIEW_RESULT_LABELS[approvalStatus] ? t(locale, REVIEW_RESULT_LABELS[approvalStatus]) : humanize(approvalStatus, locale)}
                    </span>
                  )}
                  {doc.reviewerName && (
                    <span className="rounded-full bg-slate-50 px-2 py-0.5 font-medium text-slate-600 ring-1 ring-slate-200">
                      {doc.reviewerName}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="dms-button-secondary h-9 text-xs"
                onClick={() => onOpenFile(doc.fileId, doc.fileVersionId)}
              >
                <FileIcon size={14} />
                {t(locale, 'transmittal.openFile')}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RecipientsTab({
  recipients,
  locale,
  timeZone,
}: {
  recipients: TransmittalRecipient[];
  locale: SupportedLocale;
  timeZone: string;
}): JSX.Element {
  if (recipients.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-slate-50 text-slate-400">
          <InboxIcon size={20} />
        </div>
        <p className="mt-3 text-sm font-semibold text-slate-900">{t(locale, 'transmittal.noRecipients')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {recipients.map((rec) => {
        const name = rec.userName || rec.recipientOrgName || rec.userEmail || rec.recipientEmail || t(locale, 'cde.unknown');
        const roleLabel = ROLE_LABELS[rec.recipientType];
        return (
          <div key={rec.id} className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-sm font-semibold text-sky-800 ring-1 ring-slate-200">
                  {name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <p className="font-semibold text-slate-900">{name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{rec.recipientType.includes('organization') ? rec.recipientEmail : rec.userEmail}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {rec.isPrimary && (
                  <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-sky-100">
                    {t(locale, 'transmittal.isPrimary')}
                  </span>
                )}
                {roleLabel && (
                  <span className="rounded-full bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
                    {t(locale, roleLabel)}
                  </span>
                )}
                {rec.acknowledgedAt && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-100">
                    {formatDateTime(rec.acknowledgedAt, locale, timeZone)}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ReviewsTab({
  reviews,
  locale,
  timeZone,
}: {
  reviews: TransmittalReview[];
  locale: SupportedLocale;
  timeZone: string;
}): JSX.Element {
  if (reviews.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-slate-50 text-slate-400">
          <ShieldIcon size={20} />
        </div>
        <p className="mt-3 text-sm font-semibold text-slate-900">{t(locale, 'transmittal.noReviews')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {reviews.map((review) => (
        <div key={review.id} className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-slate-900">{review.reviewerName ?? review.reviewerId}</p>
                {review.documentName && (
                  <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">{review.documentName}</span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {humanize(review.status, locale)}
                {review.dueDate ? ` - Due: ${formatDateTime(review.dueDate, locale, timeZone)}` : ''}
              </p>
            </div>
            {review.result && (
              <span className={clsx('shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ring-1', reviewResultTone(review.result))}>
                {REVIEW_RESULT_LABELS[review.result] ? t(locale, REVIEW_RESULT_LABELS[review.result]) : humanize(review.result, locale)}
              </span>
            )}
          </div>
          {review.comment && (
            <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{review.comment}</p>
          )}
          <div className="mt-2 flex gap-2 text-xs text-slate-400">
            {review.startedAt && <span>{t(locale, 'cde.started')} {formatDateTime(review.startedAt, locale, timeZone)}</span>}
            {review.completedAt && <span>{t(locale, 'cde.completed')} {formatDateTime(review.completedAt, locale, timeZone)}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

function ApprovalsTab({
  approvals,
  locale,
  timeZone,
}: {
  approvals: TransmittalApproval[];
  locale: SupportedLocale;
  timeZone: string;
}): JSX.Element {
  if (approvals.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-slate-50 text-slate-400">
          <ShieldIcon size={20} />
        </div>
        <p className="mt-3 text-sm font-semibold text-slate-900">{t(locale, 'transmittal.noApprovals')}</p>
      </div>
    );
  }

  const sorted = [...approvals].sort((a, b) => a.stepOrder - b.stepOrder);

  return (
    <div className="space-y-0">
      {sorted.map((approval, index) => (
        <div key={approval.id} className="flex items-start gap-4">
          <div className="flex flex-col items-center">
            <div className={clsx(
              'flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold',
              approval.status === 'approved' ? 'bg-emerald-100 text-emerald-700' :
              approval.status === 'rejected' ? 'bg-red-100 text-red-700' :
              'bg-slate-100 text-slate-500',
            )}>
              {approval.stepOrder}
            </div>
            {index < sorted.length - 1 && (
              <div className={clsx(
                'mt-1 h-8 w-0.5',
                approval.status === 'approved' ? 'bg-emerald-200' : 'bg-slate-200',
              )} />
            )}
          </div>
          <div className="flex-1 rounded-lg border border-slate-200 bg-white p-4 mb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-semibold text-slate-900">{approval.stepName || t(locale, 'cde.step0', approval.stepOrder)}</p>
                <p className="mt-0.5 text-sm text-slate-600">{approval.approverName ?? approval.approverId}</p>
              </div>
              <span className={clsx(
                'shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ring-1',
                statusTone(approval.status),
              )}>
                {humanize(approval.status, locale)}
              </span>
            </div>
            {approval.comment && (
              <p className="mt-2 rounded bg-slate-50 p-2 text-sm text-slate-700">{approval.comment}</p>
            )}
            {approval.decidedAt && (
              <p className="mt-1 text-xs text-slate-400">{formatDateTime(approval.decidedAt, locale, timeZone)}</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function CommentsTab({
  transmittalId,
  comments,
  locale,
  timeZone,
  onChanged,
}: {
  transmittalId: string;
  comments: TransmittalComment[];
  locale: SupportedLocale;
  timeZone: string;
  onChanged: () => void;
}): JSX.Element {
  return (
    <CommentThread
      transmittalId={transmittalId}
      comments={comments}
      locale={locale}
      timeZone={timeZone}
      onChanged={onChanged}
    />
  );
}

function HistoryTab({
  data,
  locale,
  timeZone,
}: {
  data: Transmittal;
  locale: SupportedLocale;
  timeZone: string;
}): JSX.Element {
  const events: Array<{ label: string; date: string | null }> = [
    { label: t(locale, 'transmittal.createdAt'), date: data.createdAt },
    { label: t(locale, 'transmittal.sentAt'), date: data.sentDate },
    { label: t(locale, 'transmittal.acknowledgedAt'), date: data.acknowledgedAt },
    { label: t(locale, 'transmittal.closedAt'), date: data.closedDate },
  ].filter((e) => e.date);

  if (events.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm font-semibold text-slate-900">{t(locale, 'transmittal.noHistory')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-0">
      {events.map((event, index) => (
        <div key={index} className="flex items-start gap-4">
          <div className="flex flex-col items-center">
            <div className="flex h-3 w-3 rounded-full bg-sky-200" />
            {index < events.length - 1 && <div className="mt-1 h-8 w-0.5 bg-slate-200" />}
          </div>
          <div className="pb-6">
            <p className="text-sm font-semibold text-slate-900">{event.label}</p>
            <p className="mt-0.5 text-xs text-slate-500">{event.date ? formatDateTime(event.date, locale, timeZone) : '-'}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
