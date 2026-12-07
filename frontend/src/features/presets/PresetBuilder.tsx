import { useMemo, useReducer, useState } from 'react';
import { api } from '../../lib/api';
import { formatErrorMessage, useI18n } from '../../lib/i18n';
import { PresetBuilderShell, type BuilderSectionId } from './PresetBuilderBlocks/PresetBuilderShell';
import {
  DEFAULT_BUILDER_STATE,
  presetBuilderReducer,
} from './PresetBuilderBlocks/presetBuilderState';
import { UiModulesEditor } from './PresetBuilderBlocks/UiModulesEditor';
import { LifecycleEditor } from './PresetBuilderBlocks/LifecycleEditor';
import { InformationPolicyEditor } from './PresetBuilderBlocks/InformationPolicyEditor';
import { MetadataSchemaEditor } from './PresetBuilderBlocks/MetadataSchemaEditor';
import { ValidationRulesEditor } from './PresetBuilderBlocks/ValidationRulesEditor';
import { ApprovalWorkflowsEditor } from './PresetBuilderBlocks/ApprovalWorkflowsEditor';
import { usePluginCatalog } from './usePresetApi';
import { presetText } from './presetLocalization';
import type { PresetDto } from './presetTypes';

export function PresetBuilder({
  preset,
  onSaved,
  onClose,
}: {
  preset?: PresetDto | null;
  onSaved?: (preset: PresetDto) => void;
  onClose?: () => void;
}): JSX.Element {
  const { locale, t } = useI18n();
  const [state, dispatch] = useReducer(
    presetBuilderReducer,
    DEFAULT_BUILDER_STATE,
    (base) =>
      preset
        ? {
            key: preset.key,
            name: preset.name,
            description: preset.description,
            semver: preset.semver,
            schema: preset.schema,
          }
        : base,
  );
  const [section, setSection] = useState<BuilderSectionId>('ui');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { items: pluginCatalog, error: pluginCatalogError } = usePluginCatalog();

  const title = useMemo(
    () => t(locale, 'presetUi.builderTitle', state.name, state.semver),
    [locale, t, state.name, state.semver],
  );

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const payload = {
        key: state.key,
        name: state.name,
        description: state.description,
        semver: state.semver,
        schema: state.schema,
      };
      let saved: PresetDto;
      if (preset?.id) {
        const res = await api.patch(`/presets/${preset.id}`, {
          name: state.name,
          description: state.description,
          schema: state.schema,
        });
        saved = (res.data?.data ?? res.data) as PresetDto;
      } else {
        const res = await api.post('/presets', payload);
        saved = (res.data?.data ?? res.data) as PresetDto;
      }
      setMessage(t(locale, 'preset.saved'));
      onSaved?.(saved);
    } catch (err) {
      setError(formatErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <PresetBuilderShell
        title={title}
        active={section}
        onSelect={setSection}
        actions={
          <>
            <button type="button" className="dms-button-secondary" onClick={onClose}>
              {t(locale, 'common.close')}
            </button>
            <button
              type="button"
              className="dms-button-primary"
              data-testid="preset-builder-save"
              disabled={busy}
              onClick={save}
            >
              {busy ? '…' : t(locale, 'common.save')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="text-xs text-slate-600">
                {t(locale, 'presetUi.key')}
                <input
                  className="dms-input mt-1 w-full"
                  data-testid="preset-key"
                  value={state.key}
                  disabled={Boolean(preset?.id)}
                  onChange={(e) => dispatch({ type: 'SET_META', key: e.target.value })}
                />
              </label>
              <label className="text-xs text-slate-600">
                {t(locale, 'files.name')}
                <input
                  className="dms-input mt-1 w-full"
                  data-testid="preset-name"
                  value={state.name}
                  onChange={(e) => dispatch({ type: 'SET_META', name: e.target.value })}
                />
              </label>
              <label className="text-xs text-slate-600">
                {t(locale, 'preset.description')}
                <input
                  className="dms-input mt-1 w-full"
                  value={presetText(locale, state.schema.i18n, 'description', state.description)}
                  onChange={(e) => dispatch({ type: 'SET_META', description: e.target.value })}
                />
              </label>
            </div>
          </div>

          {section === 'ui' && (
            <>
              <UiModulesEditor
                localization={state.schema.i18n}
                value={state.schema.uiModules}
                catalog={pluginCatalog}
                onChange={(uiModules) => dispatch({ type: 'SET_UI_MODULES', uiModules })}
              />
              {pluginCatalogError && (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status">
                  {pluginCatalogError}
                </p>
              )}
            </>
          )}
          {section === 'lifecycle' && (
            <>
            <LifecycleEditor
              localization={state.schema.i18n}
              value={state.schema.lifecycleStates}
              onChange={(lifecycleStates) =>
                dispatch({ type: 'SET_LIFECYCLE', lifecycleStates })
              }
            />
            <InformationPolicyEditor localization={state.schema.i18n} value={state.schema.informationManagement} states={state.schema.lifecycleStates.states} onChange={informationManagement => dispatch({ type: 'SET_SCHEMA', schema: { ...state.schema, informationManagement } })} />
            </>
          )}
          {section === 'metadata' && (
            <MetadataSchemaEditor
              localization={state.schema.i18n}
              value={state.schema.metadataSchema}
              onChange={(metadataSchema) =>
                dispatch({ type: 'SET_METADATA_SCHEMA', metadataSchema })
              }
            />
          )}
          {section === 'rules' && (
            <ValidationRulesEditor
              localization={state.schema.i18n}
              value={state.schema.validationRules}
              onChange={(validationRules) =>
                dispatch({ type: 'SET_VALIDATION_RULES', validationRules })
              }
            />
          )}
          {section === 'approval' && (
            <ApprovalWorkflowsEditor
              localization={state.schema.i18n}
              value={state.schema.approvalWorkflows}
              onChange={(approvalWorkflows) =>
                dispatch({ type: 'SET_APPROVAL_WORKFLOWS', approvalWorkflows })
              }
            />
          )}

          {message && (
            <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              {message}
            </p>
          )}
          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
        </div>
      </PresetBuilderShell>
    </div>
  );
}
