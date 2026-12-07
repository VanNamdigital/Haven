import { useEffect, useMemo, useState } from 'react';
import { MetadataFieldRenderer } from './MetadataFieldRenderer';
import { useMetadataSchema } from './useMetadataSchema';
import { useI18n } from '../../lib/i18n';
import { useWorkspacePreset } from '../presets/usePresetApi';
import { localizeMetadataField } from '../presets/presetLocalization';

export interface DynamicMetadataFormProps {
  fileId: string;
  workspaceId: string;
  readOnly?: boolean;
  onSave?: (values: Record<string, unknown>) => void;
}

export function DynamicMetadataForm({
  fileId,
  workspaceId,
  readOnly,
  onSave,
}: DynamicMetadataFormProps): JSX.Element {
  const { locale, t } = useI18n();
  const { preset } = useWorkspacePreset(workspaceId);
  const {
    fields,
    values,
    completeness,
    loading,
    saving,
    error,
    save,
  } = useMetadataSchema(fileId, workspaceId);
  const displayFields = useMemo(() => fields.map((field) => localizeMetadataField(locale, preset?.i18n, field)), [fields, locale, preset?.i18n]);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [missingKeys, setMissingKeys] = useState<string[]>([]);
  const localError = missingKeys.length ? t(locale, 'presetUi.metadataMissing', displayFields.filter(field => missingKeys.includes(field.fieldKey)).map(field => field.fieldLabel || field.fieldKey).join(', ')) : null;

  useEffect(() => {
    setDraft({ ...values });
    setMissingKeys([]);
  }, [values]);

  const dirty = useMemo(() => {
    const keys = new Set([...Object.keys(values), ...Object.keys(draft)]);
    for (const key of keys) {
      if (JSON.stringify(values[key] ?? null) !== JSON.stringify(draft[key] ?? null)) {
        return true;
      }
    }
    return false;
  }, [draft, values]);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (readOnly || saving) return;
    setMissingKeys([]);
    const missing = displayFields
      .filter((field) => {
        if (!field.required || field.fieldType === 'checkbox') return false;
        const value = draft[field.fieldKey];
        return value === undefined || value === null || value === '';
      })
      .map((field) => field.fieldKey);
    if (missing.length > 0) {
      setMissingKeys(missing);
      return;
    }
    const result = await save(draft);
    if (result) {
      onSave?.(draft);
    }
  };

  if (loading && fields.length === 0) {
    return <p className="text-sm text-slate-500">{t(locale, 'presetUi.metadataLoading')}</p>;
  }

  if (fields.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        {t(locale, 'presetUi.metadataEmpty')}
      </p>
    );
  }

  return (
    <form className="space-y-3" onSubmit={handleSubmit}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          {t(locale, 'presetUi.metadataCompleteness', completeness.requiredFilled, completeness.requiredTotal)}
        </p>
        {!readOnly ? (
          <button
            type="submit"
            className="dms-button dms-button-primary"
            disabled={saving || !dirty}
          >
            {t(locale, saving ? 'common.loading' : 'common.save')}
          </button>
        ) : null}
      </div>

      {(error || localError) && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {localError || error}
        </p>
      )}

      {displayFields.map((field) => (
        <div key={field.fieldKey} className="space-y-1">
          {field.fieldType !== 'checkbox' ? (
            <label
              htmlFor={`metadata-${field.fieldKey}`}
              className="block text-xs font-medium text-slate-600"
            >
              {field.fieldLabel || field.fieldKey}
              {field.required ? <span className="ml-1 text-red-500">*</span> : null}
            </label>
          ) : null}
          <MetadataFieldRenderer
            field={field}
            value={draft[field.fieldKey]}
            disabled={readOnly || saving}
            onChange={(value) =>
              setDraft((prev) => ({ ...prev, [field.fieldKey]: value }))
            }
          />
          {field.aiHint ? (
            <p className="text-[11px] text-slate-400">{field.aiHint}</p>
          ) : null}
        </div>
      ))}
    </form>
  );
}
