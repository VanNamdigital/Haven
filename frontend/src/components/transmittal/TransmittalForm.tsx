import { t } from '../../lib/i18n';
import type { SupportedLocale } from '../../lib/i18n';

export type FormData = {
  title: string;
  type: string;
  purpose: string;
  priority: string;
  description: string;
  senderOrg: string;
  recipientOrg: string;
  responseDueDate: string;
  discipline: string;
  referenceNumber: string;
  contractPackage: string;
  tags: string;
  confidentiality: string;
};

const TYPE_OPTIONS = [
  { value: 'document_transmittal', labelKey: 'transmittal.typeDocumentTransmittal' } as const,
  { value: 'shop_drawing', labelKey: 'transmittal.typeShopDrawing' } as const,
  { value: 'material_submittal', labelKey: 'transmittal.typeMaterialSubmittal' } as const,
  { value: 'rfi', labelKey: 'transmittal.typeRfi' } as const,
];

const PURPOSE_OPTIONS = [
  { value: 'for_review', labelKey: 'transmittal.purposeForReview' } as const,
  { value: 'for_approval', labelKey: 'transmittal.purposeForApproval' } as const,
  { value: 'for_information', labelKey: 'transmittal.purposeForInformation' } as const,
  { value: 'for_construction', labelKey: 'transmittal.purposeForConstruction' } as const,
  { value: 'for_record', labelKey: 'transmittal.purposeForRecord' } as const,
];

const PRIORITY_OPTIONS = [
  { value: 'normal', labelKey: 'transmittal.priorityNormal' } as const,
  { value: 'high', labelKey: 'transmittal.priorityHigh' } as const,
  { value: 'urgent', labelKey: 'transmittal.priorityUrgent' } as const,
];

const CONFIDENTIALITY_OPTIONS = [
  { value: 'internal', labelKey: 'transmittal.confidentialityInternal' } as const,
  { value: 'confidential', labelKey: 'transmittal.confidentialityConfidential' } as const,
  { value: 'restricted', labelKey: 'transmittal.confidentialityRestricted' } as const,
];

export function TransmittalForm({
  form,
  locale,
  onChange,
}: {
  form: FormData;
  locale: SupportedLocale;
  onChange: (field: keyof FormData, value: string) => void;
}): JSX.Element {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6">
      <h3 className="text-base font-semibold text-slate-950">{t(locale, 'transmittal.createTransmittal')}</h3>
      <p className="mt-1 text-sm text-slate-500">{t(locale, 'transmittal.createTransmittalHint')}</p>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <label className="block md:col-span-2">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.subject')} *</span>
          <input
            value={form.title}
            onChange={(e) => onChange('title', e.currentTarget.value)}
            required
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
            placeholder={t(locale, 'transmittal.titlePlaceholder')}
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.type')}</span>
          <select
            value={form.type}
            onChange={(e) => onChange('type', e.currentTarget.value)}
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            {TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{t(locale, opt.labelKey)}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.purpose')}</span>
          <select
            value={form.purpose}
            onChange={(e) => onChange('purpose', e.currentTarget.value)}
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            {PURPOSE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{t(locale, opt.labelKey)}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.priority')}</span>
          <select
            value={form.priority}
            onChange={(e) => onChange('priority', e.currentTarget.value)}
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            {PRIORITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{t(locale, opt.labelKey)}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.confidentiality')}</span>
          <select
            value={form.confidentiality}
            onChange={(e) => onChange('confidentiality', e.currentTarget.value)}
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            {CONFIDENTIALITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{t(locale, opt.labelKey)}</option>
            ))}
          </select>
        </label>
        <label className="block md:col-span-2">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.description')}</span>
          <textarea
            value={form.description}
            onChange={(e) => onChange('description', e.currentTarget.value)}
            rows={3}
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
            placeholder={t(locale, 'transmittal.descriptionPlaceholder')}
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.senderOrg')}</span>
          <input
            value={form.senderOrg}
            onChange={(e) => onChange('senderOrg', e.currentTarget.value)}
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.recipientOrg')}</span>
          <input
            value={form.recipientOrg}
            onChange={(e) => onChange('recipientOrg', e.currentTarget.value)}
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.responseDueDate')}</span>
          <input
            type="date"
            value={form.responseDueDate}
            onChange={(e) => onChange('responseDueDate', e.currentTarget.value)}
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.discipline')}</span>
          <input
            value={form.discipline}
            onChange={(e) => onChange('discipline', e.currentTarget.value)}
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.referenceNumber')}</span>
          <input
            value={form.referenceNumber}
            onChange={(e) => onChange('referenceNumber', e.currentTarget.value)}
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.contractPackage')}</span>
          <input
            value={form.contractPackage}
            onChange={(e) => onChange('contractPackage', e.currentTarget.value)}
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </label>
        <label className="block md:col-span-2">
          <span className="text-sm font-medium text-slate-700">{t(locale, 'transmittal.tags')}</span>
          <input
            value={form.tags}
            onChange={(e) => onChange('tags', e.currentTarget.value)}
            className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
            placeholder={t(locale, 'transmittal.tagsPlaceholder')}
          />
        </label>
      </div>
    </section>
  );
}
