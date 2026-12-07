import { cdeValueLabel } from '../lib/cdeLabels';
import { t, useI18n, type TranslationKey } from '../lib/i18n';
import { clsx } from 'clsx';
import { CheckIcon, ClockIcon } from './icons';

type Step = {
  id?: string;
  stepOrder: number;
  name: string;
  description?: string;
  approvalMode?: string;
  assigneeType?: string;
  assigneeValue?: string;
  deadlineHours?: number | null;
  allowReject?: boolean;
  allowRequestChanges?: boolean;
  allowDelegate?: boolean;
};

type WorkflowStepDiagramProps = {
  steps: Step[];
  currentStepOrder?: number | null;
  compact?: boolean;
};

const APPROVAL_MODE_LABELS: Record<string, TranslationKey> = {
  single: 'cde.single',
  all_required: 'cde.allRequired',
  any_one: 'cde.anyOne',
  majority: 'cde.majority',
};

export function WorkflowStepDiagram({ steps, currentStepOrder, compact = false }: WorkflowStepDiagramProps): JSX.Element {
  const { locale } = useI18n();
  if (steps.length === 0) {
    return (
      <p className="text-sm text-slate-500">{t(locale, 'cde.noStepsDefined')}</p>
    );
  }

  return (
    <div className={clsx('relative', compact ? 'space-y-1' : 'space-y-2')}>
      {steps.map((step, idx) => {
        const isCurrent = currentStepOrder != null && step.stepOrder === currentStepOrder;
        const isComplete = currentStepOrder != null && step.stepOrder < currentStepOrder;
        const isLast = idx === steps.length - 1;

        return (
          <div key={step.id ?? step.stepOrder} className="relative flex items-start gap-3">
            <div className="flex flex-col items-center">
              <div
                className={clsx(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors',
                  isComplete
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                    : isCurrent
                      ? 'border-blue-500 bg-blue-50 text-blue-700 ring-2 ring-blue-100'
                      : 'border-slate-300 bg-white text-slate-500',
                )}
              >
                {isComplete ? <CheckIcon size={14} /> : step.stepOrder}
              </div>
              {!isLast && (
                <div
                  className={clsx(
                    'mt-0.5 w-0.5 flex-1',
                    isComplete ? 'bg-emerald-300' : 'bg-slate-200',
                  )}
                  style={{ minHeight: compact ? 16 : 24 }}
                />
              )}
            </div>
            <div
              className={clsx(
                'min-w-0 flex-1 rounded-lg border p-3 transition-colors',
                isCurrent
                  ? 'border-blue-200 bg-blue-50'
                  : isComplete
                    ? 'border-emerald-100 bg-emerald-50/50'
                    : 'border-slate-200 bg-white',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p
                    className={clsx(
                      'truncate font-semibold',
                      compact ? 'text-xs' : 'text-sm',
                      isCurrent ? 'text-blue-900' : isComplete ? 'text-emerald-900' : 'text-slate-900',
                    )}
                  >
                    {step.name}
                  </p>
                  {step.description && !compact && (
                    <p className="mt-0.5 text-xs leading-5 text-slate-500">{step.description}</p>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {step.deadlineHours != null && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      <ClockIcon size={11} />
                      {t(locale, 'cde.hoursCount', step.deadlineHours)}
                    </span>
                  )}
                  {step.approvalMode && APPROVAL_MODE_LABELS[step.approvalMode] && (
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                      {t(locale, APPROVAL_MODE_LABELS[step.approvalMode])}
                    </span>
                  )}
                </div>
              </div>
              {!compact && (
                <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500">
                  <span>{t(locale, 'transmittal.type')} {cdeValueLabel(locale, step.assigneeType ?? 'any')}</span>
                  {step.assigneeValue && (
                    <span>{t(locale, 'cde.assignee')} {['role', 'workspace_role'].includes(step.assigneeType ?? '') ? cdeValueLabel(locale, step.assigneeValue) : step.assigneeValue}</span>
                  )}
                  {step.allowReject && <span className="text-amber-600">{t(locale, 'cde.canReject')}</span>}
                  {step.allowDelegate && <span className="text-sky-600">{t(locale, 'cde.canDelegate')}</span>}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
