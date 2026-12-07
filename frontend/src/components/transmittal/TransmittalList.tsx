import { cdeValueLabel } from '../../lib/cdeLabels';
import { useCallback, useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { api } from '../../lib/api';
import { t, formatDateTime } from '../../lib/i18n';
import type { SupportedLocale } from '../../lib/i18n';
import { unwrapListPayload } from '../../lib/pagination';
import {
  AlertTriangleIcon,
  InboxIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
} from '../icons';
import type { Transmittal } from '../../lib/types';

const STATUS_OPTIONS = [
  { value: 'all', labelKey: 'transmittal.allStatuses' } as const,
  { value: 'draft', labelKey: 'transmittal.statusDraft' } as const,
  { value: 'pending_submission', labelKey: 'transmittal.statusPendingSubmission' } as const,
  { value: 'submitted', labelKey: 'transmittal.statusSubmitted' } as const,
  { value: 'sent', labelKey: 'transmittal.statusSent' } as const,
  { value: 'delivered', labelKey: 'transmittal.statusDelivered' } as const,
  { value: 'acknowledged', labelKey: 'transmittal.statusAcknowledged' } as const,
  { value: 'under_review', labelKey: 'transmittal.statusUnderReview' } as const,
  { value: 'partially_responded', labelKey: 'transmittal.statusPartiallyResponded' } as const,
  { value: 'responded', labelKey: 'transmittal.statusResponded' } as const,
  { value: 'revision_required', labelKey: 'transmittal.statusRevisionRequired' } as const,
  { value: 'resubmitted', labelKey: 'transmittal.statusResubmitted' } as const,
  { value: 'approved', labelKey: 'transmittal.statusApproved' } as const,
  { value: 'rejected', labelKey: 'transmittal.statusRejected' } as const,
  { value: 'closed', labelKey: 'transmittal.statusClosed' } as const,
  { value: 'cancelled', labelKey: 'transmittal.statusCancelled' } as const,
  { value: 'recalled', labelKey: 'transmittal.statusRecalled' } as const,
  { value: 'superseded', labelKey: 'transmittal.statusSuperseded' } as const,
  { value: 'overdue', labelKey: 'transmittal.statusOverdue' } as const,
];

const TYPE_OPTIONS = [
  { value: 'all', labelKey: 'transmittal.allTypes' } as const,
  { value: 'document_transmittal', labelKey: 'transmittal.typeDocumentTransmittal' } as const,
  { value: 'shop_drawing', labelKey: 'transmittal.typeShopDrawing' } as const,
  { value: 'material_submittal', labelKey: 'transmittal.typeMaterialSubmittal' } as const,
  { value: 'rfi', labelKey: 'transmittal.typeRfi' } as const,
];


function statusTone(status: string): string {
  if (['approved', 'closed'].includes(status))
    return 'bg-emerald-50 text-emerald-700 ring-emerald-100';
  if (['rejected', 'cancelled', 'recalled'].includes(status))
    return 'bg-red-50 text-red-700 ring-red-100';
  if (['under_review', 'partially_responded', 'revision_required'].includes(status))
    return 'bg-amber-50 text-amber-700 ring-amber-100';
  if (status === 'sent' || status === 'delivered') return 'bg-blue-50 text-blue-700 ring-blue-100';
  if (status === 'overdue') return 'bg-red-50 text-red-700 ring-red-100';
  if (['responded', 'acknowledged'].includes(status)) return 'bg-emerald-50 text-emerald-700 ring-emerald-100';
  return 'bg-slate-50 text-slate-700 ring-slate-200';
}

function isDueSoon(dueDate: string | null): boolean {
  if (!dueDate) return false;
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return false;
  const now = Date.now();
  return due.getTime() > now && due.getTime() - now < 2 * 24 * 60 * 60 * 1000;
}

function isOverdue(dueDate: string | null): boolean {
  if (!dueDate) return false;
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() < Date.now();
}

function StatusBadge({ status, locale }: { status: string; locale: SupportedLocale }): JSX.Element {
  const key = STATUS_OPTIONS.find((o) => o.value === status)?.labelKey;
  return (
    <span className={clsx('shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ring-1', statusTone(status))}>
      {key ? t(locale, key) : cdeValueLabel(locale, status)}
    </span>
  );
}

export function TransmittalList({
  workspaceId,
  locale,
  timeZone,
  onSelect,
  onCreateNew,
}: {
  workspaceId: string;
  locale: SupportedLocale;
  timeZone: string;
  onSelect: (id: string) => void;
  onCreateNew: () => void;
}): JSX.Element {
  const [items, setItems] = useState<Transmittal[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [disciplineFilter, setDisciplineFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limit = 20;

  const load = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string | number> = {
        workspaceId,
        limit,
        page,
      };
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'all') params.status = statusFilter;
      if (typeFilter !== 'all') params.type = typeFilter;
      if (disciplineFilter.trim()) params.discipline = disciplineFilter.trim();

      const res = await api.get('/transmittals', { params });
      const payload = res.data?.data ?? res.data;
      const list = Array.isArray(payload) ? payload : unwrapListPayload<Transmittal>(payload);
      setItems(list);
      setTotal(typeof (payload as Record<string, unknown>).total === 'number' ? (payload as Record<string, unknown>).total as number : list.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'transmittal.loadError'));
    } finally {
      setLoading(false);
    }
  }, [workspaceId, page, search, statusFilter, typeFilter, disciplineFilter, locale]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 bg-white px-4 py-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <label className="relative block min-w-0 flex-1">
            <SearchIcon size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.currentTarget.value); setPage(1); }}
              className="dms-focus h-10 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400"
              placeholder={t(locale, 'transmittal.search')}
              aria-label={t(locale, 'transmittal.search')}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.currentTarget.value); setPage(1); }}
              className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"
              aria-label={t(locale, 'transmittal.filterStatus')}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{t(locale, opt.labelKey)}</option>
              ))}
            </select>
            <select
              value={typeFilter}
              onChange={(e) => { setTypeFilter(e.currentTarget.value); setPage(1); }}
              className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"
              aria-label={t(locale, 'transmittal.filterType')}
            >
              {TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{t(locale, opt.labelKey)}</option>
              ))}
            </select>
            <input
              value={disciplineFilter}
              onChange={(e) => { setDisciplineFilter(e.currentTarget.value); setPage(1); }}
              className="dms-focus h-10 w-40 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800 placeholder:text-slate-400"
              placeholder={t(locale, 'transmittal.discipline')}
              aria-label={t(locale, 'transmittal.filterDiscipline')}
            />
            <button
              type="button"
              className="dms-button-secondary h-10"
              onClick={() => load()}
            >
              <RefreshIcon size={14} />
              {t(locale, 'common.refresh')}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="m-4 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangleIcon size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">{t(locale, 'transmittal.loadError')}</p>
            <p className="mt-0.5 text-red-600">{error}</p>
          </div>
        </div>
      )}

      {loading && !error && (
        <div className="space-y-3 p-4" role="status">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="dms-skeleton h-16 w-full rounded-lg" />
          ))}
        </div>
      )}

      {!loading && !error && (
        <div className="min-h-0 flex-1 overflow-auto p-4">
          {items.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-slate-50 text-slate-400">
                <InboxIcon size={20} />
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-900">{t(locale, 'transmittal.noTransmittals')}</p>
              <p className="mt-1 text-sm text-slate-500">{t(locale, 'cde.createANewTransmittalToGetStarted')}</p>
              <button type="button" className="dms-button-primary mt-4" onClick={onCreateNew}>
                <PlusIcon size={14} />
                {t(locale, 'transmittal.create')}
              </button>
            </div>
          ) : (
            <>
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50">
                    <tr>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'transmittal.number')}</th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'transmittal.subject')}</th>
                      <th className="hidden px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 md:table-cell">{t(locale, 'transmittal.type')}</th>
                      <th className="hidden px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 lg:table-cell">{t(locale, 'transmittal.sender')}</th>
                      <th className="hidden px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 lg:table-cell">{t(locale, 'transmittal.recipient')}</th>
                      <th className="hidden px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 sm:table-cell">{t(locale, 'transmittal.documents')}</th>
                      <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'transmittal.status')}</th>
                      <th className="hidden px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 xl:table-cell">{t(locale, 'transmittal.dueDate')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item) => {
                      const typeKey = TYPE_OPTIONS.find((o) => o.value === item.type)?.labelKey;
                      const overdue = isOverdue(item.responseDueDate);
                      const due = isDueSoon(item.responseDueDate);
                      return (
                        <tr
                          key={item.id}
                          className="cursor-pointer transition-colors hover:bg-sky-50/50"
                          onClick={() => onSelect(item.id)}
                          tabIndex={0}
                          role="button"
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onSelect(item.id); }}
                        >
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-sky-700">{item.transmittalNumber}</td>
                          <td className="max-w-[200px] truncate px-4 py-3 font-medium text-slate-900">{item.title}</td>
                          <td className="hidden px-4 py-3 text-xs text-slate-600 md:table-cell">{typeKey ? t(locale, typeKey) : cdeValueLabel(locale, item.type)}</td>
                          <td className="hidden max-w-[140px] truncate px-4 py-3 text-xs text-slate-600 lg:table-cell">{item.senderOrgName}</td>
                          <td className="hidden max-w-[140px] truncate px-4 py-3 text-xs text-slate-600 lg:table-cell">{item.recipientOrgName}</td>
                          <td className="hidden px-4 py-3 text-center text-xs font-semibold text-slate-600 sm:table-cell">{item.documentCount}</td>
                          <td className="px-4 py-3"><StatusBadge status={item.status} locale={locale} /></td>
                          <td className="hidden px-4 py-3 xl:table-cell">
                            <span className={clsx(
                              'text-xs font-medium',
                              overdue && 'text-red-600',
                              !overdue && due && 'text-amber-600',
                              !overdue && !due && 'text-slate-500',
                            )}>
                              {item.responseDueDate ? formatDateTime(item.responseDueDate, locale, timeZone) : '-'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="mt-4 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    className="dms-button-secondary h-9 px-3 text-xs"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    {t(locale, 'cde.previous')}
                  </button>
                  <span className="px-3 text-sm font-medium text-slate-600">
                    {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    className="dms-button-secondary h-9 px-3 text-xs"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    {t(locale, 'cde.next')}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
