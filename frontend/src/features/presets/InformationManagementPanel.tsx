import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatErrorMessage, useI18n } from '../../lib/i18n';
import { useDialog } from '../../components/AppFeedback';
import type { WorkspaceMember } from '../../lib/types';
import { useWorkspacePreset } from './usePresetApi';
import { ProjectDirectoryPanel, type ProjectDirectory } from './ProjectDirectoryPanel';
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
  const { locale } = useI18n();
  const [directory, setDirectory] = useState<ProjectDirectory>({ organizations: [], teams: [], canManage: false });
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
        title: 'Yêu cầu thông tin',
        fields: [
          { name: 'code', label: 'Mã yêu cầu', required: true },
          { name: 'title', label: 'Tiêu đề', required: true },
          {
            name: 'kind',
            label: 'Loại',
            type: 'select',
            options: ['OIR', 'AIR', 'PIR', 'EIR'].map((value) => ({ value, label: value })),
          },
          {
            name: 'criteria',
            label: 'Tiêu chí bắt buộc (mỗi dòng một tiêu chí)',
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
        title: 'Thêm hồ sơ vào TIDP / MIDP',
        fields: [
          { name: 'code', label: 'Mã hồ sơ', required: true },
          { name: 'title', label: 'Tiêu đề', required: true },
          directory.teams.length
            ? { name: 'taskTeam', label: 'Nhóm tạo lập thông tin', required: true, type: 'select' as const, options: directory.teams.filter(row => row.isActive && directory.organizations.some(org => org.id === row.organizationId && org.isActive)).map(row => ({ value: row.code, label: `${row.code} · ${row.name}` })) }
            : { name: 'taskTeam', label: 'Nhóm tạo lập thông tin', required: true },
          { name: 'contractPackage', label: 'Gói thầu', required: true },
          {
            name: 'responsibleUserId',
            label: 'Người phụ trách',
            type: 'select',
            options: memberOptions,
            required: true,
          },
          { name: 'milestone', label: 'Mốc giao nộp', required: true },
          { name: 'plannedAt', label: 'Ngày giao nộp (YYYY-MM-DD)', required: true },
          {
            name: 'requirementId',
            label: 'Yêu cầu thông tin',
            type: 'select',
            options: [
              { value: '', label: 'Chưa liên kết' },
              ...(data?.requirements ?? []).map((row) => ({
                value: row.id,
                label: `${row.code} · ${row.title}`,
              })),
            ],
          },
          {
            name: 'dependency',
            label: 'Hồ sơ cần nghiệm thu trước',
            type: 'select',
            options: [
              { value: '', label: 'Không có' },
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
        title: `Giao nộp ${row.code}`,
        fields: [
          {
            name: 'releaseId',
            label: 'Bản phát hành',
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
        title: `${decision === 'ACCEPTED' ? 'Nghiệm thu' : 'Trả lại'} ${row.code}`,
        fields: [
          { name: 'comment', label: 'Nhận xét', type: 'textarea', required: true },
          ...(decision === 'ACCEPTED'
            ? (requirement?.criteria ?? []).map((criterion, index) => ({
                name: `evidence_${index}`,
                label: `Bằng chứng đạt: ${criterion.description}`,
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
        title: `Điều chỉnh ${row.code}`,
        fields: [
          {
            name: 'plannedAt',
            label: 'Ngày mới (YYYY-MM-DD)',
            defaultValue: row.plannedAt.slice(0, 10),
            required: true,
          },
          { name: 'reason', label: 'Lý do điều chỉnh', type: 'textarea', required: true },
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
        title: 'Tạo gói bàn giao',
        fields: [
          { name: 'code', label: 'Mã gói', required: true },
          { name: 'title', label: 'Tiêu đề', required: true },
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
        title: `Xác nhận nhận gói ${row.code}`,
        fields: [
          {
            name: 'decision',
            label: 'Kết quả',
            type: 'select',
            options: [
              { value: 'ACCEPTED', label: 'Chấp nhận' },
              { value: 'REJECTED', label: 'Từ chối' },
            ],
          },
          { name: 'comment', label: 'Nhận xét', type: 'textarea', required: true },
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
    PLANNED: 'Chưa giao nộp',
    SUBMITTED: 'Đã giao nộp',
    ACCEPTED: 'Đã nghiệm thu',
    REJECTED: 'Cần hiệu chỉnh',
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
      label: 'Tổng hồ sơ',
      value: data?.dashboard.total ?? 0,
      icon: FolderIcon,
      tone: 'bg-slate-100 text-slate-600',
    },
    {
      label: 'Đã giao nộp',
      value: data?.dashboard.submitted ?? 0,
      icon: InboxIcon,
      tone: 'bg-sky-50 text-sky-700',
    },
    {
      label: 'Đã nghiệm thu',
      value: data?.dashboard.accepted ?? 0,
      icon: CheckIcon,
      tone: 'bg-emerald-50 text-emerald-700',
    },
    {
      label: 'Quá hạn',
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
            Kế hoạch giao nộp & bàn giao thông tin
          </h3>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">
            Theo dõi TIDP / MIDP, nghiệm thu theo yêu cầu thông tin và bàn giao các bản phát hành đã
            chấp nhận.
          </p>
        </div>
        <button
          type="button"
          className="dms-button-secondary shrink-0"
          disabled={busy}
          onClick={() => run(async () => undefined)}
        >
          <RefreshIcon size={15} className={busy ? 'animate-spin' : ''} /> Làm mới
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
          Chế độ chỉ đọc. Bạn có thể xem và xuất thông tin; các thao tác cập nhật đang tắt.
        </p>
      )}
      {!data && !error && (
        <div
          role="status"
          aria-label="Đang tải quản lý thông tin"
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
          Thử tải lại
        </button>
      )}
      {data && (
        <>
          <ProjectDirectoryPanel workspaceId={workspaceId} data={directory} members={members} readOnly={readOnly} onChange={load} />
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
            aria-label="Quản lý thông tin"
            className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1"
          >
            {(
              [
                ['plan', 'Kế hoạch giao nộp', data.deliverables.length],
                ['requirements', 'Yêu cầu thông tin', data.requirements.length],
                ['handovers', 'Gói bàn giao', data.packages.length],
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
                        {team ? 'TIDP · ' + team : 'MIDP · Toàn dự án'}
                      </h4>
                      <p className="mt-1 text-xs text-slate-500">
                        {rows.length} hồ sơ theo bộ lọc hiện tại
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
                        <DownloadIcon size={15} /> Xuất kế hoạch
                      </button>
                      {permissions.plan && (
                        <button
                          type="button"
                          className="dms-button-primary"
                          disabled={busy || !members.length}
                          onClick={createPlan}
                        >
                          <PlusIcon size={15} /> Thêm hồ sơ giao nộp
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid gap-3 bg-slate-50/50 p-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_200px]">
                    <label className="relative block">
                      <span className="sr-only">Tìm hồ sơ</span>
                      <SearchIcon
                        size={16}
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        className="dms-input pl-9"
                        placeholder="Tìm mã, tên hồ sơ hoặc gói thầu"
                        value={search}
                        onChange={(event) => {
                          setSearch(event.target.value);
                          setPage(1);
                        }}
                      />
                    </label>
                    <select
                      className="dms-input"
                      aria-label="Nhóm TIDP"
                      value={team}
                      onChange={(event) => {
                        setTeam(event.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">MIDP · Tất cả nhóm</option>
                      {data.dashboard.taskTeams.map((row) => (
                        <option key={row.taskTeam} value={row.taskTeam}>
                          {row.taskTeam} · {row.accepted}/{row.total} đạt · {row.overdue} quá hạn
                        </option>
                      ))}
                    </select>
                    <select
                      className="dms-input"
                      aria-label="Trạng thái giao nộp"
                      value={status}
                      onChange={(event) => {
                        setStatus(event.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">Tất cả trạng thái</option>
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
                        Kế hoạch cung cấp thông tin theo nhóm và gói thầu
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col" className="w-12">
                            <span className="sr-only">Chọn bàn giao</span>
                          </th>
                          <th scope="col">Hồ sơ</th>
                          <th scope="col">Nhóm / Gói thầu</th>
                          <th scope="col">Baseline / Giao nộp</th>
                          <th scope="col">Trạng thái</th>
                          <th scope="col">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleRows.map((row) => (
                          <tr key={row.id} aria-selected={selected.includes(row.id)}>
                            <td>
                              <input
                                type="checkbox"
                                className="dms-focus h-4 w-4 rounded border-slate-300"
                                aria-label={'Chọn ' + row.code}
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
                                    Lịch sử điều chỉnh
                                  </p>
                                  {!row.history.length ? (
                                    <p>Chưa có điều chỉnh.</p>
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
                                      Giao nộp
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
                                        Nghiệm thu
                                      </button>
                                      <button
                                        type="button"
                                        className="dms-link-button text-amber-700 hover:bg-amber-50"
                                        disabled={busy}
                                        onClick={() => decide(row, 'REJECTED')}
                                      >
                                        Trả lại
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
                                    Đổi ngày
                                  </button>
                                )}
                                {row.status === 'ACCEPTED' && (
                                  <span className="inline-flex items-center gap-1 px-2 py-1 text-xs text-emerald-700">
                                    <CheckIcon size={13} /> Sẵn sàng bàn giao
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
                            ? 'Không có hồ sơ khớp bộ lọc'
                            : 'Chưa có hồ sơ trong kế hoạch'}
                        </p>
                        <p className="max-w-sm text-sm text-slate-500">
                          {search || team || status
                            ? 'Thay đổi bộ lọc để xem các hồ sơ khác.'
                            : 'Thêm hồ sơ, phân công người phụ trách và xác định mốc giao nộp để bắt đầu.'}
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
                            Xóa bộ lọc
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
                    <span>
                      {selected.length
                        ? selected.length + ' hồ sơ đã chọn để bàn giao'
                        : 'Chỉ hồ sơ đã nghiệm thu được đưa vào gói bàn giao'}
                    </span>
                    {pageCount > 1 && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="dms-button-secondary text-xs"
                          disabled={currentPage <= 1}
                          onClick={() => setPage(currentPage - 1)}
                        >
                          Trước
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
                          Sau
                        </button>
                      </div>
                    )}
                    {!!selected.length && (
                      <button
                        type="button"
                        className="dms-button-primary text-xs"
                        onClick={() => setTab('handovers')}
                      >
                        Chuẩn bị bàn giao ({selected.length})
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
                            {row.accepted}/{row.total} đạt
                          </span>
                        </div>
                        <div
                          className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"
                          role="progressbar"
                          aria-label={'Tiến độ nghiệm thu ' + row.taskTeam}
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
                          {row.overdue ? row.overdue + ' hồ sơ quá hạn' : 'Không có hồ sơ quá hạn'}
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
                    OIR · AIR · PIR · EIR và các tiêu chí nghiệm thu bắt buộc.
                  </p>
                  {permissions.requirements && (
                    <button
                      type="button"
                      className="dms-button-primary"
                      disabled={busy}
                      onClick={createRequirement}
                    >
                      <PlusIcon size={15} /> Thêm yêu cầu thông tin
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
                                <span className="ml-1 text-xs text-slate-400">· Bắt buộc</span>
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
                    <p className="font-semibold text-slate-700">Chưa có yêu cầu thông tin</p>
                    <p className="max-w-md text-sm text-slate-500">
                      Tạo yêu cầu và tiêu chí kiểm tra để hồ sơ giao nộp có căn cứ nghiệm thu rõ
                      ràng.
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
                          Bàn giao hồ sơ đã nghiệm thu
                        </h4>
                        <p className="mt-1 text-sm text-slate-500">
                          {selected.length
                            ? selected.length + ' hồ sơ đã chọn từ kế hoạch giao nộp.'
                            : 'Chọn hồ sơ đã nghiệm thu trong tab Kế hoạch giao nộp, sau đó chọn người nhận.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="dms-button-secondary"
                        onClick={() => setTab('plan')}
                      >
                        Chọn hồ sơ
                      </button>
                    </div>
                    <fieldset>
                      <legend className="mb-2 text-xs font-semibold text-slate-600">
                        Người nhận bàn giao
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
                          Chưa có danh sách người nhận khả dụng. Kiểm tra quyền xem thành viên của
                          workspace.
                        </p>
                      )}
                    </fieldset>
                    <button
                      type="button"
                      className="dms-button-primary"
                      disabled={busy || !selected.length || !recipients.length}
                      onClick={handover}
                    >
                      <PlusIcon size={15} /> Tạo gói ({selected.length} hồ sơ)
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
                            {row.receipts.length}/{row.recipientIds.length} người nhận đã xác nhận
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
                            Tải manifest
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
                            <DownloadIcon size={15} /> Tải gói dữ liệu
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
                                Xác nhận nhận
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
                    <p className="font-semibold text-slate-700">Chưa có gói bàn giao</p>
                    <p className="max-w-md text-sm text-slate-500">
                      Gói bàn giao giữ bản phát hành, manifest và lịch sử xác nhận của từng người
                      nhận.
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
