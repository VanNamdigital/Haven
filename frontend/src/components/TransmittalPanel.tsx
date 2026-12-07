import { useCallback, useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import type { SupportedLocale } from '../lib/i18n';
import { unwrapPayload } from '../AppShared';
import { useToast } from './AppFeedback';
import {
  FileIcon,
  InboxIcon,
  PlusIcon,
  ShieldIcon,
} from './icons';
import { TransmittalList } from './transmittal/TransmittalList';
import { CreateTransmittal } from './transmittal/CreateTransmittal';
import type { FormData, DocumentDraft, RecipientDraft } from './transmittal/CreateTransmittal';
import { TransmittalDetail } from './transmittal/TransmittalDetail';
import { ReviewInbox } from './transmittal/ReviewInbox';
import type {
  Transmittal,
  WorkspaceMember,
} from '../lib/types';

type TabId = 'list' | 'reviews' | 'approvals' | 'create' | 'detail';

export function TransmittalPanel({
  workspaceId,
  locale,
  timeZone,
}: {
  workspaceId: string | null;
  locale: SupportedLocale;
  timeZone: string;
}): JSX.Element {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<TabId>('list');
  const [selectedTransmittalId, setSelectedTransmittalId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [renderedTabs, setRenderedTabs] = useState<Set<TabId>>(new Set(['list']));

  const tabLabels: Record<TabId, string> = {
    list: t(locale, 'transmittal.list'),
    reviews: t(locale, 'transmittal.myReviews'),
    approvals: t(locale, 'transmittal.myApprovals'),
    create: t(locale, 'transmittal.create'),
    detail: t(locale, 'transmittal.detail'),
  };

  useEffect(() => {
    if (!workspaceId) return;
    api
      .get(`/workspaces/${workspaceId}/members`)
      .then((res) => setMembers(unwrapPayload<WorkspaceMember[]>(res.data)))
      .catch((err) => {
        showToast({
          tone: 'error',
          title: t(locale, 'transmittal.loadError'),
          message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
        });
      });
  }, [workspaceId]);

  useEffect(() => {
    setRenderedTabs((prev) => new Set([...prev, activeTab]));
  }, [activeTab]);

  const navigateToDetail = useCallback((id: string) => {
    setSelectedTransmittalId(id);
    setActiveTab('detail');
  }, []);

  const navigateToList = useCallback(() => {
    setSelectedTransmittalId(null);
    setActiveTab('list');
  }, []);

  const handleCreate = useCallback(
    async (form: FormData, documents: DocumentDraft[], recipients: RecipientDraft[]) => {
      if (!workspaceId) return;
      setLoading(true);
      try {
        const payload = {
          workspaceId,
          title: form.title.trim(),
          type: form.type || 'document_transmittal',
          purpose: form.purpose || 'for_review',
          priority: form.priority || 'normal',
          description: form.description.trim(),
          senderOrg: form.senderOrg.trim(),
          recipientOrg: form.recipientOrg.trim(),
          responseDueDate: form.responseDueDate || undefined,
          discipline: form.discipline.trim() || undefined,
          referenceNumber: form.referenceNumber.trim() || undefined,
          contractPackage: form.contractPackage.trim() || undefined,
          tags: form.tags
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          confidentiality: form.confidentiality || 'internal',
          documents: documents.map((doc) => ({
            fileId: doc.fileId,
            documentCode: doc.documentCode.trim() || undefined,
            purposeOfIssue: doc.purposeOfIssue.trim() || undefined,
            requiredResponse: doc.requiredResponse === 'none' && !doc.reviewerId ? 'no_response' : (doc.requiredResponse === 'none' ? 'for_information' : doc.requiredResponse),
            reviewerId: doc.reviewerId || undefined,
            reviewDueDate: doc.reviewDueDate || undefined,
          })),
          recipients: recipients.map((rec) => ({
            recipientType: rec.recipientType || 'to_user',
            recipientUserId: rec.userId || undefined,
            recipientOrgName: rec.orgName.trim() || undefined,
            recipientEmail: rec.orgEmail.trim() || undefined,
            isPrimary: rec.isPrimary,
          })),
        };

        const res = await api.post('/transmittals', payload);
        const transmittal = unwrapPayload<Transmittal>(res.data);
        showToast({ tone: 'success', title: t(locale, 'transmittal.createTransmittal'), message: transmittal.transmittalNumber });
        navigateToDetail(transmittal.id);
      } catch (err) {
        showToast({
          tone: 'error',
          title: t(locale, 'transmittal.createFailed'),
          message: err instanceof Error ? err.message : t(locale, 'transmittal.loadError'),
        });
      } finally {
        setLoading(false);
      }
    },
    [workspaceId, locale, showToast, navigateToDetail],
  );

  if (!workspaceId) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-center m-4">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-slate-50 text-slate-400">
            <InboxIcon size={20} />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900">{t(locale, 'transmittal.noWorkspaceSelected')}</p>
          <p className="mt-1 text-sm text-slate-500">{t(locale, 'transmittal.selectWorkspaceHint')}</p>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: TabId; icon: React.FC<{ size?: number; className?: string }> }> = [
    { id: 'list', icon: FileIcon },
    { id: 'reviews', icon: InboxIcon },
    { id: 'approvals', icon: ShieldIcon },
    { id: 'create', icon: PlusIcon },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="dms-panel-muted flex flex-wrap gap-2 p-2" role="tablist">
        {tabs.map((tabDef) => {
          const TabIcon = tabDef.icon;
          return (
            <button
              key={tabDef.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tabDef.id}
              className={clsx(
                'dms-focus rounded-md px-3 py-2 text-sm font-semibold transition-colors',
                activeTab === tabDef.id
                  ? 'bg-white text-sky-800 shadow-sm ring-1 ring-slate-200'
                  : 'text-slate-600 hover:bg-white/70',
              )}
              onClick={() => {
                if (tabDef.id === 'list') navigateToList();
                else setActiveTab(tabDef.id);
              }}
            >
              <TabIcon size={14} className="mr-1.5 inline-block" />
              {tabLabels[tabDef.id]}
            </button>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {renderedTabs.has('list') && (
          <div className={clsx(activeTab === 'list' ? '' : 'hidden')}>
            <TransmittalList
              workspaceId={workspaceId}
              locale={locale}
              timeZone={timeZone}
              onSelect={navigateToDetail}
              onCreateNew={() => setActiveTab('create')}
            />
          </div>
        )}

        {renderedTabs.has('reviews') && (
          <div className={clsx(activeTab === 'reviews' ? '' : 'hidden')}>
            <ReviewInbox
              workspaceId={workspaceId}
              locale={locale}
              timeZone={timeZone}
              mode="reviews"
            />
          </div>
        )}

        {renderedTabs.has('approvals') && (
          <div className={clsx(activeTab === 'approvals' ? '' : 'hidden')}>
            <ReviewInbox
              workspaceId={workspaceId}
              locale={locale}
              timeZone={timeZone}
              mode="approvals"
            />
          </div>
        )}

        {renderedTabs.has('create') && (
          <div className={clsx(activeTab === 'create' ? '' : 'hidden')}>
            <CreateTransmittal
              workspaceId={workspaceId}
              locale={locale}
              members={members}
              loading={loading}
              onSubmit={handleCreate}
            />
          </div>
        )}

        {renderedTabs.has('detail') && selectedTransmittalId && (
          <div className={clsx(activeTab === 'detail' ? '' : 'hidden')}>
            <TransmittalDetail
              workspaceId={workspaceId}
              transmittalId={selectedTransmittalId}
              locale={locale}
              timeZone={timeZone}
              onBack={navigateToList}
            />
          </div>
        )}
      </div>
    </div>
  );
}
