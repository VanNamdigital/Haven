import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatErrorMessage, useI18n } from '../../lib/i18n';
import { useDialog } from '../../components/AppFeedback';
import type { WorkspaceMember } from '../../lib/types';
import { useWorkspacePreset } from './usePresetApi';
import { ProjectDirectoryPanel, type ProjectDirectory } from './ProjectDirectoryPanel';
import { CdeWorkflowGuide } from './CdeWorkflowGuide';
import { clsx } from 'clsx';
import { useCapabilityContext } from '../../capabilities/CapabilityContext';
import { isCapabilityWritable } from '../../capabilities/capabilityTypes';
import {
  DownloadIcon,
  RefreshIcon,
  PlusIcon,
  SearchIcon,
  FolderIcon,
  CheckIcon,
  ClockIcon,
  InboxIcon,
} from '../../components/icons';

type Criterion = { key: string; description: string; required: boolean };
type Requirement = { id: string; code: string; title: string; kind: string; criteria: Criterion[] };
type Deliverable = {
  id: string;
  code: string;
  title: string;
  taskTeam: string;
  contractPackage: string;
  milestone: string;
  plannedAt: string;
  baselineAt: string;
  status: string;
  responsibleUserId: string;
  requirementId: string | null;
  lockVersion: number;
  history: Array<{ action?: string; at?: string; reason?: string }>;
};
type Handover = {
  id: string;
  code: string;
  title: string;
  manifestHash: string;
  recipientIds: string[];
  receipts: Array<{ actorId: string; decision: string }>;
};
type Overview = {
  actorId: string;
  permissions: {
    plan: boolean;
    requirements: boolean;
    approve: boolean;
    share: boolean;
    edit: boolean;
  };
  requirements: Requirement[];
  deliverables: Deliverable[];
  packages: Handover[];
  releases: Array<{ id: string; fileName: string; state: string }>;
  dashboard: {
    total: number;
    accepted: number;
    submitted: number;
    overdue: number;
    taskTeams: Array<{ taskTeam: string; total: number; accepted: number; overdue: number }>;
  };
};

function downloadJson(value: unknown, fileName: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function InformationManagementPanel({ workspaceId }: { workspaceId: string }) {
  const { preset } = useWorkspacePreset(workspaceId);
  const capabilityContext = useCapabilityContext();
  const readOnly =
    capabilityContext.workspaceId !== workspaceId ||
    !isCapabilityWritable(capabilityContext.capabilities, 'workflow');
  return preset?.informationManagement?.enabled && preset.informationManagement.deliveryPlanning ? (
    <InformationManagementContent key={workspaceId} workspaceId={workspaceId} readOnly={readOnly} />
  ) : null;
}

function InformationManagementContent({
  workspaceId,
  readOnly,
}: {
  workspaceId: string;
  readOnly: boolean;
}) {
  const dialog = useDialog();
  const [data, setData] = useState<Overview | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [team, setTeam] = useState('');
  const [tab, setTab] = useState<'plan' | 'requirements' | 'handovers'>('plan');
  const [search, setSearch] = useState('');
  const { locale, t } = useI18n();
  const [directory, setDirectory] = useState<ProjectDirectory>({
    organizations: [],
    teams: [],
    canManage: false,
  });
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [recipients, setRecipients] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const base = `/workspaces/${workspaceId}/information-management`;
  const permissions =
    readOnly || !data
      ? { plan: false, requirements: false, approve: false, share: false, edit: false }
      : data.permissions;
  const load = useCallback(async () => {
    const [overview, memberResponse, directoryResponse] = await Promise.all([
      api.get(base),
      api.get(`/workspaces/${workspaceId}/members`).catch(() => ({ data: [] })),
      api.get(`${base}/directory`),
    ]);
    setData(overview.data as Overview);
    setDirectory(directoryResponse.data as ProjectDirectory);
    const payload = memberResponse.data;
    setMembers(Array.isArray(payload) ? payload : (payload.items ?? payload.data ?? []));
  }, [base, workspaceId]);
  useEffect(() => {
    let active = true;
    load().catch((err) => {
      if (active) setError(err.message);
    });
    return () => {
      active = false;
    };
  }, [load]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      await load();
    } catch (err) {
      setError(formatErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };
  const memberOptions = members.map((member) => ({
    value: member.userId,
    label: member.name ?? member.user?.name ?? member.email ?? member.user?.email ?? member.userId,
  }));
  const createRequirement = () =>
    run(async () => {
      const fields = await dialog.prompt({
        title: t('cdeFlow.informationRequirements'),
        fields: [
          { name: 'code', label: t('cdeFlow.requirementCode'), required: true },
          { name: 'title', label: t('cdeFlow.title'), required: true },
          {
            name: 'kind',
            label: t('cdeFlow.type'),
            type: 'select',
            options: ['OIR', 'AIR', 'PIR', 'EIR'].map((value) => ({ value, label: value })),
          },
          {
            name: 'criteria',
            label: t('cdeFlow.requiredCriteriaOnePerLine'),
            type: 'textarea',
            required: true,
          },
        ],
      });
      if (!fields) return;
      await api.post(`${base}/requirements`, {
        code: fields.code,
        title: fields.title,
        kind: fields.kind,
        criteria: fields.criteria
          .split('\n')
          .map((value) => value.trim())
          .filter(Boolean)
          .map((description, index) => ({
            key: `criterion_${index + 1}`,
            description,
            required: true,
          })),
      });
    });
  const createPlan = () =>
    run(async () => {
      const fields = await dialog.prompt({
        title: t('cdeFlow.addADeliverableToTidpMidp'),
        fields: [
          { name: 'code', label: t('cdeFlow.deliverableCode'), required: true },
          { name: 'title', label: t('cdeFlow.title'), required: true },
          directory.teams.length
            ? {
                name: 'taskTeam',
                label: t('cdeFlow.informationProductionTeam'),
                required: true,
                type: 'select' as const,
                options: directory.teams
                  .filter(
                    (row) =>
                      row.isActive &&
                      directory.organizations.some(
                        (org) => org.id === row.organizationId && org.isActive,
                      ),
                  )
                  .map((row) => ({ value: row.code, label: `${row.code} · ${row.name}` })),
              }
            : { name: 'taskTeam', label: t('cdeFlow.informationProductionTeam'), required: true },
          { name: 'contractPackage', label: t('cdeFlow.contractPackage'), required: true },
          {
            name: 'responsibleUserId',
            label: t('cdeFlow.responsiblePerson'),
            type: 'select',
            options: memberOptions,
            required: true,
          },
          { name: 'milestone', label: t('cdeFlow.deliveryMilestone'), required: true },
          { name: 'plannedAt', label: t('cdeFlow.deliveryDateYyyymmdd'), required: true },
          {
            name: 'requirementId',
            label: t('cdeFlow.informationRequirements'),
            type: 'select',
            options: [
              { value: '', label: t('cdeFlow.notLinked') },
              ...(data?.requirements ?? []).map((row) => ({
                value: row.id,
                label: `${row.code} · ${row.title}`,
              })),
            ],
          },
          {
            name: 'dependency',
            label: t('cdeFlow.prerequisiteDeliverable'),
            type: 'select',
            options: [
              { value: '', label: t('cdeFlow.none') },
              ...(data?.deliverables ?? []).map((row) => ({ value: row.id, label: row.code })),
            ],
          },
        ],
      });
      if (!fields) return;
      await api.post(`${base}/deliverables`, {
        ...fields,
        requirementId: fields.requirementId || undefined,
        dependencyIds: fields.dependency ? [fields.dependency] : [],
        dependency: undefined,
      });
    });
  const submit = (row: Deliverable) =>
    run(async () => {
      const fields = await dialog.prompt({
        title: t('cdeFlow.submit0', row.code),
        fields: [
          {
            name: 'releaseId',
            label: t('cdeFlow.release'),
            type: 'select',
            required: true,
            options: (data?.releases ?? [])
              .filter((item) => ['shared', 'published'].includes(item.state))
              .map((item) => ({ value: item.id, label: `${item.fileName} · ${item.state}` })),
          },
        ],
      });
      if (fields)
        await api.post(`${base}/deliverables/${row.id}/submit`, {
          releaseId: fields.releaseId,
          expectedVersion: row.lockVersion,
        });
    });
  const decide = (row: Deliverable, decision: 'ACCEPTED' | 'REJECTED') =>
    run(async () => {
      const requirement = data?.requirements.find((item) => item.id === row.requirementId);
      const fields = await dialog.prompt({
        title: t(
          'cdeFlow.01',
          decision === 'ACCEPTED'
            ? t('cdeFlow.acceptDeliverable')
            : t('cdeFlow.returnForCorrection'),
          row.code,
        ),
        fields: [
          { name: 'comment', label: t('cdeFlow.comment'), type: 'textarea', required: true },
          ...(decision === 'ACCEPTED'
            ? (requirement?.criteria ?? []).map((criterion, index) => ({
                name: `evidence_${index}`,
                label: t('cdeFlow.acceptanceEvidence0', criterion.description),
                required: criterion.required,
              }))
            : []),
        ],
      });
      if (!fields) return;
      const checks =
        decision === 'ACCEPTED'
          ? Object.fromEntries(
              (requirement?.criteria ?? []).map((criterion, index) => [
                criterion.key,
                {
                  passed: Boolean(fields[`evidence_${index}`]?.trim()),
                  evidence: fields[`evidence_${index}`],
                },
              ]),
            )
          : {};
      await api.post(`${base}/deliverables/${row.id}/decide`, {
        expectedVersion: row.lockVersion,
        decision,
        comment: fields.comment,
        checks,
      });
    });
  const reschedule = (row: Deliverable) =>
    run(async () => {
      const fields = await dialog.prompt({
        title: t('cdeFlow.reschedule0', row.code),
        fields: [
          {
            name: 'plannedAt',
            label: t('cdeFlow.newDateYyyymmdd'),
            defaultValue: row.plannedAt.slice(0, 10),
            required: true,
          },
          { name: 'reason', label: t('cdeFlow.reasonForChange'), type: 'textarea', required: true },
        ],
      });
      if (fields)
        await api.post(`${base}/deliverables/${row.id}/reschedule`, {
          ...fields,
          expectedVersion: row.lockVersion,
        });
    });
  const handover = () =>
    run(async () => {
      const fields = await dialog.prompt({
        title: t('cdeFlow.createHandoverPackage'),
        fields: [
          { name: 'code', label: t('cdeFlow.packageCode'), required: true },
          { name: 'title', label: t('cdeFlow.title'), required: true },
        ],
      });
      if (!fields) return;
      await api.post(`${base}/handovers`, {
        ...fields,
        deliverableIds: selected,
        recipientIds: recipients,
      });
      setSelected([]);
      setRecipients([]);
    });
  const receipt = (row: Handover) =>
    run(async () => {
      const fields = await dialog.prompt({
        title: t('cdeFlow.acknowledgePackage0', row.code),
        fields: [
          {
            name: 'decision',
            label: t('cdeFlow.decision'),
            type: 'select',
            options: [
              { value: 'ACCEPTED', label: t('cdeFlow.accept') },
              { value: 'REJECTED', label: t('cdeFlow.reject') },
            ],
          },
          { name: 'comment', label: t('cdeFlow.comment'), type: 'textarea', required: true },
        ],
      });
      if (fields)
        await api.post(`${base}/handovers/${row.id}/receipt`, {
          ...fields,
          manifestHash: row.manifestHash,
        });
    });
  const toggle = (items: string[], id: string) =>
    items.includes(id) ? items.filter((item) => item !== id) : [...items, id];
  const statusLabels: Record<string, string> = {
    PLANNED: t('cdeFlow.planned'),
    SUBMITTED: t('cdeFlow.submitted'),
    ACCEPTED: t('cdeFlow.accepted'),
    REJECTED: t('cdeFlow.correctionRequired'),
  };
  const statusColors: Record<string, string> = {
    PLANNED: 'bg-slate-100 text-slate-600',
    SUBMITTED: 'bg-sky-50 text-sky-700',
    ACCEPTED: 'bg-emerald-50 text-emerald-700',
    REJECTED: 'bg-amber-50 text-amber-800',
  };
  const rows =
    data?.deliverables.filter(
      (row) =>
        (!team || row.taskTeam === team) &&
        (!status || row.status === status) &&
        (!search ||
          [row.code, row.title, row.taskTeam, row.contractPackage].some((value) =>
            value.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
          )),
    ) ?? [];
  const pageCount = Math.max(1, Math.ceil(rows.length / 20));
  const currentPage = Math.min(page, pageCount);
  const visibleRows = rows.slice((currentPage - 1) * 20, currentPage * 20);
  const activeTabId = 'information-tab-' + tab;
  const metrics = [
    {
      label: t('cdeFlow.totalDeliverables'),
      value: data?.dashboard.total ?? 0,
      icon: FolderIcon,
      tone: 'bg-slate-100 text-slate-600',
    },
    {
      label: t('cdeFlow.submitted'),
      value: data?.dashboard.submitted ?? 0,
      icon: InboxIcon,
      tone: 'bg-sky-50 text-sky-700',
    },
    {
      label: t('cdeFlow.accepted'),
      value: data?.dashboard.accepted ?? 0,
      icon: CheckIcon,
      tone: 'bg-emerald-50 text-emerald-700',
    },
    {
      label: t('cdeFlow.overdue'),
      value: data?.dashboard.overdue ?? 0,
      icon: ClockIcon,
      tone: 'bg-amber-50 text-amber-700',
    },
  ];
  return (
    <section
      className="min-w-0 space-y-5"
      data-testid="information-management-panel"
      aria-busy={busy || (!data && !error)}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold tracking-tight text-slate-900">
            {t('cdeFlow.informationDeliveryAndHandover')}
          </h3>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">
            {t('cdeFlow.trackTidpMidpAcceptanceAgainstInformationRequirementsAndHandover')}
          </p>
        </div>
        <button
          type="button"
          className="dms-button-secondary shrink-0"
          disabled={busy}
          onClick={() => run(async () => undefined)}
        >
          <RefreshIcon size={15} className={busy ? 'animate-spin' : ''} /> {t('cdeFlow.refresh')}
        </button>
      </div>
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}
      {readOnly && data && (
        <p
          role="status"
          className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600"
        >
          {t('cdeFlow.readOnlyYouCanViewAndExportInformationUpdates')}
        </p>
      )}
      {!data && !error && (
        <div
          role="status"
          aria-label={t('cdeFlow.loadingInformationManagement')}
          className="grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          {metrics.map((metric) => (
            <div key={metric.label} className="dms-skeleton h-28" />
          ))}
        </div>
      )}
      {!data && error && (
        <button
          type="button"
          className="dms-button-secondary"
          onClick={() => run(async () => undefined)}
        >
          {t('cdeFlow.retryLoading')}
        </button>
      )}
      {data && (
        <>
          <CdeWorkflowGuide />
          <ProjectDirectoryPanel
            workspaceId={workspaceId}
            data={directory}
            members={members}
            readOnly={readOnly}
            onChange={load}
          />
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {metrics.map((metric) => (
              <article
                key={metric.label}
                className="dms-panel flex min-w-0 items-start justify-between gap-2 p-4 sm:p-5"
              >
                <div>
                  <p className="text-xs font-medium text-slate-500">{metric.label}</p>
                  <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
                    {metric.value}
                  </p>
                </div>
                <span
                  className={clsx(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                    metric.tone,
                  )}
                >
                  <metric.icon size={17} />
                </span>
              </article>
            ))}
          </div>
          <div
            role="tablist"
            aria-label={t('cdeFlow.informationManagement')}
            className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1"
          >
            {(
              [
                ['plan', t('cdeFlow.deliveryPlan'), data.deliverables.length],
                ['requirements', t('cdeFlow.informationRequirements'), data.requirements.length],
                ['handovers', t('cdeFlow.handoverPackages'), data.packages.length],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                id={'information-tab-' + key}
                role="tab"
                aria-selected={tab === key}
                aria-controls="information-tab-content"
                tabIndex={tab === key ? 0 : -1}
                className="dms-tab flex items-center gap-2"
                onClick={() => setTab(key)}
                onKeyDown={(event) => {
                  const keys = ['plan', 'requirements', 'handovers'] as const;
                  const index = keys.indexOf(key);
                  const nextIndex =
                    event.key === 'ArrowRight'
                      ? (index + 1) % keys.length
                      : event.key === 'ArrowLeft'
                        ? (index + keys.length - 1) % keys.length
                        : event.key === 'Home'
                          ? 0
                          : event.key === 'End'
                            ? keys.length - 1
                            : null;
                  if (nextIndex === null) return;
                  event.preventDefault();
                  setTab(keys[nextIndex]);
                  document.getElementById('information-tab-' + keys[nextIndex])?.focus();
                }}
              >
                <span>{label}</span>
                <span className="rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[11px] tabular-nums">
                  {count}
                </span>
              </button>
            ))}
          </div>
          <div
            id="information-tab-content"
            role="tabpanel"
            aria-labelledby={activeTabId}
            className="min-w-0 space-y-4"
          >
            {tab === 'plan' && (
              <>
                <div className="dms-panel overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">
                        {team ? 'TIDP · ' + team : t('cdeFlow.midpEntireProject')}
                      </h4>
                      <p className="mt-1 text-xs text-slate-500">
                        {t('cdeFlow.filteredCount', rows.length)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="dms-button-secondary"
                        onClick={() =>
                          downloadJson(
                            {
                              requirements: data.requirements,
                              deliverables: rows,
                              dashboard: data.dashboard,
                            },
                            team ? 'TIDP.json' : 'MIDP.json',
                          )
                        }
                      >
                        <DownloadIcon size={15} /> {t('cdeFlow.exportPlan')}
                      </button>
                      {permissions.plan && (
                        <button
                          type="button"
                          className="dms-button-primary"
                          disabled={busy || !members.length}
                          onClick={createPlan}
                        >
                          <PlusIcon size={15} /> {t('cdeFlow.addDeliverable')}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid gap-3 bg-slate-50/50 p-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_200px]">
                    <label className="relative block">
                      <span className="sr-only">{t('cdeFlow.searchDeliverables')}</span>
                      <SearchIcon
                        size={16}
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        className="dms-input pl-9"
                        placeholder={t('cdeFlow.searchCodeTitleOrContractPackage')}
                        value={search}
                        onChange={(event) => {
                          setSearch(event.target.value);
                          setPage(1);
                        }}
                      />
                    </label>
                    <select
                      className="dms-input"
                      aria-label={t('cdeFlow.tidpTeam')}
                      value={team}
                      onChange={(event) => {
                        setTeam(event.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">{t('cdeFlow.midpAllTeams')}</option>
                      {data.dashboard.taskTeams.map((row) => (
                        <option key={row.taskTeam} value={row.taskTeam}>
                          {t(
                            'cdeFlow.teamSummary',
                            row.taskTeam,
                            row.accepted,
                            row.total,
                            row.overdue,
                          )}
                        </option>
                      ))}
                    </select>
                    <select
                      className="dms-input"
                      aria-label={t('cdeFlow.deliveryStatus')}
                      value={status}
                      onChange={(event) => {
                        setStatus(event.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">{t('cdeFlow.allStatuses')}</option>
                      {Object.entries(statusLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="min-w-0 overflow-x-auto">
                    <table className="dms-table min-w-[820px]">
                      <caption className="sr-only">
                        {t('cdeFlow.informationDeliveryByTeamAndContractPackage')}
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col" className="w-12">
                            <span className="sr-only">{t('cdeFlow.selectForHandover')}</span>
                          </th>
                          <th scope="col">{t('cdeFlow.deliverable')}</th>
                          <th scope="col">{t('cdeFlow.teamContractPackage')}</th>
                          <th scope="col">{t('cdeFlow.baselineDelivery')}</th>
                          <th scope="col">{t('cdeFlow.status')}</th>
                          <th scope="col">{t('cdeFlow.actions')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleRows.map((row) => (
                          <tr key={row.id} aria-selected={selected.includes(row.id)}>
                            <td>
                              <input
                                type="checkbox"
                                className="dms-focus h-4 w-4 rounded border-slate-300"
                                aria-label={t('cdeFlow.select') + ' ' + row.code}
                                disabled={row.status !== 'ACCEPTED' || !permissions.share || busy}
                                checked={selected.includes(row.id)}
                                onChange={() => setSelected(toggle(selected, row.id))}
                              />
                            </td>
                            <td className="max-w-72">
                              <button
                                type="button"
                                className="dms-focus rounded text-sm font-semibold text-sky-700 hover:underline"
                                aria-expanded={expanded === row.id}
                                onClick={() => setExpanded(expanded === row.id ? null : row.id)}
                              >
                                {row.code}
                              </button>
                              <p className="mt-1 font-medium text-slate-800">{row.title}</p>
                              {expanded === row.id && (
                                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-500">
                                  <p className="mb-1 font-semibold text-slate-700">
                                    {t('cdeFlow.changeHistory')}
                                  </p>
                                  {!row.history.length ? (
                                    <p>{t('cdeFlow.noChangesYet')}</p>
                                  ) : (
                                    <ul className="space-y-1">
                                      {row.history.map((entry, index) => (
                                        <li key={index}>
                                          {entry.action} · {entry.at?.slice(0, 10)} · {entry.reason}
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              )}
                            </td>
                            <td>
                              <p className="font-medium text-slate-700">{row.taskTeam}</p>
                              <p className="mt-1 text-xs text-slate-500">
                                {row.contractPackage} · {row.milestone}
                              </p>
                            </td>
                            <td className="whitespace-nowrap">
                              <span className="text-xs text-slate-400">
                                {row.baselineAt.slice(0, 10)}
                              </span>
                              <p
                                className={clsx(
                                  'mt-1 font-medium',
                                  row.status !== 'ACCEPTED' && new Date(row.plannedAt) < new Date()
                                    ? 'text-amber-700'
                                    : 'text-slate-700',
                                )}
                              >
                                {row.plannedAt.slice(0, 10)}
                              </p>
                            </td>
                            <td>
                              <span
                                data-testid={'delivery-status-' + row.id}
                                title={row.status}
                                className={clsx('dms-badge', statusColors[row.status])}
                              >
                                {statusLabels[row.status] ?? row.status}
                              </span>
                            </td>
                            <td>
                              <div className="flex max-w-48 flex-wrap gap-1">
                                {['PLANNED', 'REJECTED'].includes(row.status) &&
                                  permissions.edit &&
                                  row.responsibleUserId === data.actorId && (
                                    <button
                                      type="button"
                                      className="dms-link-button"
                                      disabled={busy}
                                      onClick={() => submit(row)}
                                    >
                                      {t('cdeFlow.submitDeliverable')}
                                    </button>
                                  )}
                                {row.status === 'SUBMITTED' &&
                                  permissions.approve &&
                                  row.responsibleUserId !== data.actorId && (
                                    <>
                                      <button
                                        type="button"
                                        className="dms-link-button"
                                        disabled={busy}
                                        onClick={() => decide(row, 'ACCEPTED')}
                                      >
                                        {t('cdeFlow.acceptDeliverable')}
                                      </button>
                                      <button
                                        type="button"
                                        className="dms-link-button text-amber-700 hover:bg-amber-50"
                                        disabled={busy}
                                        onClick={() => decide(row, 'REJECTED')}
                                      >
                                        {t('cdeFlow.returnForCorrection')}
                                      </button>
                                    </>
                                  )}
                                {row.status !== 'ACCEPTED' && permissions.plan && (
                                  <button
                                    type="button"
                                    className="dms-link-button text-slate-500"
                                    disabled={busy}
                                    onClick={() => reschedule(row)}
                                  >
                                    {t('cdeFlow.reschedule')}
                                  </button>
                                )}
                                {row.status === 'ACCEPTED' && (
                                  <span className="inline-flex items-center gap-1 px-2 py-1 text-xs text-emerald-700">
                                    <CheckIcon size={13} /> {t('cdeFlow.readyForHandover')}
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!rows.length && (
                    <div className="p-4">
                      <div className="dms-empty">
                        <FolderIcon size={28} className="text-slate-400" />
                        <p className="font-semibold text-slate-700">
                          {search || team || status
                            ? t('cdeFlow.noMatchingDeliverables')
                            : t('cdeFlow.noPlannedDeliverablesYet')}
                        </p>
                        <p className="max-w-sm text-sm text-slate-500">
                          {search || team || status
                            ? t('cdeFlow.changeFiltersToSeeOtherDeliverables')
                            : t('cdeFlow.addADeliverableAssignResponsibilityAndSetADelivery')}
                        </p>
                        {(search || team || status) && (
                          <button
                            type="button"
                            className="dms-link-button"
                            onClick={() => {
                              setSearch('');
                              setTeam('');
                              setStatus('');
                              setPage(1);
                            }}
                          >
                            {t('cdeFlow.clearFilters')}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
                    <span>
                      {selected.length
                        ? t('cdeFlow.selectedCount', selected.length)
                        : t('cdeFlow.onlyAcceptedDeliverablesCanBeIncludedInHandoverPackages')}
                    </span>
                    {pageCount > 1 && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="dms-button-secondary text-xs"
                          disabled={currentPage <= 1}
                          onClick={() => setPage(currentPage - 1)}
                        >
                          {t('cdeFlow.previous')}
                        </button>
                        <span>
                          {currentPage} / {pageCount}
                        </span>
                        <button
                          type="button"
                          className="dms-button-secondary text-xs"
                          disabled={currentPage >= pageCount}
                          onClick={() => setPage(currentPage + 1)}
                        >
                          {t('cdeFlow.next')}
                        </button>
                      </div>
                    )}
                    {!!selected.length && (
                      <button
                        type="button"
                        className="dms-button-primary text-xs"
                        onClick={() => setTab('handovers')}
                      >
                        {t('cdeFlow.prepareCount', selected.length)}
                      </button>
                    )}
                  </div>
                </div>
                {!!data.dashboard.taskTeams.length && (
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {data.dashboard.taskTeams.map((row) => (
                      <article key={row.taskTeam} className="dms-panel p-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-slate-800">
                            {row.taskTeam}
                          </p>
                          <span className="text-xs tabular-nums text-slate-500">
                            {t('cdeFlow.acceptedCount', row.accepted, row.total)}
                          </span>
                        </div>
                        <div
                          className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"
                          role="progressbar"
                          aria-label={t('cdeFlow.acceptanceProgress') + ' ' + row.taskTeam}
                          aria-valuemin={0}
                          aria-valuemax={row.total || 1}
                          aria-valuenow={row.accepted}
                        >
                          <div
                            className="h-full rounded-full bg-sky-600"
                            style={{
                              width: (row.total ? (row.accepted / row.total) * 100 : 0) + '%',
                            }}
                          />
                        </div>
                        <p className="mt-2 text-xs text-slate-500">
                          {row.overdue
                            ? t('cdeFlow.overdueCount', row.overdue)
                            : t('cdeFlow.noOverdueDeliverables')}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </>
            )}
            {tab === 'requirements' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-500">
                    {t('cdeFlow.oirAirPirEirAndRequiredAcceptanceCriteria')}
                  </p>
                  {permissions.requirements && (
                    <button
                      type="button"
                      className="dms-button-primary"
                      disabled={busy}
                      onClick={createRequirement}
                    >
                      <PlusIcon size={15} /> {t('cdeFlow.addInformationRequirement')}
                    </button>
                  )}
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  {data.requirements.map((row) => (
                    <article key={row.id} className="dms-panel p-5">
                      <div className="flex items-center gap-2">
                        <span className="dms-badge bg-sky-50 text-sky-700">{row.kind}</span>
                        <span className="text-xs font-semibold text-slate-500">{row.code}</span>
                      </div>
                      <h4 className="mt-3 text-base font-semibold text-slate-800">{row.title}</h4>
                      <ul className="mt-4 space-y-3">
                        {row.criteria.map((criterion) => (
                          <li
                            key={criterion.key}
                            className="flex items-start gap-2 text-sm leading-6 text-slate-600"
                          >
                            <CheckIcon size={15} className="mt-1 shrink-0 text-slate-400" />
                            <span>
                              {criterion.description}
                              {criterion.required && (
                                <span className="ml-1 text-xs text-slate-400">
                                  {t('cdeFlow.required')}
                                </span>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </article>
                  ))}
                </div>
                {!data.requirements.length && (
                  <div className="dms-empty">
                    <InboxIcon size={28} className="text-slate-400" />
                    <p className="font-semibold text-slate-700">
                      {t('cdeFlow.noInformationRequirementsYet')}
                    </p>
                    <p className="max-w-md text-sm text-slate-500">
                      {t('cdeFlow.defineRequirementsAndCriteriaSoDeliverablesHaveAClear')}
                    </p>
                  </div>
                )}
              </>
            )}
            {tab === 'handovers' && (
              <>
                {permissions.share && (
                  <div className="dms-panel space-y-4 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="font-semibold text-slate-800">
                          {t('cdeFlow.handoverOfAcceptedDeliverables')}
                        </h4>
                        <p className="mt-1 text-sm text-slate-500">
                          {selected.length
                            ? t('cdeFlow.selectedCount', selected.length)
                            : t(
                                'cdeFlow.selectAcceptedDeliverablesInDeliveryPlanThenSelectRecipients',
                              )}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="dms-button-secondary"
                        onClick={() => setTab('plan')}
                      >
                        {t('cdeFlow.selectDeliverables')}
                      </button>
                    </div>
                    <fieldset>
                      <legend className="mb-2 text-xs font-semibold text-slate-600">
                        {t('cdeFlow.handoverRecipients')}
                      </legend>
                      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                        {memberOptions.map((member) => (
                          <label
                            key={member.value}
                            className={clsx(
                              'flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition-colors',
                              recipients.includes(member.value)
                                ? 'border-sky-200 bg-sky-50 text-sky-800'
                                : 'border-slate-200 hover:bg-slate-50',
                            )}
                          >
                            <input
                              type="checkbox"
                              className="dms-focus h-4 w-4 shrink-0"
                              disabled={busy}
                              checked={recipients.includes(member.value)}
                              onChange={() => setRecipients(toggle(recipients, member.value))}
                            />
                            <span className="min-w-0 truncate">{member.label}</span>
                          </label>
                        ))}
                      </div>
                      {!members.length && (
                        <p className="text-sm text-slate-500">
                          {t('cdeFlow.noRecipientsAvailableCheckPermissionToViewWorkspaceMembers')}
                        </p>
                      )}
                    </fieldset>
                    <button
                      type="button"
                      className="dms-button-primary"
                      disabled={busy || !selected.length || !recipients.length}
                      onClick={handover}
                    >
                      <PlusIcon size={15} /> {t('cdeFlow.createCount', selected.length)}
                    </button>
                  </div>
                )}
                <div className="space-y-3">
                  {data.packages.map((row) => (
                    <article key={row.id} className="dms-panel p-5">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-sky-700">{row.code}</p>
                          <h4 className="mt-1 text-base font-semibold text-slate-800">
                            {row.title}
                          </h4>
                          <p className="mt-2 text-xs text-slate-500">
                            {t(
                              'cdeFlow.recipientCount',
                              row.receipts.length,
                              row.recipientIds.length,
                            )}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="dms-button-secondary"
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                const response = await api.get(base + '/handovers/' + row.id);
                                downloadJson(response.data, row.code + '-manifest.json');
                              })
                            }
                          >
                            {t('cdeFlow.downloadManifest')}
                          </button>
                          <button
                            type="button"
                            className="dms-button-secondary"
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                const response = await api.get(
                                  base + '/handovers/' + row.id + '/archive',
                                  { responseType: 'blob' },
                                );
                                const url = URL.createObjectURL(response.data as Blob);
                                const link = document.createElement('a');
                                link.href = url;
                                link.download = row.code + '.tar';
                                link.click();
                                URL.revokeObjectURL(url);
                              })
                            }
                          >
                            <DownloadIcon size={15} /> {t('cdeFlow.downloadDataPackage')}
                          </button>
                          {!readOnly &&
                            row.recipientIds.includes(data.actorId) &&
                            !row.receipts.some((item) => item.actorId === data.actorId) && (
                              <button
                                type="button"
                                className="dms-button-primary"
                                disabled={busy}
                                onClick={() => receipt(row)}
                              >
                                {t('cdeFlow.acknowledgeReceipt')}
                              </button>
                            )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
                {!data.packages.length && (
                  <div className="dms-empty">
                    <InboxIcon size={28} className="text-slate-400" />
                    <p className="font-semibold text-slate-700">
                      {t('cdeFlow.noHandoverPackagesYet')}
                    </p>
                    <p className="max-w-md text-sm text-slate-500">
                      {t(
                        'cdeFlow.packagesPreserveReleasesManifestsAndEachRecipientsReceiptHistory',
                      )}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
