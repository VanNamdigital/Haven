import { cdeValueLabel } from '../../lib/cdeLabels';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { clsx } from 'clsx';
import { api } from '../../lib/api';
import { t, formatDateTime } from '../../lib/i18n';
import type { SupportedLocale } from '../../lib/i18n';
import { unwrapListPayload } from '../../lib/pagination';
import { useDialog, useToast } from '../AppFeedback';
import {
  AlertTriangleIcon,
  CheckIcon,
  InboxIcon,
  RefreshIcon,
  SearchIcon,
  XIcon,
} from '../icons';
import type { TransmittalReview, TransmittalApproval } from '../../lib/types';

const PRIORITY_OPTIONS = [
  { value: 'all', labelKey: 'cde.allPriorities' as const },
  { value: 'normal', labelKey: 'transmittal.priorityNormal' as const },
  { value: 'high', labelKey: 'transmittal.priorityHigh' as const },
  { value: 'urgent', labelKey: 'transmittal.priorityUrgent' as const },
];

const STATUS_OPTIONS_REVIEW = [
  { value: 'all', labelKey: 'common.all' as const },
  { value: 'pending', labelKey: 'transmittal.reviewPending' as const },
  { value: 'in_progress', labelKey: 'transmittal.reviewInProgress' as const },
  { value: 'completed', labelKey: 'transmittal.reviewCompleted' as const },
];

const STATUS_OPTIONS_APPROVAL = [
  { value: 'all', labelKey: 'common.all' as const },
  { value: 'pending', labelKey: 'transmittal.reviewPending' as const },
  { value: 'approved', labelKey: 'transmittal.statusApproved' as const },
  { value: 'rejected', labelKey: 'transmittal.statusRejected' as const },
];

const REVIEW_RESULT_OPTIONS = [
  { value: 'approved', labelKey: 'transmittal.reviewApproved' } as const,
  { value: 'approved_with_comments', labelKey: 'transmittal.reviewApprovedWithComments' } as const,
  { value: 'revise_resubmit', labelKey: 'transmittal.reviewReviseResubmit' } as const,
  { value: 'rejected', labelKey: 'transmittal.reviewRejected' } as const,
  { value: 'no_comment', labelKey: 'transmittal.reviewNoComment' } as const,
];

function humanize(value: string | null | undefined, locale: SupportedLocale): string {
  return value ? cdeValueLabel(locale, value) : '';
}

function statusTone(status: string): string {
  if (['approved', 'completed'].includes(status))
    return 'bg-emerald-50 text-emerald-700 ring-emerald-100';
  if (['rejected'].includes(status))
    return 'bg-red-50 text-red-700 ring-red-100';
  if (['in_progress'].includes(status))
    return 'bg-blue-50 text-blue-700 ring-blue-100';
  return 'bg-slate-50 text-slate-700 ring-slate-200';
}

function priorityTone(priority: string): string {
  if (priority === 'urgent') return 'bg-red-50 text-red-700 ring-red-100';
  if (priority === 'high') return 'bg-orange-50 text-orange-700 ring-orange-100';
  if (priority === 'low') return 'bg-slate-50 text-slate-600 ring-slate-200';
  return 'bg-blue-50 text-blue-700 ring-blue-100';
}

function reviewResultTone(result: string): string {
  if (result === 'approved') return 'bg-emerald-50 text-emerald-700 ring-emerald-100';
  if (['rejected', 'revise_resubmit'].includes(result)) return 'bg-red-50 text-red-700 ring-red-100';
  if (result === 'approved_with_comments') return 'bg-amber-50 text-amber-700 ring-amber-100';
  return 'bg-slate-50 text-slate-700 ring-slate-200';
}

function isDueSoon(dueDate: string | null): boolean {
  if (!dueDate) return false;
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return false;
  const now = Date.now();
  return due.getTime() > now && due.getTime() - now < 2 * 24 * 60 * 60 * 1000;
}

function isOverdue(dueDate: string | null, status: string): boolean {
  if (!dueDate || ['approved', 'rejected', 'completed', 'skipped'].includes(status)) return false;
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() < Date.now();
}

export function ReviewInbox({
  workspaceId,
  locale,
  timeZone,
  mode,
}: {
  workspaceId: string;
  locale: SupportedLocale;
  timeZone: string;
  mode: 'reviews' | 'approvals';
}): JSX.Element {
  const { showToast } = useToast();
  const dialog = useDialog();
  const [items, setItems] = useState<Array<TransmittalReview | TransmittalApproval>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<TransmittalReview | TransmittalApproval | null>(null);
  const [reviewResult, setReviewResult] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = { workspaceId, limit: '200' };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (priorityFilter !== 'all' && mode === 'reviews') params.priority = priorityFilter;

      const endpoint = mode === 'reviews' ? '/transmittals/reviews/my-tasks' : '/transmittals/approvals/my-tasks';
      const res = await api.get(endpoint, { params });
      const list = unwrapListPayload<TransmittalReview | TransmittalApproval>(res.data);
      setItems(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'transmittal.loadError'));
    } finally {
      setLoading(false);
    }
  }, [workspaceId, statusFilter, priorityFilter, mode, locale]);

  useEffect(() => {
    load().catch((err) => {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.loadError'),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    });
  }, [load, locale, showToast]);

  const filteredItems = useMemo(() => {
    if (!search.trim()) return items;
    const q = search.toLowerCase();
    return items.filter((item) => {
      if (mode === 'reviews') {
        const r = item as TransmittalReview;
        return (
          (r.reviewerName ?? '').toLowerCase().includes(q) ||
          (r.documentName ?? '').toLowerCase().includes(q) ||
          (r.status ?? '').toLowerCase().includes(q)
        );
      }
      const a = item as TransmittalApproval;
      return (
        (a.approverName ?? '').toLowerCase().includes(q) ||
        (a.stepName ?? '').toLowerCase().includes(q) ||
        (a.status ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, search, mode]);

  const handleSubmitReview = async () => {
    if (!selected || mode !== 'reviews') return;
    if (!reviewResult) return;

    const requiresComment = ['rejected', 'revise_resubmit'].includes(reviewResult);
    if (requiresComment && !reviewComment.trim()) {
      showToast({ tone: 'error', title: t(locale, 'transmittal.commentRequired') });
      return;
    }

    setSubmitting(true);
    const review = selected as TransmittalReview;
    try {
      await api.post(`/transmittals/reviews/${review.id}/submit`, {
        result: reviewResult,
        comment: reviewComment.trim() || undefined,
      });
      showToast({ tone: 'success', title: t(locale, 'transmittal.reviewCompleted') });
      setSelected(null);
      setReviewResult('');
      setReviewComment('');
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.reviewSubmitFailed'),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartReview = async (review: TransmittalReview) => {
    try {
      await api.post(`/transmittals/reviews/${review.id}/start`);
      showToast({ tone: 'success', title: t(locale, 'transmittal.reviewInProgress') });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.reviewStartFailed'),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    }
  };

  const handleDelegate = async () => {
    if (!selected) return;
    const values = await dialog.prompt({
      title: t(locale, 'transmittal.delegate'),
      description: t(locale, 'transmittal.selectDelegateUser'),
      submitLabel: t(locale, 'transmittal.delegate'),
      fields: [
        { name: 'userId', label: t(locale, 'common.email'), required: true },
        { name: 'comment', label: t(locale, 'transmittal.description'), type: 'textarea' },
      ],
    });
    if (!values?.userId) return;
    const endpoint = mode === 'reviews'
      ? `/transmittals/reviews/${selected.id}/delegate`
      : `/transmittals/approvals/${selected.id}/delegate`;
    try {
      await api.post(endpoint, {
        delegateUserId: values.userId,
        comment: values.comment?.trim() || undefined,
      });
      showToast({ tone: 'success', title: t(locale, 'transmittal.delegateSuccess') });
      setSelected(null);
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.delegateFailed'),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    }
  };

  const handleApprove = async (approval: TransmittalApproval) => {
    setSubmitting(true);
    try {
      await api.post(`/transmittals/approvals/${approval.id}/approve`);
      showToast({ tone: 'success', title: t(locale, 'transmittal.reviewApproved') });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.approveFailed'),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async (approval: TransmittalApproval) => {
    const values = await dialog.prompt({
      title: t(locale, 'transmittal.reject'),
      description: approval.stepName ?? t(locale, 'cde.approval'),
      submitLabel: t(locale, 'transmittal.reject'),
      fields: [{ name: 'comment', label: t(locale, 'transmittal.rejectionReason'), type: 'textarea', required: true }],
    });
    if (!values?.comment) return;
    setSubmitting(true);
    try {
      await api.post(`/transmittals/approvals/${approval.id}/reject`, { comment: values.comment });
      showToast({ tone: 'success', title: t(locale, 'transmittal.reviewRejected') });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.rejectFailed'),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const statusOptions = mode === 'reviews' ? STATUS_OPTIONS_REVIEW : STATUS_OPTIONS_APPROVAL;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 bg-white px-4 py-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <label className="relative block min-w-0 flex-1">
            <SearchIcon size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
              className="dms-focus h-10 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400"
              placeholder={mode === 'reviews' ? t(locale, 'cde.searchReviews') : t(locale, 'cde.searchApprovals')}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.currentTarget.value)}
              className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"
            >
              {statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{t(locale, opt.labelKey)}</option>
              ))}
            </select>
            {mode === 'reviews' && (
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.currentTarget.value)}
                className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"
              >
                {PRIORITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{t(locale, opt.labelKey)}</option>
                ))}
              </select>
            )}
            <button type="button" className="dms-button-secondary h-10" onClick={load}>
              <RefreshIcon size={14} />
              {t(locale, 'common.refresh')}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="m-4 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangleIcon size={18} className="mt-0.5 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {loading && !error && (
        <div className="space-y-3 p-4" role="status">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="dms-skeleton h-20 w-full rounded-lg" />
          ))}
        </div>
      )}

      {!loading && !error && (
        <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[1fr_400px]">
          <div className="overflow-auto p-4">
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const isReview = mode === 'reviews';
                const r = item as TransmittalReview;
                const a = item as TransmittalApproval;
                const itemStatus = isReview ? r.status : a.status;
                const itemPriority = isReview ? ('normal' as string) : 'normal';
                const dueDate = isReview ? r.dueDate : null;
                const overdue = isReview ? isOverdue(dueDate, itemStatus) : false;
                const due = isReview ? isDueSoon(dueDate) : false;
                const name = isReview ? (r.reviewerName ?? r.reviewerId) : (a.approverName ?? a.approverId);
                const title = isReview ? (r.documentName ?? t(locale, 'cde.documentReview')) : (a.stepName ?? t(locale, 'cde.step0', a.stepOrder));

                return (
                  <div
                    key={item.id}
                    className={clsx(
                      'cursor-pointer rounded-lg border bg-white p-4 shadow-sm transition-colors',
                      selected?.id === item.id
                        ? 'border-sky-300 ring-1 ring-sky-200'
                        : 'border-slate-200 hover:border-slate-300',
                    )}
                    onClick={() => {
                      setSelected(item);
                      if (isReview && mode === 'reviews' && r.status === 'pending') handleStartReview(r);
                    }}
                    tabIndex={0}
                    role="button"
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { setSelected(item); } }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-950">{title}</p>
                        <p className="mt-1 text-xs text-slate-500">{name}</p>
                      </div>
                      <span className={clsx('shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ring-1', statusTone(itemStatus))}>
                        {humanize(itemStatus, locale)}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2 text-xs">
                      {isReview && (
                        <>
                          {itemPriority !== 'normal' && (
                            <span className={clsx('rounded-full px-2 py-0.5 font-semibold ring-1', priorityTone(itemPriority))}>
                              {humanize(itemPriority, locale)}
                            </span>
                          )}
                          {dueDate && (
                            <span className={clsx(
                              'rounded-full px-2 py-0.5 font-medium ring-1',
                              overdue && 'bg-red-50 text-red-700 ring-red-100',
                              !overdue && due && 'bg-amber-50 text-amber-700 ring-amber-100',
                              !overdue && !due && 'bg-slate-50 text-slate-600 ring-slate-200',
                            )}>
                              {formatDateTime(dueDate, locale, timeZone)}
                            </span>
                          )}
                          {r.result && (
                            <span className={clsx('rounded-full px-2 py-0.5 font-semibold ring-1', reviewResultTone(r.result))}>
                              {humanize(r.result, locale)}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {filteredItems.length === 0 && (
                <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-slate-50 text-slate-400">
                    <InboxIcon size={20} />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-slate-900">
                    {mode === 'reviews' ? t(locale, 'transmittal.noReviews') : t(locale, 'transmittal.noApprovals')}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    {mode === 'reviews' ? t(locale, 'transmittal.noReviewTasks') : t(locale, 'transmittal.noApprovalTasks')}
                  </p>
                </div>
              )}
            </div>
          </div>

          {selected && (
            <aside className="overflow-auto border-l border-slate-100 bg-slate-50 p-4">
              {mode === 'reviews' && (
                <ReviewDetailSidebar
                  review={selected as TransmittalReview}
                  locale={locale}
                  timeZone={timeZone}
                  result={reviewResult}
                  comment={reviewComment}
                  onResultChange={setReviewResult}
                  onCommentChange={setReviewComment}
                  onSubmit={handleSubmitReview}
                  onDelegate={handleDelegate}
                  submitting={submitting}
                />
              )}
              {mode === 'approvals' && (
                <ApprovalDetailSidebar
                  approval={selected as TransmittalApproval}
                  locale={locale}
                  onApprove={() => handleApprove(selected as TransmittalApproval)}
                  onReject={() => handleReject(selected as TransmittalApproval)}
                  onDelegate={handleDelegate}
                  submitting={submitting}
                />
              )}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

function ReviewDetailSidebar({
  review,
  locale,
  timeZone,
  result,
  comment,
  onResultChange,
  onCommentChange,
  onSubmit,
  onDelegate,
  submitting,
}: {
  review: TransmittalReview;
  locale: SupportedLocale;
  timeZone: string;
  result: string;
  comment: string;
  onResultChange: (v: string) => void;
  onCommentChange: (v: string) => void;
  onSubmit: () => void;
  onDelegate: () => void;
  submitting: boolean;
}): JSX.Element {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h4 className="font-semibold text-slate-950">{review.documentName ?? t(locale, 'cde.documentReview')}</h4>
      <p className="mt-1 text-sm text-slate-500">{review.reviewerName ?? review.reviewerId}</p>
      <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded bg-slate-50 px-3 py-2">
          <dt className="text-xs font-medium text-slate-500">{t(locale, 'transmittal.status')}</dt>
          <dd className="mt-0.5 font-semibold text-slate-900">{humanize(review.status, locale)}</dd>
        </div>
        <div className="rounded bg-slate-50 px-3 py-2">
          <dt className="text-xs font-medium text-slate-500">{t(locale, 'cde.due')}</dt>
          <dd className="mt-0.5 font-semibold text-slate-900">{review.dueDate ? formatDateTime(review.dueDate, locale, timeZone) : '-'}</dd>
        </div>
      </dl>
      {review.comment && (
        <div className="mt-4 rounded bg-slate-50 p-3 text-sm text-slate-700">{review.comment}</div>
      )}
      {review.status !== 'completed' && (
        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.reviewResult')}</span>
            <select
              value={result}
              onChange={(e) => onResultChange(e.currentTarget.value)}
              className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">{t(locale, 'cde.selectResult')}</option>
              {REVIEW_RESULT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{t(locale, opt.labelKey)}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'cde.comment')}</span>
            <textarea
              value={comment}
              onChange={(e) => onCommentChange(e.currentTarget.value)}
              rows={4}
              className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
              placeholder={t(locale, 'cde.enterReviewComments')}
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              className="dms-button-primary flex-1"
              disabled={submitting || !result}
              onClick={onSubmit}
            >
              <CheckIcon size={14} />
              {t(locale, 'transmittal.submitReview')}
            </button>
            <button type="button" className="dms-button-secondary" disabled={submitting} onClick={onDelegate}>
              {t(locale, 'transmittal.delegate')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ApprovalDetailSidebar({
  approval,
  locale,
  onApprove,
  onReject,
  onDelegate,
  submitting,
}: {
  approval: TransmittalApproval;
  locale: SupportedLocale;
  onApprove: () => void;
  onReject: () => void;
  onDelegate: () => void;
  submitting: boolean;
}): JSX.Element {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h4 className="font-semibold text-slate-950">{approval.stepName ?? t(locale, 'cde.step0', approval.stepOrder)}</h4>
      <p className="mt-1 text-sm text-slate-500">{approval.approverName ?? approval.approverId}</p>
      <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded bg-slate-50 px-3 py-2">
          <dt className="text-xs font-medium text-slate-500">{t(locale, 'transmittal.status')}</dt>
          <dd className="mt-0.5 font-semibold text-slate-900">{humanize(approval.status, locale)}</dd>
        </div>
        <div className="rounded bg-slate-50 px-3 py-2">
          <dt className="text-xs font-medium text-slate-500">{t(locale, 'cde.step')}</dt>
          <dd className="mt-0.5 font-semibold text-slate-900">{approval.stepOrder}</dd>
        </div>
      </dl>
      {approval.comment && (
        <div className="mt-4 rounded bg-slate-50 p-3 text-sm text-slate-700">{approval.comment}</div>
      )}
      {['pending', 'in_progress'].includes(approval.status) && (
        <div className="mt-4 space-y-2">
          <button type="button" className="dms-button-primary w-full" disabled={submitting} onClick={onApprove}>
            <CheckIcon size={14} />
            {t(locale, 'transmittal.approve')}
          </button>
          <button type="button" className="dms-button-secondary w-full" disabled={submitting} onClick={onReject}>
            <XIcon size={14} />
            {t(locale, 'transmittal.reject')}
          </button>
          <button type="button" className="dms-link-button w-full text-xs" disabled={submitting} onClick={onDelegate}>
            {t(locale, 'transmittal.delegate')}
          </button>
        </div>
      )}
    </div>
  );
}
