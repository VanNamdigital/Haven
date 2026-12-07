import { t } from '../../lib/i18n';
import type { SupportedLocale } from '../../lib/i18n';
import {
  PlusIcon,
  XIcon,
} from '../icons';
import type { FileItem, WorkspaceMember } from '../../lib/types';

export interface DocumentDraft {
  localId: string;
  fileId: string;
  fileName: string;
  fileExtension: string;
  fileMimeType: string;
  fileSizeBytes: string;
  documentCode: string;
  revision: string;
  purposeOfIssue: string;
  requiredResponse: string;
  reviewerId: string;
  reviewDueDate: string;
}

const RESPONSE_OPTIONS = [
  { value: 'none', labelKey: 'transmittal.responseNone' } as const,
  { value: 'review_required', labelKey: 'transmittal.responseReviewRequired' } as const,
  { value: 'approval_required', labelKey: 'transmittal.responseApprovalRequired' } as const,
];

function formatBytes(value: string | number | null | undefined): string {
  const bytes = Number(value ?? 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let i = 0;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i += 1;
  }
  return `${size.toFixed(size >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function DocumentSelector({
  documents,
  locale,
  fileOptions,
  loadingFiles,
  members,
  onAdd,
  onUpdate,
  onRemove,
}: {
  documents: DocumentDraft[];
  locale: SupportedLocale;
  fileOptions: FileItem[];
  loadingFiles: boolean;
  members: WorkspaceMember[];
  onAdd: () => void;
  onUpdate: (localId: string, patch: Partial<DocumentDraft>) => void;
  onRemove: (localId: string) => void;
}): JSX.Element {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-950">{t(locale, 'transmittal.documents')}</h3>
          <p className="mt-1 text-sm text-slate-500">{t(locale, 'transmittal.addDocumentsHint')}</p>
        </div>
        <button type="button" className="dms-button-secondary" onClick={onAdd}>
          <PlusIcon size={14} />
          {t(locale, 'transmittal.addDocument')}
        </button>
      </div>
      <div className="mt-4 space-y-3">
        {documents.map((doc) => (
          <div key={doc.localId} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <label className="block">
                  <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.selectFile')}</span>
                  <select
                    value={doc.fileId}
                    onChange={(e) => onUpdate(doc.localId, { fileId: e.currentTarget.value })}
                    disabled={loadingFiles}
                    className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {fileOptions.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({formatBytes(f.sizeBytes)})
                      </option>
                    ))}
                    {fileOptions.length === 0 && <option value="">{t(locale, 'transmittal.noFilesAvailable')}</option>}
                  </select>
                </label>
                {doc.fileName && (
                  <p className="mt-1 text-xs text-slate-500">
                    {t(locale, 'transmittal.selectedFile')}: {doc.fileName} ({formatBytes(doc.fileSizeBytes)})
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onRemove(doc.localId)}
                className="dms-focus rounded-md p-1 text-slate-400 hover:text-red-600"
              >
                <XIcon size={16} />
              </button>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <label className="block">
                <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.documentCode')}</span>
                <input
                  value={doc.documentCode}
                  onChange={(e) => onUpdate(doc.localId, { documentCode: e.currentTarget.value })}
                  className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.revision')}</span>
                <input
                  value={doc.revision}
                  onChange={(e) => onUpdate(doc.localId, { revision: e.currentTarget.value })}
                  className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.requiredResponse')}</span>
                <select
                  value={doc.requiredResponse}
                  onChange={(e) => onUpdate(doc.localId, { requiredResponse: e.currentTarget.value })}
                  className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  {RESPONSE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{t(locale, opt.labelKey)}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.purposeOfIssue')}</span>
                <input
                  value={doc.purposeOfIssue}
                  onChange={(e) => onUpdate(doc.localId, { purposeOfIssue: e.currentTarget.value })}
                  className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.reviewer')}</span>
                <select
                  value={doc.reviewerId}
                  onChange={(e) => onUpdate(doc.localId, { reviewerId: e.currentTarget.value })}
                  className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">{t(locale, 'transmittal.responseNone')}</option>
                  {members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.user?.name ?? m.user?.email ?? m.userId}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.reviewDueDate')}</span>
                <input
                  type="date"
                  value={doc.reviewDueDate}
                  onChange={(e) => onUpdate(doc.localId, { reviewDueDate: e.currentTarget.value })}
                  className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
          </div>
        ))}
        {documents.length === 0 && (
          <p className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-center text-sm text-slate-500">
            {t(locale, 'transmittal.noDocuments')}
          </p>
        )}
      </div>
    </section>
  );
}
