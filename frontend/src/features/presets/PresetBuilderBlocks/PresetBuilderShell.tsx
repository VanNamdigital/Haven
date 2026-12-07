import { useI18n, type TranslationKey } from '../../../lib/i18n';
import type { ReactNode } from 'react';

export type BuilderSectionId =
  | 'ui'
  | 'lifecycle'
  | 'metadata'
  | 'rules'
  | 'approval';

const SECTIONS: Array<{ id: BuilderSectionId; label: TranslationKey }> = [
  { id: 'ui', label: 'presetUi.modules' },
  { id: 'lifecycle', label: 'presetUi.states' },
  { id: 'metadata', label: 'presetUi.metadata' },
  { id: 'rules', label: 'presetUi.rules' },
  { id: 'approval', label: 'presetUi.approvals' },
];

export function PresetBuilderShell({
  title,
  active,
  onSelect,
  actions,
  children,
}: {
  title: string;
  active: BuilderSectionId;
  onSelect: (id: BuilderSectionId) => void;
  actions?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  const { locale, t } = useI18n();
  return (
    <div className="flex h-full min-h-[520px] flex-col rounded-lg border border-slate-200 bg-slate-50">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav className="w-40 shrink-0 border-r border-slate-200 bg-white p-2">
          {SECTIONS.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => onSelect(section.id)}
              className={`block w-full rounded-md px-3 py-2 text-left text-sm ${
                active === section.id
                  ? 'bg-sky-50 font-semibold text-sky-800'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t(locale, section.label)}
            </button>
          ))}
        </nav>
        <div className="min-w-0 flex-1 overflow-auto p-4">{children}</div>
      </div>
    </div>
  );
}
