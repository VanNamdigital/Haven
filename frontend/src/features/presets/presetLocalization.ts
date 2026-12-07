import type { SupportedLocale } from '../../lib/i18n';
import type { MetadataField } from '../../lib/types';
import type { PresetLocalization, UiModuleFlag, ValidationRuleDef } from './presetTypes';

/** Translate presentation text only while it still matches the published source. */
export function presetText(
  locale: SupportedLocale,
  localization: PresetLocalization | undefined,
  path: string,
  source: string,
): string {
  const entry = localization?.entries[path];
  if (!entry || entry.source !== source) return source;
  return entry.translations[locale]
    ?? (localization?.defaultLocale ? entry.translations[localization.defaultLocale] : undefined)
    ?? source;
}

export function presetModuleLabel(locale: SupportedLocale, localization: PresetLocalization | undefined, module: UiModuleFlag, fallback: string): string {
  const path = `uiModules.${module.key}.label`;
  return localization?.entries[path]?.source === (module.label ?? module.key)
    ? presetText(locale, localization, path, module.label ?? module.key)
    : module.label ?? fallback;
}

export function localizeMetadataField(locale: SupportedLocale, localization: PresetLocalization | undefined, field: MetadataField): MetadataField {
  if (field.source !== 'PRESET') return field;
  const path = `metadataSchema.${field.fieldKey}`;
  const optionLabels = Object.fromEntries(
    (Array.isArray(field.config?.options) ? field.config.options : []).map((value) => [
      String(value), presetText(locale, localization, `${path}.options.${value}`, String(value)),
    ]),
  );
  return {
    ...field,
    fieldLabel: presetText(locale, localization, `${path}.label`, field.fieldLabel),
    aiHint: field.aiHint ? presetText(locale, localization, `${path}.aiHint`, field.aiHint) : field.aiHint,
    config: { ...field.config, optionLabels: { ...optionLabels, ...(field.config?.optionLabels ?? {}) } },
  };
}

export function localizeValidationRule(locale: SupportedLocale, localization: PresetLocalization | undefined, rule: ValidationRuleDef): ValidationRuleDef {
  const path = `validationRules.${rule.key}`;
  const fields = rule.config?.namingFields;
  return {
    ...rule,
    label: presetText(locale, localization, `${path}.label`, rule.label),
    message: rule.message ? presetText(locale, localization, `${path}.message`, rule.message) : rule.message,
    config: {
      ...rule.config,
      ...(Array.isArray(fields) ? { namingFields: fields.map((field) => field && typeof field === 'object' && typeof field.key === 'string' && typeof field.label === 'string' ? ({
        ...field, label: presetText(locale, localization, `${path}.namingFields.${field.key}.label`, field.label),
      }) : field) } : {}),
    },
  };
}
