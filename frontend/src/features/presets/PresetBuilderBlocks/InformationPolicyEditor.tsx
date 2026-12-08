import { useI18n } from '../../../lib/i18n';
import { presetText } from '../presetLocalization';
import type { PresetLocalization } from '../presetTypes';
import type { InformationManagementPolicy, LifecycleState } from '../presetTypes';

export function InformationPolicyEditor({
  value,
  states,
  localization,
  onChange,
}: {
  value?: InformationManagementPolicy;
  localization?: PresetLocalization;
  states: LifecycleState[];
  onChange: (next: InformationManagementPolicy) => void;
}) {
  const policy = value ?? {
    revision: 2,
    enabled: false,
    workingState: states[0]?.key ?? '',
    releaseStates: states.slice(1).map((state) => state.key),
    deliveryPlanning: true,
    handover: true,
  };
  const { locale, t } = useI18n();
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold">{t(locale, 'presetUi.informationPolicy')}</h3>
      <div className="mt-3 space-y-2 text-sm">
        <label className="block">
          <input
            type="checkbox"
            checked={policy.enabled}
            onChange={(event) => onChange({ ...policy, enabled: event.target.checked })}
          />{' '}
          {t(locale, 'presetUi.enableInformationPolicy')}
        </label>
        {policy.enabled && (
          <>
            <p className="text-xs text-slate-500">
              {t(
                locale,
                'presetUi.workingState',
                presetText(
                  locale,
                  localization,
                  `lifecycleStates.${policy.workingState}.name`,
                  states.find((state) => state.key === policy.workingState)?.name ??
                    policy.workingState,
                ),
              )}
            </p>
            <div className="flex flex-wrap gap-3">
              {states
                .filter((state) => state.key !== policy.workingState)
                .map((state) => (
                  <label key={state.key}>
                    <input
                      type="checkbox"
                      checked={policy.releaseStates.includes(state.key)}
                      onChange={(event) =>
                        onChange({
                          ...policy,
                          releaseStates: event.target.checked
                            ? [...policy.releaseStates, state.key]
                            : policy.releaseStates.filter((key) => key !== state.key),
                        })
                      }
                    />{' '}
                    {presetText(
                      locale,
                      localization,
                      `lifecycleStates.${state.key}.name`,
                      state.name,
                    )}
                  </label>
                ))}
            </div>
            <label className="block">
              <input
                type="checkbox"
                checked={policy.deliveryPlanning}
                onChange={(event) =>
                  onChange({
                    ...policy,
                    deliveryPlanning: event.target.checked,
                    handover: event.target.checked ? policy.handover : false,
                  })
                }
              />{' '}
              {t(locale, 'presetUi.deliveryPlanning')}
            </label>
            <label className="block">
              <input
                type="checkbox"
                checked={policy.requireRegisteredTeams ?? false}
                onChange={(event) =>
                  onChange({ ...policy, requireRegisteredTeams: event.target.checked })
                }
              />{' '}
              {t('cdeFlow.registeredTeams')}
            </label>
            <label className="block">
              <input
                type="checkbox"
                checked={policy.restrictWipToTaskTeam ?? false}
                onChange={(event) =>
                  onChange({ ...policy, restrictWipToTaskTeam: event.target.checked })
                }
              />{' '}
              {t('cdeFlow.restrictWip')}
            </label>
            <label className="block">
              <input
                type="checkbox"
                checked={policy.handover}
                disabled={!policy.deliveryPlanning}
                onChange={(event) => onChange({ ...policy, handover: event.target.checked })}
              />{' '}
              {t(locale, 'presetUi.handover')}
            </label>
            <p className="text-xs text-slate-500">{t(locale, 'presetUi.handoverHint')}</p>
          </>
        )}
      </div>
    </section>
  );
}
