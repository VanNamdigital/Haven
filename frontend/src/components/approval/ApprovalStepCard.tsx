import { t, useI18n } from '../../lib/i18n';
import { approvalStepLabel, approvalWorkflowLabel, cdeValueLabel } from '../../lib/cdeLabels';
import { useState } from 'react';
import { api } from '../../lib/api';
import { useDialog } from '../AppFeedback';

export type ApprovalStepItem = {
  id: string;
  workflowInstanceId: string;
  stepKey: string;
  status: string;
  approverUserId: string | null;
  decisionComment: string | null;
  eSignEnvelopeId: string | null;
  dueAt?: string | null;
  overdue?: boolean;
  allowDelegation?: boolean;
  workflow: {
    id: string;
    workflowKey: string;
    resourceType: string;
    resourceId: string;
    status: string;
    resourceSnapshot?: { fileName?: string; metadata?: Record<string, unknown> } | null;
  } | null;
};

const statusTone: Record<string, string> = {
  IN_PROGRESS: 'bg-sky-100 text-sky-800',
  PENDING: 'bg-slate-100 text-slate-700',
  WAITING: 'bg-amber-100 text-amber-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-800',
};

export function ApprovalStepCard({
  step,
  currentUserId,
  onDecided,
  canWrite = true,
}: {
  step: ApprovalStepItem;
  currentUserId?: string;
  onDecided?: () => void;
  canWrite?: boolean;
}): JSX.Element {
  const { locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const dialog = useDialog();
  const canDecide =
    canWrite &&
    step.status === 'IN_PROGRESS' &&
    (!step.approverUserId || !currentUserId || step.approverUserId === currentUserId);

  const decide = async (decision: 'APPROVED' | 'REJECTED'): Promise<void> => {
    if (!canDecide || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/approvals/${step.workflowInstanceId}/steps/${step.id}/decide`, {
        decision,
        comment,
      });
      onDecided?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'cde.decisionFailed'));
    } finally {
      setBusy(false);
    }
  };

  const delegate = async () => {
    if (!step.workflow || !canDecide || busy) return;
    setBusy(true);
    setError(null);
    try {
      const instanceResponse = await api.get(`/approvals/${step.workflowInstanceId}/delegates`);
      const fields = await dialog.prompt({
        title: t(locale, 'cde.delegateApproval'),
        fields: [
          {
            name: 'userId',
            label: t(locale, 'transmittal.recipients'),
            type: 'select',
            options: (instanceResponse.data?.data ?? instanceResponse.data).items,
            required: true,
          },
          { name: 'reason', label: t(locale, 'files.reason'), type: 'textarea', required: true },
        ],
      });
      if (fields) {
        await api.post(`/approvals/${step.workflowInstanceId}/steps/${step.id}/delegate`, fields);
        onDecided?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'cde.couldNotDelegateApproval'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className="rounded-lg border border-slate-200 bg-white p-3"
      data-testid="approval-step-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-800">{approvalStepLabel(locale, step.workflow?.workflowKey, step.stepKey)}</p>
          <p className="text-xs text-slate-500">
            {approvalWorkflowLabel(locale, step.workflow?.workflowKey)} · {cdeValueLabel(locale, step.workflow?.resourceType)}{' '}
            {step.workflow?.resourceId?.slice(0, 8) ?? ''}
          </p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            statusTone[step.status] ?? 'bg-slate-100 text-slate-700'
          }`}
        >
          {cdeValueLabel(locale, step.status)}
        </span>
      </div>

      {step.eSignEnvelopeId ? (
        <p className="mt-2 text-xs text-slate-500">
          {t(locale, 'cde.eSignEnvelope')} <span className="font-mono">{step.eSignEnvelopeId.slice(0, 8)}</span>
        </p>
      ) : null}
      {step.workflow?.resourceSnapshot?.fileName && (
        <p className="mt-2 text-sm">
          {step.workflow.resourceSnapshot.fileName} · {t(locale, 'transmittal.revision')}{' '}
          {String(step.workflow.resourceSnapshot.metadata?.revision ?? '')}
        </p>
      )}
      {step.dueAt && (
        <p className={`mt-1 text-xs ${step.overdue ? 'text-red-700' : 'text-slate-500'}`}>
          {step.overdue ? t(locale, 'transmittal.statusOverdue') : t(locale, 'cde.approvalDueDate')}: {new Date(step.dueAt).toLocaleString(locale)}
        </p>
      )}
      {canDecide && (
        <label className="mt-2 block text-xs text-slate-600">
          {t(locale, 'cde.decisionCommentReasonForRejection')}
          <textarea
            className="dms-input mt-1 w-full"
            maxLength={2000}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
        </label>
      )}

      {error && (
        <p className="mt-2 rounded border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-700">
          {error}
        </p>
      )}

      {canDecide ? (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            className="dms-button-primary"
            disabled={busy}
            onClick={() => decide('APPROVED')}
            data-testid="approval-approve"
          >
            {t(locale, 'transmittal.approve')}
          </button>
          <button
            type="button"
            className="dms-button-secondary"
            disabled={busy || comment.trim().length < 3}
            onClick={() => decide('REJECTED')}
            data-testid="approval-reject"
          >
            {t(locale, 'transmittal.reject')}
          </button>
          {step.allowDelegation && (
            <button
              type="button"
              className="dms-button-secondary"
              disabled={busy}
              onClick={delegate}
            >
              {t(locale, 'transmittal.delegate')}
            </button>
          )}
        </div>
      ) : null}
    </article>
  );
}
