import { useState } from 'react';
import { api } from '../../lib/api';
import { formatErrorMessage, useI18n } from '../../lib/i18n';
import type { WorkspaceMember } from '../../lib/types';
import { useDialog } from '../../components/AppFeedback';

type Organization = {
  id: string;
  code: string;
  name: string;
  projectRole: string;
  isActive: boolean;
};
export type ProjectTeam = {
  id: string;
  code: string;
  name: string;
  discipline: string;
  organizationId: string;
  isActive: boolean;
  members: Array<{ userId: string; name: string; email: string; role: string }>;
};
export type ProjectDirectory = {
  organizations: Organization[];
  teams: ProjectTeam[];
  canManage: boolean;
};

export function ProjectDirectoryPanel({
  workspaceId,
  data,
  members,
  readOnly,
  onChange,
}: {
  workspaceId: string;
  data: ProjectDirectory;
  members: WorkspaceMember[];
  readOnly: boolean;
  onChange: () => Promise<void>;
}) {
  const dialog = useDialog();
  const { locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const base = `/workspaces/${workspaceId}/information-management/directory`;
  const canManage = data.canManage && !readOnly;
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      await onChange();
    } catch (err) {
      setError(formatErrorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  };
  const organization = (row?: Organization) =>
    run(async () => {
      const fields = await dialog.prompt({
        title: row ? 'Cập nhật tổ chức dự án' : 'Thêm tổ chức tham gia',
        fields: [
          ...(!row
            ? [{ name: 'code', label: 'Mã tổ chức (chữ, số, gạch nối)', required: true }]
            : []),
          { name: 'name', label: 'Tên tổ chức', defaultValue: row?.name, required: true },
          {
            name: 'projectRole',
            label: 'Vai trò trong dự án (chủ đầu tư, tư vấn, nhà thầu...)',
            defaultValue: row?.projectRole,
            required: true,
          },
        ],
      });
      if (fields) {
        if (row) await api.patch(`${base}/organizations/${row.id}`, fields);
        else await api.post(`${base}/organizations`, fields);
      }
    });
  const team = (row?: ProjectTeam) =>
    run(async () => {
      const fields = await dialog.prompt({
        title: row ? 'Cập nhật nhóm bộ môn' : 'Thêm nhóm bộ môn',
        fields: [
          ...(!row
            ? [
                {
                  name: 'organizationId',
                  label: 'Tổ chức phụ trách',
                  type: 'select' as const,
                  required: true,
                  options: data.organizations
                    .filter((org) => org.isActive)
                    .map((org) => ({ value: org.id, label: `${org.code} · ${org.name}` })),
                },
                {
                  name: 'code',
                  label: 'Mã nhóm (dùng trong task_team và kế hoạch giao nộp)',
                  required: true,
                },
              ]
            : []),
          { name: 'name', label: 'Tên nhóm', defaultValue: row?.name, required: true },
          { name: 'discipline', label: 'Bộ môn', defaultValue: row?.discipline, required: true },
        ],
      });
      if (fields) {
        if (row) await api.patch(`${base}/teams/${row.id}`, fields);
        else await api.post(`${base}/teams`, fields);
      }
    });
  return (
    <details className="dms-panel p-4" open data-testid="project-directory">
      <summary className="cursor-pointer text-base font-semibold text-slate-900">
        Tổ chức & nhóm bộ môn của dự án
      </summary>
      <p className="mt-2 text-sm text-slate-600">
        Đăng ký đơn vị tham gia và nhóm chịu trách nhiệm tạo lập thông tin. Vai trò truy cập của
        từng người được quản lý trong Thành viên dự án; thêm vào nhóm không tự cấp thêm quyền.
      </p>
      {error && (
        <p role="alert" className="mt-3 rounded bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="min-w-0" aria-label="Tổ chức dự án">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h4 className="font-semibold">Tổ chức tham gia</h4>
            {canManage && (
              <button
                className="dms-button-secondary"
                disabled={busy}
                onClick={() => void organization()}
              >
                Thêm tổ chức
              </button>
            )}
          </div>
          {!data.organizations.length && (
            <p className="text-sm text-slate-500">
              Chưa có tổ chức. Thêm đơn vị trước khi tạo nhóm bộ môn.
            </p>
          )}
          <ul className="space-y-2">
            {data.organizations.map((row) => (
              <li key={row.id} className="rounded border border-slate-200 p-3 text-sm">
                <p className="break-words font-semibold">
                  {row.code} · {row.name}
                </p>
                <p>
                  {row.projectRole}
                  {!row.isActive && ' · Ngừng tham gia'}
                </p>
                {canManage && (
                  <div className="mt-2 flex flex-wrap gap-3">
                    <button
                      className="dms-link-button"
                      disabled={busy}
                      onClick={() => void organization(row)}
                    >
                      Sửa tổ chức {row.code}
                    </button>
                    <button
                      className="dms-link-button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await api.patch(`${base}/organizations/${row.id}`, {
                            isActive: !row.isActive,
                          });
                        })
                      }
                    >
                      {row.isActive ? 'Ngừng tham gia' : 'Kích hoạt lại'}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section className="min-w-0" aria-label="Nhóm bộ môn">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h4 className="font-semibold">Nhóm tạo lập thông tin</h4>
            {canManage && (
              <button
                className="dms-button-secondary"
                disabled={busy || !data.organizations.some((org) => org.isActive)}
                onClick={() => void team()}
              >
                Thêm nhóm bộ môn
              </button>
            )}
          </div>
          {!data.teams.length && (
            <p className="text-sm text-slate-500">
              Chưa có nhóm. Mã nhóm liên kết hồ sơ với TIDP / MIDP.
            </p>
          )}
          <ul className="space-y-2">
            {data.teams.map((row) => (
              <li key={row.id} className="rounded border border-slate-200 p-3 text-sm">
                <p className="break-words font-semibold">
                  {row.code} · {row.name}
                </p>
                <p>
                  {row.discipline} ·{' '}
                  {data.organizations.find((org) => org.id === row.organizationId)?.code}
                  {!row.isActive && ' · Ngừng hoạt động'}
                </p>
                <ul className="mt-2 space-y-1 text-slate-600">
                  {row.members.map((member) => (
                    <li key={member.userId}>
                      {member.name || member.email} · {member.role}
                    </li>
                  ))}
                </ul>
                {!row.members.length && (
                  <p className="mt-2 text-slate-500">Chưa phân công thành viên.</p>
                )}
                {canManage && (
                  <div className="mt-2 flex flex-wrap gap-3">
                    <button
                      className="dms-link-button"
                      disabled={busy}
                      onClick={() => void team(row)}
                    >
                      Sửa nhóm {row.code}
                    </button>
                    <button
                      className="dms-link-button"
                      disabled={
                        busy ||
                        !row.isActive ||
                        !data.organizations.find((org) => org.id === row.organizationId)?.isActive
                      }
                      onClick={() => {
                        setEditing(row.id);
                        setSelected(row.members.map((member) => member.userId));
                      }}
                    >
                      Phân công thành viên {row.code}
                    </button>
                    <button
                      className="dms-link-button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await api.patch(`${base}/teams/${row.id}`, { isActive: !row.isActive });
                        })
                      }
                    >
                      {row.isActive ? 'Ngừng hoạt động' : 'Kích hoạt lại'}
                    </button>
                  </div>
                )}
                {editing === row.id && (
                  <fieldset className="mt-3 space-y-2 rounded bg-slate-50 p-3">
                    <legend className="font-semibold">Thành viên nhóm {row.code}</legend>
                    {!members.length && <p>Mời thành viên vào dự án trước khi phân công nhóm.</p>}
                    {members.map((member) => (
                      <label key={member.userId} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selected.includes(member.userId)}
                          disabled={busy}
                          onChange={(event) =>
                            setSelected((previous) =>
                              event.target.checked
                                ? [...previous, member.userId]
                                : previous.filter((id) => id !== member.userId),
                            )
                          }
                        />
                        {member.name || member.user?.name || member.email || member.userId} ·{' '}
                        {member.role}
                      </label>
                    ))}
                    <div className="flex gap-2">
                      <button
                        className="dms-button-primary"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await api.put(`${base}/teams/${row.id}/members`, { userIds: selected });
                            setEditing(null);
                          })
                        }
                      >
                        Lưu phân công
                      </button>
                      <button
                        className="dms-button-secondary"
                        disabled={busy}
                        onClick={() => setEditing(null)}
                      >
                        Hủy
                      </button>
                    </div>
                  </fieldset>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </details>
  );
}
