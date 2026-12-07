import { useState } from 'react';
import { clsx } from 'clsx';
import { api } from '../../lib/api';
import { t, formatDateTime } from '../../lib/i18n';
import type { SupportedLocale } from '../../lib/i18n';
import { useDialog, useToast } from '../AppFeedback';
import {
  CheckIcon,
  MessageIcon,
} from '../icons';
import type { TransmittalComment } from '../../lib/types';

const COMMENT_TYPE_OPTIONS = [
  { value: 'general', labelKey: 'transmittal.commentGeneral' } as const,
  { value: 'technical', labelKey: 'transmittal.commentTechnical' } as const,
  { value: 'design_issue', labelKey: 'transmittal.commentDesignIssue' } as const,
  { value: 'compliance_issue', labelKey: 'transmittal.commentComplianceIssue' } as const,
  { value: 'rfi', labelKey: 'transmittal.commentRfi' } as const,
  { value: 'rfc', labelKey: 'transmittal.commentRfc' } as const,
  { value: 'approval_note', labelKey: 'transmittal.commentApprovalNote' } as const,
  { value: 'major', labelKey: 'transmittal.commentMajor' } as const,
  { value: 'minor', labelKey: 'transmittal.commentMinor' } as const,
  { value: 'critical', labelKey: 'transmittal.commentCritical' } as const,
];

const SEVERITY_OPTIONS = [
  { value: '', labelKey: 'transmittal.responseNone' } as const,
  { value: 'minor', labelKey: 'transmittal.severityMinor' } as const,
  { value: 'major', labelKey: 'transmittal.severityMajor' } as const,
  { value: 'critical', labelKey: 'transmittal.severityCritical' } as const,
];

function severityTone(severity: string): string {
  if (severity === 'critical') return 'bg-red-50 text-red-700 ring-red-100';
  if (severity === 'major') return 'bg-orange-50 text-orange-700 ring-orange-100';
  if (severity === 'minor') return 'bg-amber-50 text-amber-700 ring-amber-100';
  return '';
}

export function CommentThread({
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
  const { showToast } = useToast();
  const dialog = useDialog();
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState('');
  const [replyType, setReplyType] = useState('general');
  const [replySeverity, setReplySeverity] = useState('');
  const [replyMentions, setReplyMentions] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const rootComments = comments.filter((c) => !c.parentId);
  const childMap = new Map<string, TransmittalComment[]>();
  for (const c of comments) {
    if (c.parentId) {
      const arr = childMap.get(c.parentId) ?? [];
      arr.push(c);
      childMap.set(c.parentId, arr);
    }
  }

  const handleReply = async (parentId: string | null): Promise<void> => {
    if (!replyContent.trim()) return;
    setSubmitting(true);
    try {
      const mentions = replyMentions
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      await api.post(`/transmittals/${transmittalId}/comments`, {
        parentId: parentId || undefined,
        content: replyContent.trim(),
        commentType: replyType || 'general',
        severity: replySeverity || undefined,
        mentions,
      });
      showToast({ tone: 'success', title: t(locale, 'transmittal.commentAdded') });
      setReplyingTo(null);
      setReplyContent('');
      setReplyType('general');
      setReplySeverity('');
      setReplyMentions('');
      onChanged();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.commentFailed'),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolve = async (commentId: string): Promise<void> => {
    const confirmed = await dialog.confirm({
      title: t(locale, 'transmittal.resolve'),
      description: t(locale, 'cde.markThisCommentAsResolved'),
      confirmLabel: t(locale, 'transmittal.resolve'),
    });
    if (!confirmed) return;
    try {
      await api.post(`/transmittals/comments/${commentId}/resolve`);
      showToast({ tone: 'success', title: t(locale, 'transmittal.commentResolved') });
      onChanged();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.resolveFailed'),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    }
  };

  const handleReopen = async (commentId: string): Promise<void> => {
    const confirmed = await dialog.confirm({
      title: t(locale, 'transmittal.reopen'),
      description: t(locale, 'cde.reopenThisComment'),
      confirmLabel: t(locale, 'transmittal.reopen'),
    });
    if (!confirmed) return;
    try {
      await api.post(`/transmittals/comments/${commentId}/reopen`);
      showToast({ tone: 'success', title: t(locale, 'transmittal.commentReopened') });
      onChanged();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.reopenFailed'),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    }
  };

  const handleDelete = async (commentId: string): Promise<void> => {
    const confirmed = await dialog.confirm({
      title: t(locale, 'transmittal.deleteComment'),
      description: t(locale, 'transmittal.confirmDeleteComment'),
      confirmLabel: t(locale, 'transmittal.delete'),
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/transmittals/comments/${commentId}`);
      showToast({ tone: 'success', title: t(locale, 'transmittal.commentDeleted') });
      onChanged();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.deleteFailed'),
        message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
      });
    }
  };

  const renderReplyForm = (parentId: string | null) => (
    <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50/30 p-3">
      <textarea
        value={replyContent}
        onChange={(e) => setReplyContent(e.currentTarget.value)}
        rows={3}
        className="dms-focus w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
        placeholder={t(locale, 'cde.writeAComment')}
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <select
          value={replyType}
          onChange={(e) => setReplyType(e.currentTarget.value)}
          className="dms-focus h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
        >
          {COMMENT_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{t(locale, opt.labelKey)}</option>
          ))}
        </select>
        <select
          value={replySeverity}
          onChange={(e) => setReplySeverity(e.currentTarget.value)}
          className="dms-focus h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
        >
          {SEVERITY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {t(locale, opt.labelKey)}
            </option>
          ))}
        </select>
        <input
          value={replyMentions}
          onChange={(e) => setReplyMentions(e.currentTarget.value)}
          className="dms-focus h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
          placeholder={t(locale, 'cde.mentionsCommaSeparated')}
        />
      </div>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          className="dms-button-primary h-8 text-xs"
          disabled={submitting || !replyContent.trim()}
          onClick={() => handleReply(parentId)}
        >
          <CheckIcon size={12} />
          {t(locale, 'transmittal.submit')}
        </button>
        <button
          type="button"
          className="dms-button-secondary h-8 text-xs"
          onClick={() => { setReplyingTo(null); setReplyContent(''); }}
        >
          {t(locale, 'common.cancel')}
        </button>
      </div>
    </div>
  );

  const renderComment = (comment: TransmittalComment): JSX.Element => {
    const replies = childMap.get(comment.id) ?? [];
    const typeLabel = COMMENT_TYPE_OPTIONS.find((o) => o.value === comment.commentType);
    const sevLabel = SEVERITY_OPTIONS.find((o) => o.value === comment.severity);

    return (
      <div key={comment.id} className={clsx(comment.parentId && 'ml-8')}>
        <div className={clsx(
          'rounded-lg border bg-white p-4',
          comment.status === 'resolved' ? 'border-emerald-200 bg-emerald-50/30' : 'border-slate-200',
        )}>
          <div className="flex items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-50 text-xs font-semibold text-sky-700 ring-1 ring-sky-100">
              {(comment.authorName ?? comment.authorId).slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-slate-900">{comment.authorName ?? comment.authorId}</p>
                {typeLabel && (
                  <span className="rounded-full bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                    {t(locale, typeLabel.labelKey)}
                  </span>
                )}
                {comment.severity && sevLabel && 'labelKey' in sevLabel && sevLabel.labelKey && (
                  <span className={clsx('rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', severityTone(comment.severity))}>
                    {t(locale, sevLabel.labelKey)}
                  </span>
                )}
                {comment.status === 'resolved' && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-100">
                    {t(locale, 'transmittal.resolved')}
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm leading-6 text-slate-700">{comment.content}</p>
              {comment.mentions.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {comment.mentions.map((m) => (
                    <span key={m} className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                      @{m}
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                <span className="text-slate-400">{formatDateTime(comment.createdAt, locale, timeZone)}</span>
                <button
                  type="button"
                  className="dms-link-button"
                  onClick={() => setReplyingTo(replyingTo === comment.id ? null : comment.id)}
                >
                  {t(locale, 'transmittal.reply')}
                </button>
                {comment.status === 'open' || comment.status === 'reopened' ? (
                  <button type="button" className="dms-link-button" onClick={() => handleResolve(comment.id)}>
                    <CheckIcon size={12} />
                    {t(locale, 'transmittal.resolve')}
                  </button>
                ) : (
                  <button type="button" className="dms-link-button" onClick={() => handleReopen(comment.id)}>
                    {t(locale, 'transmittal.reopen')}
                  </button>
                )}
                <button type="button" className="dms-link-button text-red-500 hover:text-red-700" onClick={() => handleDelete(comment.id)}>
                  {t(locale, 'transmittal.delete')}
                </button>
              </div>
            </div>
          </div>
        </div>

        {replyingTo === comment.id && renderReplyForm(comment.id)}

        {replies.map((r) => renderComment(r))}
      </div>
    );
  };

  return (
    <div>
      <div className="mb-4">
        {replyingTo === null && renderReplyForm(null)}
      </div>

      {rootComments.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-slate-50 text-slate-400">
            <MessageIcon size={20} />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900">{t(locale, 'transmittal.noComments')}</p>
          <p className="mt-1 text-sm text-slate-500">{t(locale, 'cde.startTheDiscussionByAddingACommentAbove')}</p>
        </div>
      )}

      <div className="space-y-3">
        {rootComments.map((c) => renderComment(c))}
      </div>
    </div>
  );
}
