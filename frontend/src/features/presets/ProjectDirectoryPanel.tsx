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
  informationRole?: 'APPOINTING_PARTY' | 'LEAD_APPOINTED_PARTY' | 'APPOINTED_PARTY' | null;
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
  const { locale, t } = useI18n();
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
        title: row
          ? t('cdeFlow.editProjectOrganization')
          : t('cdeFlow.addParticipatingOrganization'),
        fields: [
          {
            name: 'informationRole',
            label: t('cdeFlow.informationRole'),
            type: 'select',
            required: true,
            defaultValue: row?.informationRole ?? '',
            options: [
              { value: '', label: t('cdeFlow.unassignedRole') },
              { value: 'APPOINTING_PARTY', label: t('cdeFlow.partyAppointing') },
              { value: 'LEAD_APPOINTED_PARTY', label: t('cdeFlow.partyLead') },
              { value: 'APPOINTED_PARTY', label: t('cdeFlow.partyAppointed') },
            ],
          },
          ...(!row
            ? [
                {
                  name: 'code',
                  label: t('cdeFlow.organizationCodeLettersDigitsHyphens'),
                  required: true,
                },
              ]
            : []),
          {
            name: 'name',
            label: t('cdeFlow.organizationName'),
            defaultValue: row?.name,
            required: true,
          },
          {
            name: 'projectRole',
            label: t('cdeFlow.projectRoleClientConsultantContractor'),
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
        title: row ? t('cdeFlow.editTaskTeam') : t('cdeFlow.addTaskTeam'),
        fields: [
          ...(!row
            ? [
                {
                  name: 'organizationId',
                  label: t('cdeFlow.responsibleOrganization'),
                  type: 'select' as const,
                  required: true,
                  options: data.organizations
                    .filter((org) => org.isActive)
                    .map((org) => ({ value: org.id, label: `${org.code} · ${org.name}` })),
                },
                {
                  name: 'code',
                  label: t('cdeFlow.teamCodeUsedInTaskteamAndDeliveryPlans'),
                  required: true,
                },
              ]
            : []),
          { name: 'name', label: t('cdeFlow.teamName'), defaultValue: row?.name, required: true },
          {
            name: 'discipline',
            label: t('cdeFlow.discipline'),
            defaultValue: row?.discipline,
            required: true,
          },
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
        {t('cdeFlow.projectOrganizationsAndTaskTeams')}
      </summary>
      <p className="mt-2 text-sm text-slate-600">
        {t('cdeFlow.registerOrganizationsAndTeamsResponsibleForProducingInformationManage')}
      </p>
      {error && (
        <p role="alert" className="mt-3 rounded bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="min-w-0" aria-label={t('cdeFlow.projectOrganizations')}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h4 className="font-semibold">{t('cdeFlow.participatingOrganizations')}</h4>
            {canManage && (
              <button
                className="dms-button-secondary"
                disabled={busy}
                onClick={() => void organization()}
              >
                {t('cdeFlow.addOrganization')}
              </button>
            )}
          </div>
          {!data.organizations.length && (
            <p className="text-sm text-slate-500">
              {t('cdeFlow.noOrganizationsYetAddOneBeforeCreatingTaskTeams')}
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
                  {!row.isActive && t('cdeFlow.inactive')}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {t(
                    row.informationRole === 'APPOINTING_PARTY'
                      ? 'cdeFlow.partyAppointing'
                      : row.informationRole === 'LEAD_APPOINTED_PARTY'
                        ? 'cdeFlow.partyLead'
                        : row.informationRole === 'APPOINTED_PARTY'
                          ? 'cdeFlow.partyAppointed'
                          : 'cdeFlow.unassignedRole',
                  )}
                </p>
                {canManage && (
                  <div className="mt-2 flex flex-wrap gap-3">
                    <button
                      className="dms-link-button"
                      disabled={busy}
                      onClick={() => void organization(row)}
                    >
                      {t('cdeFlow.editOrganization')} {row.code}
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
                      {row.isActive
                        ? t('cdeFlow.deactivateParticipation')
                        : t('cdeFlow.reactivate')}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section className="min-w-0" aria-label={t('cdeFlow.taskTeams')}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h4 className="font-semibold">{t('cdeFlow.informationProductionTeam')}</h4>
            {canManage && (
              <button
                className="dms-button-secondary"
                disabled={busy || !data.organizations.some((org) => org.isActive)}
                onClick={() => void team()}
              >
                {t('cdeFlow.addTaskTeam')}
              </button>
            )}
          </div>
          {!data.teams.length && (
            <p className="text-sm text-slate-500">
              {t('cdeFlow.noTaskTeamsYetTeamCodesLinkDeliverablesTo')}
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
                  {!row.isActive && t('cdeFlow.inactive122')}
                </p>
                <ul className="mt-2 space-y-1 text-slate-600">
                  {row.members.map((member) => (
                    <li key={member.userId}>
                      {member.name || member.email} · {member.role}
                    </li>
                  ))}
                </ul>
                {!row.members.length && (
                  <p className="mt-2 text-slate-500">{t('cdeFlow.noMembersAssignedYet')}</p>
                )}
                {canManage && (
                  <div className="mt-2 flex flex-wrap gap-3">
                    <button
                      className="dms-link-button"
                      disabled={busy}
                      onClick={() => void team(row)}
                    >
                      {t('cdeFlow.editTeam')} {row.code}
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
                      {t('cdeFlow.assignMembers')} {row.code}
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
                      {row.isActive ? t('cdeFlow.deactivate') : t('cdeFlow.reactivate')}
                    </button>
                  </div>
                )}
                {editing === row.id && (
                  <fieldset className="mt-3 space-y-2 rounded bg-slate-50 p-3">
                    <legend className="font-semibold">
                      {t('cdeFlow.teamMembers')} {row.code}
                    </legend>
                    {!members.length && (
                      <p>{t('cdeFlow.invitePeopleToTheProjectBeforeAssigningTeams')}</p>
                    )}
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
                        {t('cdeFlow.saveAssignments')}
                      </button>
                      <button
                        className="dms-button-secondary"
                        disabled={busy}
                        onClick={() => setEditing(null)}
                      >
                        {t('cdeFlow.cancel')}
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
