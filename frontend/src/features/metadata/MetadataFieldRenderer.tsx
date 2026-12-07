import type { MetadataField } from '../../lib/types';
import { useI18n } from '../../lib/i18n';

type MetadataFieldRendererProps = {
  field: MetadataField;
  value: unknown;
  disabled?: boolean;
  onChange: (value: unknown) => void;
};

function configOptions(field: MetadataField): string[] {
  const raw = field.config?.options;
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item));
  }
  return [];
}

function asDateInputValue(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  return value.slice(0, 10);
}

export function MetadataFieldRenderer({
  field,
  value,
  disabled,
  onChange,
}: MetadataFieldRendererProps): JSX.Element {
  const { locale, t } = useI18n();
  const optionLabels = field.config?.optionLabels as Record<string, string> | undefined;
  const inputId = `metadata-${field.fieldKey}`;
  const placeholder =
    typeof field.config?.placeholder === 'string' ? field.config.placeholder : undefined;

  switch (field.fieldType) {
    case 'number': {
      const num =
        typeof value === 'number'
          ? value
          : typeof value === 'string' && value !== ''
            ? Number(value)
            : '';
      return (
        <input
          id={inputId}
          name={field.fieldKey}
          type="number"
          className="dms-input w-full"
          value={num === '' || Number.isNaN(num) ? '' : String(num)}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => {
            const next = e.target.value;
            onChange(next === '' ? null : Number(next));
          }}
        />
      );
    }
    case 'select': {
      const options = configOptions(field);
      return (
        <select
          id={inputId}
          name={field.fieldKey}
          className="dms-input w-full"
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
        >
          <option value="">—</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {optionLabels?.[option] ?? option}
            </option>
          ))}
        </select>
      );
    }
    case 'multi_select': {
      const options = configOptions(field);
      const selected = Array.isArray(value) ? value.map((item) => String(item)) : [];
      return (
        <div className="flex flex-wrap gap-2">
          {options.map((option) => {
            const checked = selected.includes(option);
            return (
              <label
                key={option}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs ${
                  checked
                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <input
                  type="checkbox"
                  name={field.fieldKey}
                  checked={checked}
                  disabled={disabled}
                  onChange={() => {
                    const next = checked
                      ? selected.filter((item) => item !== option)
                      : [...selected, option];
                    onChange(next);
                  }}
                />
                {optionLabels?.[option] ?? option}
              </label>
            );
          })}
        </div>
      );
    }
    case 'date':
      return (
        <input
          id={inputId}
          name={field.fieldKey}
          type="date"
          className="dms-input w-full"
          value={asDateInputValue(value)}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
        />
      );
    case 'user':
    case 'file_ref':
      return (
        <input
          id={inputId}
          name={field.fieldKey}
          type="text"
          className="dms-input w-full"
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          placeholder={
            placeholder ??
            t(locale, field.fieldType === 'user' ? 'presetUi.userId' : 'presetUi.fileId')
          }
          onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
        />
      );
    case 'checkbox':
      return (
        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          <input
            id={inputId}
            name={field.fieldKey}
            type="checkbox"
            checked={value === true || value === 'true'}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked)}
          />
          {field.fieldLabel}
        </label>
      );
    case 'text':
    default:
      return (
        <input
          id={inputId}
          name={field.fieldKey}
          type="text"
          className="dms-input w-full"
          value={typeof value === 'string' ? value : value == null ? '' : String(value)}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
        />
      );
  }
}
