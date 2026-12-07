import { useI18n } from '../../../lib/i18n';
import { presetText } from '../presetLocalization';
import type { PresetLocalization } from '../presetTypes';
import type { LifecycleState, LifecycleTransition } from '../presetTypes';

type Lifecycle = { states: LifecycleState[]; transitions: LifecycleTransition[] };

export function LifecycleEditor({
  value,
  onChange,
  localization,
}: {
  localization?: PresetLocalization;
  value: Lifecycle;
  onChange: (next: Lifecycle) => void;
}): JSX.Element {
  const { locale, t } = useI18n();
  return (
    <section
      className="rounded-lg border border-slate-200 bg-white p-4"
      data-testid="lifecycle-editor"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-800">{t(locale, 'presetUi.states')}</h3>
        <button
          type="button"
          className="dms-link-button"
          data-testid="add-state"
          onClick={() =>
            onChange({
              ...value,
              states: [
                ...value.states,
                {
                  key: `state_${value.states.length + 1}`,
                  name: t(locale, 'presetUi.stateName', value.states.length + 1),
                  color: '#0f6cbd',
                },
              ],
            })
          }
        >
          + {t(locale, 'presetUi.addState')}
        </button>
      </div>
      <div className="mt-3 space-y-2">
        {value.states.map((state, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <input
              className="dms-input w-32"
              data-testid="state-key"
              value={state.key}
              onChange={(e) => {
                const states = [...value.states];
                states[index] = { ...state, key: e.target.value };
                onChange({ ...value, states });
              }}
            />
            <input
              className="dms-input w-40"
              value={presetText(locale, localization, `lifecycleStates.${state.key}.name`, state.name)}
              onChange={(e) => {
                const states = [...value.states];
                states[index] = { ...state, name: e.target.value };
                onChange({ ...value, states });
              }}
            />
            <input
              type="color"
              className="h-8 w-12"
              value={state.color}
              onChange={(e) => {
                const states = [...value.states];
                states[index] = { ...state, color: e.target.value };
                onChange({ ...value, states });
              }}
            />
            <label className="text-xs text-slate-600">
              <input
                type="checkbox"
                checked={state.readOnly ?? false}
                onChange={(event) => {
                  const states = [...value.states];
                  states[index] = { ...state, readOnly: event.target.checked };
                  onChange({ ...value, states });
                }}
              />{' '}
              {t(locale, 'presetUi.readOnlyPublished')}
            </label>
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <h4 className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'presetUi.transitions')}</h4>
        <button
          type="button"
          className="dms-link-button"
          onClick={() =>
            onChange({
              ...value,
              transitions: [
                ...value.transitions,
                {
                  from: value.states[0]?.key ?? 'draft',
                  to: value.states[1]?.key ?? value.states[0]?.key ?? 'draft',
                  guards: [],
                  actions: ['notify'],
                },
              ],
            })
          }
        >
          + {t(locale, 'presetUi.addTransition')}
        </button>
      </div>
      <div className="mt-2 space-y-2">
        {value.transitions.map((tr, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2 text-sm">
            <select
              className="dms-input"
              value={tr.from}
              onChange={(e) => {
                const transitions = [...value.transitions];
                transitions[index] = { ...tr, from: e.target.value };
                onChange({ ...value, transitions });
              }}
            >
              {value.states.map((s) => (
                <option key={s.key} value={s.key}>
                  {presetText(locale, localization, `lifecycleStates.${s.key}.name`, s.name)}
                </option>
              ))}
            </select>
            <span className="text-slate-400">→</span>
            <select
              className="dms-input"
              value={tr.to}
              onChange={(e) => {
                const transitions = [...value.transitions];
                transitions[index] = { ...tr, to: e.target.value };
                onChange({ ...value, transitions });
              }}
            >
              {value.states.map((s) => (
                <option key={s.key} value={s.key}>
                  {presetText(locale, localization, `lifecycleStates.${s.key}.name`, s.name)}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </section>
  );
}
