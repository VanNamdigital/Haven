import { useI18n } from '../../../lib/i18n';
import { presetModuleLabel } from '../presetLocalization';
import type { PresetLocalization } from '../presetTypes';
import type { PluginCatalogEntry, PluginConfigSchema, UiModuleFlag } from '../presetTypes';

type ModuleChoice = {
  id: string;
  name: string;
  plugin: boolean;
  catalog?: PluginCatalogEntry;
};

const BUILT_IN_MODULES = [
  { id: 'documents', labelKey: 'nav.workspaceDocuments' as const },
  { id: 'drawings', labelKey: 'nav.drawings' as const },
  { id: 'models', labelKey: 'nav.models' as const },
  { id: 'transmittals', labelKey: 'nav.transmittals' as const },
  { id: 'rfis', labelKey: 'presetUi.rfis' as const },
  { id: 'logs', labelKey: 'nav.audit' as const },
];

export function UiModulesEditor({
  value,
  catalog,
  onChange,
  localization,
}: {
  localization?: PresetLocalization;
  value: UiModuleFlag[];
  catalog: PluginCatalogEntry[];
  onChange: (next: UiModuleFlag[]) => void;
}): JSX.Element {
  const { locale, t } = useI18n();
  const entries: ModuleChoice[] = [
    ...BUILT_IN_MODULES.map((module) => ({ id: module.id, name: t(locale, module.labelKey), plugin: false })),
    ...catalog.map((module) => ({ id: module.id, name: module.name, plugin: true, catalog: module })),
  ];
  const knownKeys = new Set(entries.map((entry) => entry.id));
  const unavailable = value.filter((module) => !knownKeys.has(module.key));
  const map = new Map(value.map((module) => [module.key, module]));

  const update = (key: string, patch: Partial<UiModuleFlag>): void => {
    const current = map.get(key) ?? { key, enabled: false };
    onChange([...value.filter((module) => module.key !== key), { ...current, ...patch }]);
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" data-testid="ui-modules-editor">
      <h3 className="text-sm font-semibold text-slate-800">{t(locale, 'presetUi.modules')}</h3>
      <p className="mt-1 text-xs text-slate-500">{t(locale, 'presetUi.moduleHint')}</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {entries.map((entry) => {
          const flag = map.get(entry.id) ?? { key: entry.id, enabled: false };
          const schema: PluginConfigSchema | undefined = entry.plugin ? entry.catalog?.configSchema : undefined;
          const config = flag.config ?? {};
          const properties = schema?.properties ?? {};
          return (
            <div key={entry.id} className="rounded-md border border-slate-200 px-3 py-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  data-testid={`toggle-${entry.id}`}
                  checked={flag.enabled}
                  onChange={(event) => update(entry.id, { enabled: event.currentTarget.checked })}
                />
                <span>{presetModuleLabel(locale, localization, flag, entry.name)}</span>
                {entry.plugin && <span className="ml-auto text-[10px] text-slate-400">{t(locale, 'presetUi.plugin')}</span>}
              </label>
              {entry.plugin && flag.enabled && Object.entries(properties).length > 0 && (
                <div className="mt-3 space-y-2 border-t border-slate-100 pt-2">
                  {Object.entries(properties).map(([key, definition]) => {
                    const value = config[key];
                    const label = definition.title ?? key;
                    if (definition.enum?.length) {
                      return (
                        <label key={key} className="block text-xs text-slate-600">
                          {label}
                          <select
                            className="dms-input mt-1 w-full"
                            data-testid={`plugin-config-${entry.id}-${key}`}
                            value={String(value ?? '')}
                            onChange={(event) => {
                              const raw = event.currentTarget.value;
                              const option = definition.enum?.find((item) => String(item) === raw);
                              update(entry.id, { config: { ...config, [key]: option ?? raw } });
                            }}
                          >
                            <option value="">{t(locale, 'presetUi.selectOption')}</option>
                            {definition.enum.map((option) => <option key={String(option)} value={String(option)}>{String(option)}</option>)}
                          </select>
                        </label>
                      );
                    }
                    if (definition.type === 'boolean') {
                      return (
                        <label key={key} className="flex items-center gap-2 text-xs text-slate-600">
                          <input
                            type="checkbox"
                            data-testid={`plugin-config-${entry.id}-${key}`}
                            checked={Boolean(value)}
                            onChange={(event) => update(entry.id, { config: { ...config, [key]: event.currentTarget.checked } })}
                          />
                          {label}
                        </label>
                      );
                    }
                    return (
                      <label key={key} className="block text-xs text-slate-600">
                        {label}
                        <input
                          className="dms-input mt-1 w-full"
                          data-testid={`plugin-config-${entry.id}-${key}`}
                          type={definition.type === 'number' || definition.type === 'integer' ? 'number' : 'text'}
                          value={String(value ?? '')}
                          onChange={(event) => {
                            const nextValue = definition.type === 'number' || definition.type === 'integer'
                              ? event.currentTarget.value === '' ? undefined : Number(event.currentTarget.value)
                              : event.currentTarget.value;
                            const nextConfig = { ...config };
                            if (nextValue === undefined) delete nextConfig[key];
                            else nextConfig[key] = nextValue;
                            update(entry.id, { config: nextConfig });
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {unavailable.length > 0 && (
        <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3" data-testid="unavailable-plugin-modules">
          <p className="text-xs font-semibold text-amber-800">{t(locale, 'presetUi.unavailableModules')}</p>
          <div className="mt-2 space-y-2">
            {unavailable.map((flag) => (
              <label key={flag.key} className="flex items-center gap-2 text-xs text-amber-900">
                <input
                  type="checkbox"
                  checked={false}
                  disabled
                  aria-label={`${flag.key} · ${t(locale, 'presetUi.unavailable')}`}
                />
                <span>{flag.label ?? flag.key} · {t(locale, 'presetUi.unavailable')}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
