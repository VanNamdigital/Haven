import { t, useI18n } from '../../lib/i18n';
import { cdeValueLabel, presetStepLabel, presetWorkflowLabel } from '../../lib/cdeLabels';
import type { ApprovalWorkflowDef, PresetLocalization } from '../../features/presets/presetTypes';

export function PresetWorkflowSummary({
  workflows,
  localization,
}: {
  workflows: ApprovalWorkflowDef[];
  localization?: PresetLocalization;
}): JSX.Element | null {
  const { locale } = useI18n();
  if (!workflows.length) return null;
  return (
    <section className="m-4 space-y-3" aria-label={t(locale, 'cde.presetWorkflows')}>
      <div>
        <h2 className="text-sm font-semibold text-slate-900">{t(locale, 'cde.presetWorkflows')}</h2>
        <p className="mt-1 text-sm text-slate-500">
          {t(locale, 'cde.presetWorkflowHint')}
        </p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {workflows.map((workflow) => (
          <article key={workflow.key} className="rounded-lg border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-semibold text-slate-950">{presetWorkflowLabel(locale, workflow, localization)}</h3>
            {workflow.slaHours && (
              <p className="mt-1 text-xs text-slate-500">{t(locale, 'cde.deadline0Hours', workflow.slaHours)}</p>
            )}
            <ol className="mt-3 space-y-2">
              {[...workflow.steps]
                .sort((a, b) => a.order - b.order)
                .map((step) => (
                  <li key={step.key} className="rounded-md bg-slate-50 p-3 text-sm">
                    <p className="font-medium text-slate-800">
                      {step.order}. {presetStepLabel(locale, step, localization, workflow.key)}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      {cdeValueLabel(locale, step.mode)} · {t(locale, 'cde.requiredApprovals0', step.requiredApprovals ?? 1)}
                      {step.slaHours ? ` · ${t(locale, 'cde.hoursCount', step.slaHours)}` : ''}
                      {step.allowDelegation ? ` · ${t(locale, 'cde.allowDelegate')}` : ''}
                    </p>
                    {Boolean(step.approverRoles?.length) && (
                      <p className="mt-1 text-xs text-slate-500">
                        {t(locale, 'cde.approverRoles')} {step.approverRoles!.map(role => cdeValueLabel(locale, role)).join(', ')}
                      </p>
                    )}
                  </li>
                ))}
            </ol>
            {workflow.preventSelfApproval && (
              <p className="mt-3 text-xs text-amber-800">
                {t(locale, 'cde.theSubmitterOrAuthorCannotApproveTheirOwnInformation')}
              </p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
