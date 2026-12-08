import { useI18n } from '../../../lib/i18n';
import { presetText } from '../presetLocalization';
import type { PresetLocalization } from '../presetTypes';
import type { ApprovalWorkflowDef, ApprovalStepDef } from '../presetTypes';

export function ApprovalWorkflowsEditor({
  value,
  onChange,
  localization,
}: {
  localization?: PresetLocalization;
  value: ApprovalWorkflowDef[];
  onChange: (next: ApprovalWorkflowDef[]) => void;
}): JSX.Element {
  const { locale, t } = useI18n();
  return (
    <section
      className="rounded-lg border border-slate-200 bg-white p-4"
      data-testid="approval-workflows-editor"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-800">{t(locale, 'presetUi.approvals')}</h3>
        <button
          type="button"
          className="dms-link-button"
          data-testid="add-workflow"
          onClick={() =>
            onChange([
              ...value,
              {
                key: `workflow_${value.length + 1}`,
                name: t(locale, 'presetUi.workflowName', value.length + 1),
                steps: [
                  {
                    key: 'step_1',
                    name: t(locale, 'cde.reviewDocument'),
                    order: 1,
                    mode: 'SERIAL',
                    requiredApprovals: 1,
                  },
                ],
                eSignHook: { provider: 'mock' },
              },
            ])
          }
        >
          + {t(locale, 'presetUi.addWorkflow')}
        </button>
      </div>
      <div className="mt-3 space-y-3">
        {value.map((wf, index) => (
          <div key={index} className="rounded-md border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="dms-input w-36"
                value={wf.key}
                onChange={(e) => {
                  const next = [...value];
                  next[index] = { ...wf, key: e.target.value };
                  onChange(next);
                }}
              />
              <input
                className="dms-input min-w-64 flex-1"
                data-testid={`workflow-name-${wf.key}`}
                value={presetText(
                  locale,
                  localization,
                  `approvalWorkflows.${wf.key}.name`,
                  wf.name,
                )}
                onChange={(e) => {
                  const next = [...value];
                  next[index] = { ...wf, name: e.target.value };
                  onChange(next);
                }}
              />
              <select
                className="dms-input"
                value={wf.eSignHook?.provider ?? 'mock'}
                onChange={(e) => {
                  const next = [...value];
                  next[index] = {
                    ...wf,
                    eSignHook: { provider: e.target.value, config: {} },
                  };
                  onChange(next);
                }}
              >
                <option value="mock">{t(locale, 'presetUi.mockProvider')}</option>
                <option value="docusign">DocuSign</option>
                <option value="adobe_sign">Adobe Sign</option>
                <option value="viettel_ca">Viettel CA</option>
              </select>
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-xs">
              <label>
                <input
                  type="checkbox"
                  checked={wf.preventSelfApproval ?? false}
                  onChange={(event) => {
                    const next = [...value];
                    next[index] = { ...wf, preventSelfApproval: event.target.checked };
                    onChange(next);
                  }}
                />{' '}
                {t(locale, 'presetUi.preventSelfApproval')}
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={wf.requireResourceSnapshot ?? false}
                  onChange={(event) => {
                    const next = [...value];
                    next[index] = { ...wf, requireResourceSnapshot: event.target.checked };
                    onChange(next);
                  }}
                />{' '}
                {t(locale, 'presetUi.snapshotApproval')}
              </label>
            </div>
            <ul className="mt-2 space-y-1">
              {wf.steps.map((step: ApprovalStepDef, stepIndex: number) => (
                <li
                  key={stepIndex}
                  className="flex flex-wrap items-center gap-2 text-sm text-slate-700"
                >
                  <span className="text-xs text-slate-400">#{step.order}</span>
                  <input
                    className="dms-input min-w-64 flex-1"
                    data-testid={`step-name-${step.key}`}
                    value={presetText(
                      locale,
                      localization,
                      `approvalWorkflows.${wf.key}.steps.${step.key}.name`,
                      step.name,
                    )}
                    onChange={(e) => {
                      const next = [...value];
                      const steps = [...wf.steps];
                      steps[stepIndex] = { ...step, name: e.target.value };
                      next[index] = { ...wf, steps };
                      onChange(next);
                    }}
                  />
                  <label className="text-xs">
                    {t(locale, 'presetUi.approvalStage')}{' '}
                    <input
                      aria-label={t(locale, 'presetUi.approvalStage')}
                      type="number"
                      min={1}
                      className="dms-input w-16"
                      value={step.order}
                      onChange={(event) => {
                        const steps = [...wf.steps];
                        steps[stepIndex] = { ...step, order: Number(event.target.value) };
                        const next = [...value];
                        next[index] = { ...wf, steps };
                        onChange(next);
                      }}
                    />
                  </label>
                  <select
                    aria-label={t(locale, 'presetUi.approvalMode')}
                    className="dms-input"
                    value={step.mode}
                    onChange={(event) => {
                      const steps = [...wf.steps];
                      steps[stepIndex] = {
                        ...step,
                        mode: event.target.value as 'SERIAL' | 'PARALLEL',
                      };
                      const next = [...value];
                      next[index] = { ...wf, steps };
                      onChange(next);
                    }}
                  >
                    <option value="SERIAL">{t(locale, 'cde.sequential')}</option>
                    <option value="PARALLEL">{t(locale, 'cde.parallel')}</option>
                  </select>
                  <label className="text-xs">
                    {t(locale, 'presetUi.quorum')}{' '}
                    <input
                      aria-label={t(locale, 'presetUi.quorum')}
                      type="number"
                      min={1}
                      className="dms-input w-16"
                      value={step.requiredApprovals ?? 1}
                      onChange={(event) => {
                        const steps = [...wf.steps];
                        steps[stepIndex] = {
                          ...step,
                          requiredApprovals: Number(event.target.value),
                        };
                        const next = [...value];
                        next[index] = { ...wf, steps };
                        onChange(next);
                      }}
                    />
                  </label>
                  <label className="text-xs">
                    {t(locale, 'presetUi.deadlineHours')}{' '}
                    <input
                      aria-label={t(locale, 'presetUi.deadlineHours')}
                      type="number"
                      min={1}
                      className="dms-input w-16"
                      value={step.slaHours ?? ''}
                      onChange={(event) => {
                        const steps = [...wf.steps];
                        steps[stepIndex] = {
                          ...step,
                          slaHours: event.target.value ? Number(event.target.value) : undefined,
                        };
                        const next = [...value];
                        next[index] = { ...wf, steps };
                        onChange(next);
                      }}
                    />
                  </label>
                  <input
                    aria-label={t(locale, 'cde.approverRoles')}
                    className="dms-input w-32"
                    placeholder="manager,owner"
                    value={step.approverRoles?.join(',') ?? ''}
                    onChange={(event) => {
                      const steps = [...wf.steps];
                      steps[stepIndex] = {
                        ...step,
                        approverRoles: event.target.value
                          .split(',')
                          .map((role) => role.trim())
                          .filter(Boolean),
                      };
                      const next = [...value];
                      next[index] = { ...wf, steps };
                      onChange(next);
                    }}
                  />
                  <label className="text-xs">
                    <input
                      type="checkbox"
                      checked={step.allowDelegation ?? false}
                      onChange={(event) => {
                        const steps = [...wf.steps];
                        steps[stepIndex] = { ...step, allowDelegation: event.target.checked };
                        const next = [...value];
                        next[index] = { ...wf, steps };
                        onChange(next);
                      }}
                    />{' '}
                    {t(locale, 'cde.allowDelegate')}
                  </label>
                  <label className="text-xs">
                    {t('cdeFlow.informationRole')}
                    <select
                      className="dms-input"
                      value={step.approverInformationRoles?.join(',') ?? ''}
                      onChange={(event) => {
                        const steps = [...wf.steps];
                        steps[stepIndex] = {
                          ...step,
                          approverInformationRoles: event.target.value
                            ? (event.target.value.split(
                                ',',
                              ) as ApprovalStepDef['approverInformationRoles'])
                            : undefined,
                        };
                        const next = [...value];
                        next[index] = { ...wf, steps };
                        onChange(next);
                      }}
                    >
                      <option value="">{t('cdeFlow.anyParty')}</option>
                      <option value="APPOINTING_PARTY">{t('cdeFlow.partyAppointing')}</option>
                      <option value="LEAD_APPOINTED_PARTY">{t('cdeFlow.partyLead')}</option>
                      <option value="APPOINTED_PARTY">{t('cdeFlow.partyAppointed')}</option>
                      {step.approverInformationRoles &&
                        step.approverInformationRoles.length > 1 && (
                          <option value={step.approverInformationRoles.join(',')}>
                            {step.approverInformationRoles
                              .map((role) =>
                                t(
                                  role === 'APPOINTING_PARTY'
                                    ? 'cdeFlow.partyAppointing'
                                    : role === 'LEAD_APPOINTED_PARTY'
                                      ? 'cdeFlow.partyLead'
                                      : 'cdeFlow.partyAppointed',
                                ),
                              )
                              .join(' / ')}
                          </option>
                        )}
                    </select>
                  </label>
                  <label className="text-xs">
                    <input
                      type="checkbox"
                      checked={step.restrictToTaskTeam ?? false}
                      onChange={(event) => {
                        const steps = [...wf.steps];
                        steps[stepIndex] = { ...step, restrictToTaskTeam: event.target.checked };
                        const next = [...value];
                        next[index] = { ...wf, steps };
                        onChange(next);
                      }}
                    />{' '}
                    {t('cdeFlow.sameTaskTeam')}
                  </label>
                  {step.eSignRequired ? (
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-700">
                      {t(locale, 'cde.electronicSignatures')}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="dms-link-button mt-2"
              onClick={() => {
                const next = [...value];
                next[index] = {
                  ...wf,
                  steps: [
                    ...wf.steps,
                    {
                      key: `step_${wf.steps.length + 1}`,
                      name: t(locale, 'cde.step0', wf.steps.length + 1),
                      order: wf.steps.length + 1,
                      mode: 'SERIAL',
                      requiredApprovals: 1,
                    },
                  ],
                };
                onChange(next);
              }}
            >
              + {t(locale, 'presetUi.addStep')}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
