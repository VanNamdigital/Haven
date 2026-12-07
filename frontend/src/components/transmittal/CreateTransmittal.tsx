import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { t } from '../../lib/i18n';
import type { SupportedLocale } from '../../lib/i18n';
import { unwrapListPayload } from '../../lib/pagination';
import { useDialog, useToast } from '../AppFeedback';
import {
  CheckIcon,
} from '../icons';
import type { FileItem, WorkspaceMember } from '../../lib/types';
import { TransmittalForm } from './TransmittalForm';
import type { FormData } from './TransmittalForm';
import { DocumentSelector } from './DocumentSelector';
import type { DocumentDraft } from './DocumentSelector';
import { RecipientSelector } from './RecipientSelector';
import type { RecipientDraft } from './RecipientSelector';

export type { FormData, DocumentDraft, RecipientDraft };

export function CreateTransmittal({
  workspaceId,
  locale,
  members,
  loading: submitting,
  onSubmit,
}: {
  workspaceId: string;
  locale: SupportedLocale;
  members: WorkspaceMember[];
  loading: boolean;
  onSubmit: (form: FormData, documents: DocumentDraft[], recipients: RecipientDraft[]) => Promise<void>;
}): JSX.Element {
  const { showToast } = useToast();
  const dialog = useDialog();
  const [form, setForm] = useState<FormData>({
    title: '',
    type: 'document_transmittal',
    purpose: 'for_review',
    priority: 'normal',
    description: '',
    senderOrg: '',
    recipientOrg: '',
    responseDueDate: '',
    discipline: '',
    referenceNumber: '',
    contractPackage: '',
    tags: '',
    confidentiality: 'internal',
  });

  const [documents, setDocuments] = useState<DocumentDraft[]>([]);
  const [recipients, setRecipients] = useState<RecipientDraft[]>([]);
  const [fileOptions, setFileOptions] = useState<FileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!workspaceId) return;
    setLoadingFiles(true);
    api
      .get('/search', { params: { workspaceId, limit: 200 } })
      .then((res) => setFileOptions(unwrapListPayload<FileItem>(res.data)))
      .catch((err) => {
        showToast({
          tone: 'error',
          title: t(locale, 'transmittal.loadError'),
          message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
        });
      })
      .finally(() => setLoadingFiles(false));
  }, [workspaceId, locale, showToast]);

  const updateForm = (field: keyof FormData, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setValidationErrors((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const addDocument = () => {
    setDocuments((prev) => [
      ...prev,
      {
        localId: crypto.randomUUID(),
        fileId: fileOptions[0]?.id ?? '',
        fileName: fileOptions[0]?.name ?? '',
        fileExtension: fileOptions[0]?.extension ?? '',
        fileMimeType: fileOptions[0]?.mimeType ?? '',
        fileSizeBytes: fileOptions[0]?.sizeBytes ?? '0',
        documentCode: '',
        revision: '1',
        purposeOfIssue: '',
        requiredResponse: 'none',
        reviewerId: '',
        reviewDueDate: '',
      },
    ]);
  };

  const updateDocument = (localId: string, patch: Partial<DocumentDraft>) => {
    setDocuments((prev) =>
      prev.map((doc) => {
        if (doc.localId !== localId) return doc;
        if ('fileId' in patch) {
          const selectedFile = fileOptions.find((f) => f.id === patch.fileId);
          if (selectedFile) {
            return {
              ...doc,
              ...patch,
              fileName: selectedFile.name,
              fileExtension: selectedFile.extension,
              fileMimeType: selectedFile.mimeType,
              fileSizeBytes: selectedFile.sizeBytes,
            };
          }
        }
        return { ...doc, ...patch };
      }),
    );
  };

  const removeDocument = async (localId: string) => {
    const confirmed = await dialog.confirm({
      title: t(locale, 'transmittal.removeDocument'),
      description: t(locale, 'transmittal.confirmRemoveDocument'),
      confirmLabel: t(locale, 'transmittal.delete'),
      destructive: true,
    });
    if (!confirmed) return;
    setDocuments((prev) => prev.filter((doc) => doc.localId !== localId));
  };

  const addRecipient = () => {
    setRecipients((prev) => [
      ...prev,
      {
        localId: crypto.randomUUID(),
        recipientType: 'user',
        userId: members[0]?.userId ?? '',
        userName: members[0]?.user?.name ?? '',
        userEmail: members[0]?.user?.email ?? '',
        orgName: '',
        orgEmail: '',
        role: 'to',
        isPrimary: prev.length === 0,
      },
    ]);
  };

  const updateRecipient = (localId: string, patch: Partial<RecipientDraft>) => {
    setRecipients((prev) =>
      prev.map((rec) => {
        if (rec.localId !== localId) return rec;
        if ('userId' in patch && patch.recipientType === 'user') {
          const selected = members.find((m) => m.userId === patch.userId);
          if (selected) {
            return {
              ...rec,
              ...patch,
              userName: selected.user?.name ?? '',
              userEmail: selected.user?.email ?? '',
            };
          }
        }
        return { ...rec, ...patch };
      }),
    );
  };

  const removeRecipient = async (localId: string) => {
    const confirmed = await dialog.confirm({
      title: t(locale, 'transmittal.removeRecipient'),
      description: t(locale, 'transmittal.confirmRemoveRecipient'),
      confirmLabel: t(locale, 'transmittal.delete'),
      destructive: true,
    });
    if (!confirmed) return;
    setRecipients((prev) => prev.filter((rec) => rec.localId !== localId));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const errors: Record<string, string> = {};

    if (documents.length === 0) {
      errors._noDocuments = t(locale, 'transmittal.noDocuments');
    }
    if (recipients.length === 0) {
      errors._noRecipients = t(locale, 'transmittal.noRecipients');
    }

    for (const rec of recipients) {
      if (rec.recipientType === 'organization' && rec.orgEmail.trim()) {
        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailPattern.test(rec.orgEmail.trim())) {
          errors._invalidEmail = t(locale, 'transmittal.invalidEmail');
          break;
        }
      }
    }

    if (form.responseDueDate) {
      const dueDate = new Date(form.responseDueDate);
      if (!Number.isNaN(dueDate.getTime()) && dueDate <= new Date()) {
        errors._pastDueDate = t(locale, 'transmittal.dueDatePast');
      }
    }

    for (const doc of documents) {
      if (doc.reviewerId && (!doc.requiredResponse || doc.requiredResponse === 'none')) {
        errors._reviewerNeedsResponse = t(locale, 'transmittal.reviewerNeedsResponse');
        break;
      }
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    setValidationErrors({});
    onSubmit(form, documents, recipients);
  };

  const containerClass = 'min-h-0 flex-1 overflow-auto p-4';

  return (
    <form onSubmit={handleSubmit} className={containerClass}>
      <div className="mx-auto max-w-4xl space-y-6">
        <TransmittalForm form={form} locale={locale} onChange={updateForm} />

        <DocumentSelector
          documents={documents}
          locale={locale}
          fileOptions={fileOptions}
          loadingFiles={loadingFiles}
          members={members}
          onAdd={addDocument}
          onUpdate={updateDocument}
          onRemove={removeDocument}
        />

        <RecipientSelector
          recipients={recipients}
          locale={locale}
          members={members}
          onAdd={addRecipient}
          onUpdate={updateRecipient}
          onRemove={removeRecipient}
        />

        <div className="flex flex-col gap-3 pb-8">
          {Object.keys(validationErrors).length > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <p className="font-semibold">{t(locale, 'transmittal.validationErrors')}</p>
              <ul className="mt-1 list-inside list-disc space-y-1">
                {Object.values(validationErrors).map((msg, i) => (
                  <li key={i}>{msg}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex justify-end gap-3">
            <button type="submit" disabled={submitting} className="dms-button-primary">
              <CheckIcon size={14} />
              {submitting ? t(locale, 'common.loading') : t(locale, 'transmittal.submit')}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
