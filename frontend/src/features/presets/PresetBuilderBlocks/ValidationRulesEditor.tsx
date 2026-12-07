import { useI18n } from '../../../lib/i18n';
import { presetText } from '../presetLocalization';
import type { PresetLocalization } from '../presetTypes';
import { useState } from 'react';
import type { ValidationRuleDef } from '../presetTypes';

export function ValidationRulesEditor({
  value,
  onChange,
  localization,
}: {
  localization?: PresetLocalization;
  value: ValidationRuleDef[];
  onChange: (next: ValidationRuleDef[]) => void;
}): JSX.Element {
  const [dryRun, setDryRun] = useState<string | null>(null);

  const { locale, t } = useI18n();
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" data-testid="validation-rules-editor">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-800">{t(locale, 'presetUi.rules')}</h3>
        <button
          type="button"
          className="dms-link-button"
          data-testid="add-rule"
          onClick={() =>
            onChange([
              ...value,
              {
                key: `rule_${value.length + 1}`,
                label: t(locale, 'presetUi.ruleName', value.length + 1),
                kind: 'naming',
                severity: 'WARNING',
                pattern: '',
              },
            ])
          }
        >
          + {t(locale, 'presetUi.addRule')}
        </button>
      </div>
      <div className="mt-3 space-y-3">
        {value.map((rule, index) => (
          <div key={index} className="rounded-md border border-slate-200 p-3">
            <input className="dms-input mb-2 w-full" data-testid={`rule-label-${rule.key}`} value={presetText(locale, localization, `validationRules.${rule.key}.label`, rule.label)} onChange={event => { const next = [...value]; next[index] = { ...rule, label: event.target.value }; onChange(next); }} />
            {rule.message && <p className="mb-2 text-xs text-slate-500">{presetText(locale, localization, `validationRules.${rule.key}.message`, rule.message)}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="dms-input w-32"
                value={rule.key}
                onChange={(e) => {
                  const next = [...value];
                  next[index] = { ...rule, key: e.target.value };
                  onChange(next);
                }}
              />
              <select
                className="dms-input"
                value={rule.kind}
                onChange={(e) => {
                  const next = [...value];
                  next[index] = {
                    ...rule,
                    kind: e.target.value as ValidationRuleDef['kind'],
                  };
                  onChange(next);
                }}
              >
                <option value="naming">{t(locale, 'presetUi.naming')}</option>
                <option value="extension">{t(locale, 'presetUi.extension')}</option>
                <option value="mime">{t(locale, 'presetUi.mime')}</option>
                <option value="metadata">{t(locale, 'presetUi.metadata')}</option>
                <option value="size">{t(locale, 'presetUi.size')}</option>
              </select>
              <select
                className="dms-input"
                value={rule.severity}
                onChange={(e) => {
                  const next = [...value];
                  next[index] = {
                    ...rule,
                    severity: e.target.value as 'WARNING' | 'BLOCK',
                  };
                  onChange(next);
                }}
              >
                <option value="WARNING">{t(locale, 'presetUi.warning')}</option>
                <option value="BLOCK">{t(locale, 'presetUi.block')}</option>
              </select>
            </div>
            {rule.kind === 'naming' ? (
              <input
                className="dms-input mt-2 w-full"
                placeholder={t(locale, 'presetUi.pattern')}
                value={rule.pattern ?? ''}
                onChange={(e) => {
                  const next = [...value];
                  next[index] = { ...rule, pattern: e.target.value };
                  onChange(next);
                }}
              />
            ) : null}
            {rule.kind === 'extension' ? (
              <input
                className="dms-input mt-2 w-full"
                placeholder="pdf,dwg,dxf"
                value={(rule.extensions ?? []).join(',')}
                onChange={(e) => {
                  const next = [...value];
                  next[index] = {
                    ...rule,
                    extensions: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                  };
                  onChange(next);
                }}
              />
            ) : null}
            {rule.kind === 'metadata' ? (
              <input
                className="dms-input mt-2 w-full"
                placeholder={t(locale, 'presetUi.key')}
                value={rule.metadataKey ?? ''}
                onChange={(e) => {
                  const next = [...value];
                  next[index] = { ...rule, metadataKey: e.target.value };
                  onChange(next);
                }}
              />
            ) : null}
            <button
              type="button"
              className="dms-link-button mt-2"
              onClick={async () => {
                try {
                  const res = await fetch('/api/rules/validate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      rules: [rule],
                      context: {
                        resourceType: 'FILE',
                        action: 'create',
                        fileName: 'sample.pdf',
                        extension: 'pdf',
                        metadata: {},
                      },
                    }),
                  });
                  const data = await res.json();
                  setDryRun(data.ok ? t(locale, 'presetUi.passed') : t(locale, 'presetUi.failed', data.violations?.[0]?.code ?? ''));
                } catch {
                  setDryRun(t(locale, 'presetUi.dryRunUnavailable'));
                }
              }}
            >
              {t(locale, 'presetUi.dryRun')}
            </button>
            {dryRun && index === value.length - 1 ? (
              <span className="ml-2 text-xs text-slate-500">{dryRun}</span>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
