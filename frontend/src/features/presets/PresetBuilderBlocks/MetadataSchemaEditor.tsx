import { useI18n, type TranslationKey } from '../../../lib/i18n';
import { presetText } from '../presetLocalization';
import type { PresetLocalization } from '../presetTypes';
import type { MetadataFieldDef } from '../presetTypes';

const FIELD_TYPES: MetadataFieldDef['type'][] = [
  'text',
  'number',
  'select',
  'multi_select',
  'date',
  'user',
  'file_ref',
  'checkbox',
];

const FIELD_TYPE_LABELS: Record<MetadataFieldDef['type'], TranslationKey> = {
  text: 'presetUi.textType', number: 'presetUi.numberType', select: 'presetUi.selectType',
  multi_select: 'presetUi.multiSelectType', date: 'presetUi.dateType', user: 'presetUi.userType',
  file_ref: 'presetUi.fileRefType', checkbox: 'presetUi.checkboxType',
};

export function MetadataSchemaEditor({
  value,
  onChange,
  localization,
}: {
  localization?: PresetLocalization;
  value: MetadataFieldDef[];
  onChange: (next: MetadataFieldDef[]) => void;
}): JSX.Element {
  const { locale, t } = useI18n();
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" data-testid="metadata-schema-editor">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-800">{t(locale, 'presetUi.metadata')}</h3>
        <button
          type="button"
          className="dms-link-button"
          data-testid="add-field"
          onClick={() =>
            onChange([
              ...value,
              {
                key: `field_${value.length + 1}`,
                label: t(locale, 'presetUi.fieldName', value.length + 1),
                type: 'text',
                required: false,
              },
            ])
          }
        >
          + {t(locale, 'presetUi.addField')}
        </button>
      </div>
      <div className="mt-3 space-y-2">
        {value.map((field, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <input
              className="dms-input w-36"
              data-testid="field-key"
              value={field.key}
              onChange={(e) => {
                const next = [...value];
                next[index] = { ...field, key: e.target.value };
                onChange(next);
              }}
            />
            <input
              className="dms-input min-w-48 flex-1"
              data-testid={`metadata-label-${field.key}`}
              value={presetText(locale, localization, `metadataSchema.${field.key}.label`, field.label)}
              onChange={(e) => {
                const next = [...value];
                next[index] = { ...field, label: e.target.value };
                onChange(next);
              }}
            />
            <select
              className="dms-input"
              value={field.type}
              onChange={(e) => {
                const next = [...value];
                next[index] = { ...field, type: e.target.value as MetadataFieldDef['type'] };
                onChange(next);
              }}
            >
              {FIELD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(locale, FIELD_TYPE_LABELS[type])}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={field.required}
                onChange={(e) => {
                  const next = [...value];
                  next[index] = { ...field, required: e.target.checked };
                  onChange(next);
                }}
              />
              {t(locale, 'presetUi.required')}
            </label>
          </div>
        ))}
      </div>
    </section>
  );
}
