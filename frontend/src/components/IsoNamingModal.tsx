import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';

type NamingField = {
  key: string;
  label: string;
  defaultValue?: string;
  uppercase?: boolean;
};
type NamingInputField = Pick<NamingField, 'key' | 'defaultValue' | 'uppercase'>;

export type NamingRule = {
  pattern?: string;
  message?: string;
  config?: Record<string, unknown>;
};

type IsoNamingModalProps = {
  file: File | null;
  workspaceId: string | null;
  folderId: string | null;
  rule: NamingRule | null;
  onApply: (file: File) => void;
  onCancel: () => void;
};

const fallbackFields: NamingField[] = Array.from({ length: 7 }, (_, index) => ({
  key: `segment${index + 1}`,
  label: `Thành phần ${index + 1}`,
}));

function configuredFields(rule: NamingRule | null): NamingField[] {
  const value = rule?.config?.namingFields;
  if (!Array.isArray(value) || value.length !== 7) return fallbackFields;
  if (value.some((field) => !field || typeof field !== 'object' || typeof field.key !== 'string' || typeof field.label !== 'string')) {
    return fallbackFields;
  }
  return value as NamingField[];
}

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(dot + 1) : 'pdf';
}

function baseNameOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

export function IsoNamingModal({
  file,
  workspaceId,
  folderId,
  rule,
  onApply,
  onCancel,
}: IsoNamingModalProps): JSX.Element {
  const { locale, t } = useI18n();
  const fields = useMemo(() => configuredFields(rule).map(field => ({ ...field, label: field.key.startsWith('segment') && fallbackFields.some(fallback => fallback.key === field.key && fallback.label === field.label) ? t(locale, 'presetUi.namingSegment', field.key.slice(7)) : field.label })), [rule, locale, t]);
  const fieldShape = JSON.stringify(fields.map(({ key, defaultValue, uppercase }) => ({ key, defaultValue, uppercase })));
  const inputFields: NamingInputField[] = useMemo(() => JSON.parse(fieldShape), [fieldShape]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [isAutoDetecting, setIsAutoDetecting] = useState(false);
  const [sequenceError, setSequenceError] = useState<string | null>(null);
  const sequenceRequest = useRef(0);
  const sequenceEdited = useRef(false);
  const extension = file ? extensionOf(file.name) : '';
  const prefix = fields.slice(0, -1).map((field) => values[field.key]?.trim() ?? '').join('-');
  const sequence = values[fields[6]?.key] ?? '';
  const resultingFileName = `${prefix}-${sequence.trim()}${extension ? `.${extension}` : ''}`;

  useEffect(() => {
    if (!file) return;
    const defaults = Object.fromEntries(inputFields.map((field) => [field.key, field.defaultValue ?? '']));
    const segments = baseNameOf(file.name).split('-');
    if (segments.length === inputFields.length) {
      inputFields.forEach((field, index) => {
        const segment = segments[index];
        defaults[field.key] = field.uppercase ? segment.toUpperCase() : segment;
      });
    }
    setValues(defaults);
    sequenceEdited.current = false;
    setSequenceError(null);
  }, [file, inputFields]);

  useEffect(() => {
    const requestId = ++sequenceRequest.current;
    if (!file || !workspaceId || !prefix || !extension) return;
    const timer = window.setTimeout(() => {
      setIsAutoDetecting(true);
      setSequenceError(null);
      api.get(`/files/workspace/${workspaceId}/next-sequence`, {
        params: { folderId: folderId ?? undefined, prefix, extension },
      }).then((response) => {
        if (sequenceRequest.current !== requestId) return;
        const payload = response.data?.data ?? response.data;
        if (payload?.nextSequence && !sequenceEdited.current) {
          setValues((current) => ({ ...current, [inputFields[6].key]: String(payload.nextSequence) }));
        }
      }).catch(() => {
        if (sequenceRequest.current === requestId) setSequenceError('unavailable');
      }).finally(() => {
        if (sequenceRequest.current === requestId) setIsAutoDetecting(false);
      });
    }, 350);
    return () => {
      window.clearTimeout(timer);
      if (sequenceRequest.current === requestId) sequenceRequest.current += 1;
    };
  }, [file, workspaceId, folderId, prefix, extension, inputFields]);

  const handleApply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) return;
    const renamed = new File([file], resultingFileName, {
      type: file.type || 'application/octet-stream',
      lastModified: file.lastModified,
    });
    onApply(renamed);
  };

  return (
    <Dialog.Root open={Boolean(file)} onOpenChange={(open) => !open && onCancel()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-slate-950/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[71] max-h-[min(90dvh,760px)] w-[min(720px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white shadow-2xl focus:outline-none">
          <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
            <Dialog.Title className="text-base font-semibold text-slate-900">{t(locale, 'presetUi.namingTitle')}</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-slate-500">
              {t(locale, 'presetUi.namingHint')}
            </Dialog.Description>
            <p className="mt-3 break-all rounded-md bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700">
              {t(locale, 'presetUi.originalFile', file?.name ?? '')}
            </p>
          </div>

          <form onSubmit={handleApply} className="space-y-5 px-5 py-5 sm:px-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {fields.slice(0, 6).map((field, index) => (
                <label key={field.key} className="block min-w-0">
                  <span className="text-xs font-semibold text-slate-700">{index + 1}. {field.label}</span>
                  <input
                    autoFocus={index === 0}
                    type="text"
                    value={values[field.key] ?? ''}
                    onChange={(event) => {
                      const nextValue = field.uppercase ? event.target.value.toUpperCase() : event.target.value;
                      setValues((current) => ({ ...current, [field.key]: nextValue }));
                    }}
                    required
                    spellCheck={false}
                    className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 font-mono text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
                  />
                </label>
              ))}
            </div>

            <label className="block">
              <span className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-700">
                <span>7. {fields[6]?.label ?? t(locale, 'presetUi.sequence')}</span>
                <span role="status" aria-live="polite" className="font-normal text-slate-500">
                  {isAutoDetecting ? t(locale, 'presetUi.scanningFolder') : ''}
                </span>
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={sequence}
                onChange={(event) => {
                  sequenceEdited.current = true;
                  setValues((current) => ({ ...current, [fields[6].key]: event.target.value }));
                }}
                required
                spellCheck={false}
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 font-mono text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
              />
            </label>
            {sequenceError && <p className="text-sm text-amber-800" role="status">{t(locale, 'presetUi.sequenceUnavailable')}</p>}

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <span className="block text-xs font-semibold text-slate-500">{t(locale, 'presetUi.namePreview')}</span>
              <p className="mt-1 break-all font-mono text-sm font-semibold text-slate-900">{resultingFileName}</p>
              {rule?.message && <p className="mt-2 text-xs leading-5 text-slate-600">{rule.message}</p>}
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
              <button type="button" onClick={onCancel} className="dms-button-secondary min-h-11">{t(locale, 'presetUi.cancelFile')}</button>
              <button type="submit" className="dms-button-primary min-h-11">{t(locale, 'presetUi.nameAndUpload')}</button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
