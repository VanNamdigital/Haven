import { useState } from 'react';
import { usePresetList, clonePreset, exportPreset, importPreset, publishPreset } from './usePresetApi';
import { useI18n, formatErrorMessage } from '../../lib/i18n';
import { presetText } from './presetLocalization';
import type { PresetDto } from './presetTypes';

const statusTone: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  PUBLISHED: 'bg-emerald-100 text-emerald-800',
  ARCHIVED: 'bg-amber-100 text-amber-800',
};

export function PresetListPage({
  onOpenBuilder,
  onSelect,
}: {
  onOpenBuilder?: (preset?: PresetDto) => void;
  onSelect?: (preset: PresetDto) => void;
}): JSX.Element {
  const { locale, t } = useI18n();
  const { items, loading, error, reload } = usePresetList();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const run = async (id: string, fn: () => Promise<void>): Promise<void> => {
    setBusyId(id);
    setMessage(null);
    try {
      await fn();
    } catch (err) {
      setMessage(formatErrorMessage(err, locale));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">{t(locale, 'presetUi.catalogTitle')}</h1>
          <p className="text-sm text-slate-500">
            {t(locale, 'presetUi.catalogHint')}
          </p>
          <p className="text-xs text-slate-500">{t(locale, 'presetUi.reapplyHint')}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="dms-button-secondary" onClick={() => reload()}>
            {t(locale, 'common.refresh')}
          </button>
          <button
            type="button"
            className="dms-button-primary"
            data-testid="create-preset"
            onClick={() => onOpenBuilder?.()}
          >
            {t(locale, 'presetUi.createPreset')}
          </button>
        </div>
      </div>

      {message && (
        <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {message}
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && <p className="text-sm text-slate-500">{t(locale, 'common.loading')}</p>}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">{t(locale, 'common.name')}</th>
              <th className="px-4 py-3">{t(locale, 'presetUi.key')}</th>
              <th className="px-4 py-3">{t(locale, 'files.version')}</th>
              <th className="px-4 py-3">{t(locale, 'common.status')}</th>
              <th className="px-4 py-3">{t(locale, 'common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((preset) => (
              <tr key={preset.id} className="border-t border-slate-100">
                <td className="px-4 py-3">
                  <button
                    type="button"
                    className="text-left font-medium text-slate-800 hover:text-sky-700"
                    onClick={() => onSelect?.(preset)}
                  >
                    {presetText(locale, preset.schema.i18n, 'name', preset.name)}
                  </button>
                  {preset.description && <p className="mt-1 max-w-md text-xs text-slate-500">{presetText(locale, preset.schema.i18n, 'description', preset.description)}</p>}
                  {preset.isSystem ? (
                    <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-700">
                      {t(locale, 'presetUi.systemPreset')}
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-slate-600">{preset.key}</td>
                <td className="px-4 py-3 text-slate-600">v{preset.semver}</td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      statusTone[preset.status] ?? 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {t(locale, preset.status === 'DRAFT' ? 'presetUi.draft' : preset.status === 'PUBLISHED' ? 'presetUi.published' : 'presetUi.archived')}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {preset.status === 'DRAFT' && <button
                      type="button" className="dms-link-button" disabled={busyId !== null}
                      data-testid={`publish-preset-${preset.id}`}
                      onClick={() => void run(preset.id, async () => {
                        const published = await publishPreset(preset.id);
                        await reload();
                        setMessage(t(locale, 'presetUi.publishedHint', published.name, published.semver));
                      })}
                    >{t(locale, busyId === preset.id ? 'cde.processing' : 'presetUi.publish')}</button>}
                    <button
                      type="button"
                      className="dms-link-button"
                      disabled={busyId === preset.id}
                      onClick={() =>
                        run(preset.id, async () => {
                          await clonePreset(preset.id, {
                            key: `${preset.key}_copy_${Date.now().toString(36)}`,
                            name: t(locale, 'presetUi.copyName', preset.name),
                          });
                          await reload();
                        })
                      }
                    >
                      {t(locale, 'presetUi.clone')}
                    </button>
                    <button
                      type="button"
                      className="dms-link-button"
                      disabled={busyId === preset.id}
                      onClick={() =>
                        run(preset.id, async () => {
                          const pack = await exportPreset(preset.id);
                          const blob = new Blob([JSON.stringify(pack, null, 2)], {
                            type: 'application/json',
                          });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `${preset.key}-${preset.semver}.preset.json`;
                          a.click();
                          URL.revokeObjectURL(url);
                        })
                      }
                    >
                      {t(locale, 'common.export')}
                    </button>
                    <button
                      type="button"
                      className="dms-link-button"
                      disabled={busyId === preset.id}
                      onClick={() =>
                        run(preset.id, async () => {
                          const input = document.createElement('input');
                          input.type = 'file';
                          input.accept = 'application/json';
                          input.onchange = async () => {
                            const file = input.files?.[0];
                            if (!file) return;
                            const text = await file.text();
                            const result = await importPreset(JSON.parse(text), {
                              conflictStrategy: 'RENAME',
                              newKey: `${preset.key}_import_${Date.now().toString(36)}`,
                            });
                            if (Array.isArray(result.warnings) && result.warnings.length) setMessage(result.warnings.join(' '));
                            await reload();
                          };
                          input.click();
                        })
                      }
                    >
                      {t(locale, 'presetUi.import')}
                    </button>
                    <button
                      type="button"
                      className="dms-link-button"
                      onClick={() => onOpenBuilder?.(preset)}
                    >
                      {t(locale, 'common.edit')}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && items.length === 0 && (
          <p className="px-4 py-6 text-sm text-slate-500">{t(locale, 'presetUi.emptyCatalog')}</p>
        )}
      </div>
    </div>
  );
}
