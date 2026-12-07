import { useState } from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../../src/lib/auth';
import { I18nProvider, useI18n, type SupportedLocale } from '../../src/lib/i18n';
import { CapabilityProvider } from '../../src/capabilities/CapabilityContext';
import { PresetBuilder } from '../../src/features/presets/PresetBuilder';
import { PresetPickerModal } from '../../src/features/presets/PresetPickerModal';
import { usePresetList } from '../../src/features/presets/usePresetApi';
import { localizeValidationRule } from '../../src/features/presets/presetLocalization';
import { DynamicMetadataForm } from '../../src/features/metadata/DynamicMetadataForm';
import { IsoNamingModal } from '../../src/components/IsoNamingModal';
import '../../src/styles/app.css';

const original = new File(['fixture'], 'TEST-DSE-ZZ-00-DR-Z-0001.pdf', { type: 'application/pdf' });

function Harness() {
  const { locale, setLocale } = useI18n();
  const { items } = usePresetList();
  const [picker, setPicker] = useState(false);
  const [naming, setNaming] = useState(false);
  const [renamed, setRenamed] = useState('');
  const preset = items[0];
  const rule = preset?.schema.validationRules.find(item => item.kind === 'naming');
  return <main className="mx-auto max-w-6xl space-y-6 p-6">
    <label>Locale <select data-testid="locale" value={locale} onChange={event => setLocale(event.target.value as SupportedLocale)}>
      {(['vi-VN', 'en', 'ru', 'zh-CN'] as const).map(value => <option key={value}>{value}</option>)}
    </select></label>
    <section data-testid="metadata-form"><DynamicMetadataForm fileId="document" workspaceId="project-cde" /></section>
    <button data-testid="open-picker" onClick={() => setPicker(true)}>Open picker</button>
    <button data-testid="open-naming" onClick={() => setNaming(true)}>Open naming</button>
    <output data-testid="renamed">{renamed}</output>
    {preset && <section data-testid="builder"><PresetBuilder preset={preset} /></section>}
    {picker && <PresetPickerModal workspaceId="project-cde" workspaceName="Metro" onClose={() => setPicker(false)} />}
    <IsoNamingModal file={naming ? original : null} workspaceId="project-cde" folderId={null} rule={rule ? localizeValidationRule(locale, preset?.schema.i18n, rule) : null} onCancel={() => setNaming(false)} onApply={file => { setRenamed(file.name); setNaming(false); }} />
  </main>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <AuthProvider><CapabilityProvider><I18nProvider><Harness /></I18nProvider></CapabilityProvider></AuthProvider>
  </QueryClientProvider>,
);
