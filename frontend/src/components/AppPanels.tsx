import React, { useEffect, useState } from 'react';
import { SigningPanel } from './approval/SigningPanel';
import { clsx } from 'clsx';
import { api } from '../lib/api';
import { useDialog, useToast } from './AppFeedback';
import {
  ActivityIcon,
  AlertTriangleIcon,
  FolderIcon,
  InboxIcon,
  PlusIcon,
  RefreshIcon,
  ShieldIcon,
  TrashIcon,
  UsersIcon,
  WorkspaceIcon,
} from './icons';
import {
  formatDateTime,
  formatErrorMessage,
  getDefaultView,
  getNotificationChannelSettings,
  getPreferredLocale,
  getPreferredTimezone,
  LOCALE_LABELS,
  t,
  useI18n,
} from '../lib/i18n';
import type { SupportedLocale } from '../lib/i18n';
import type {
  AuditLog,
  Tag,
  Workspace,
  WorkspaceMember,
} from '../lib/types';
import {
  type SidebarNavId,
  formatBytes,
  storagePercent,
} from '../AppShared';
import {
  ReportsWorkspacePanel,
  TaskWorkspacePanel,
  WorkflowWorkspacePanel,
} from '../features/work-management/WorkspaceWorkPanels';
import { WorkspaceManagementPanel } from './WorkspaceManagementPanel';
import { AdminCenterPanel } from './AdminCenterPanel';
import { TagManagerPanel } from './TagManagerPanel';
import { StoragePoolPanel } from './StoragePoolPanel';
import { DocumentLinkPanel } from './DocumentLinkPanel';
import { TransmittalPanel } from './TransmittalPanel';
import { useCapabilityContext } from '../capabilities/CapabilityContext';
import { InformationManagementPanel } from '../features/presets/InformationManagementPanel';
import { WorkspaceQuotaEditor } from './WorkspaceQuotaEditor';
import { WorkspaceCapabilitySettings } from './WorkspaceCapabilitySettings';
import { WorkspacePresetSettings } from '../features/presets/WorkspacePresetSettings';
import { ApprovalInbox } from './approval/ApprovalInbox';
import { PresetWorkflowSummary } from './approval/PresetWorkflowSummary';
import { isCapabilityReadable, type CapabilityKey } from '../capabilities/capabilityTypes';
import { getPluginModule } from '../generated/plugins.registry';
import type { PresetLocalization, ApprovalWorkflowDef, UiModuleFlag } from '../features/presets/presetTypes';

/**
 * The Sidebar can disappear immediately after a profile change while App keeps
 * its previous nav id in state.  Gate mounted business panels too, so an
 * already-open screen cannot continue exposing actions during that transition.
 */
const SIDEBAR_PANEL_CAPABILITIES: Partial<Record<SidebarNavId, readonly CapabilityKey[]>> = {
  'my-tasks': ['tasks'],
  kanban: ['tasks'],
  'approval-inbox': ['approval', 'review'],
  workflows: ['workflow'],
  transmittals: ['transmittal'],
  reports: ['workflow', 'approval', 'review', 'transmittal', 'tasks', 'issues', 'handover'],
  'information-management': ['workflow'],
};

export function SidebarDataPanel({
  navId,
  pluginRouteId,
  pluginModules,
  presetWorkflows = [],
  presetLocalization,
  loading,
  error,
  currentWorkspaceId,
  tags,
  members,
  auditItems,
  workspaceDetails,
  profile,
  locale,
  timeZone,
  navLabels,
  onUpdatePreferences,
  onSelectWorkspace,
  canManageWorkspace,
  onOpenFiles,
  onWorkspaceDeleted,
  onRefresh,
  onOpenWorkspaceSettings,
}: {
  navId: SidebarNavId;
  pluginRouteId: string | null;
  pluginModules: UiModuleFlag[];
  presetWorkflows?: ApprovalWorkflowDef[];
  presetLocalization?: PresetLocalization;
  loading: boolean;
  error: string | null;
  currentWorkspaceId: string | null;
  tags: Tag[];
  members: WorkspaceMember[];
  auditItems: AuditLog[];
  workspaceDetails: Workspace | null;
  profile: { id: string; name: string; email: string; preferences?: Record<string, unknown> } | null;
  locale: SupportedLocale;
  timeZone: string;
  navLabels: Record<SidebarNavId, string>;
  onUpdatePreferences: (preferences: Record<string, unknown>) => Promise<void>;
  onSelectWorkspace: (workspaceId: string) => void;
  canManageWorkspace?: boolean;
  onOpenFiles: () => void;
  onWorkspaceDeleted?: (workspaceId: string) => void | Promise<void>;
  onRefresh?: () => void;
  onOpenWorkspaceSettings?: () => void;
}): JSX.Element {
  const dialog = useDialog();
  const { showToast } = useToast();
  const capabilityContext = useCapabilityContext();
  const enabledPluginModule = pluginRouteId ? pluginModules.find((module) => module.enabled && module.key === pluginRouteId) : undefined;
  const pluginModule = pluginRouteId ? getPluginModule(pluginRouteId) : undefined;
  const requiredPanelCapabilities = SIDEBAR_PANEL_CAPABILITIES[navId];
  const isActivePanelCapabilityAvailable =
    !requiredPanelCapabilities ||
    requiredPanelCapabilities.some((capability) =>
      isCapabilityReadable(capabilityContext.capabilities, capability),
    );
  const roleOptions = [
    { value: 'viewer', label: t(locale, 'cde.viewer') },
    { value: 'contributor', label: t(locale, 'cde.contributor') },
    { value: 'editor', label: t(locale, 'cde.editor') },
    { value: 'manager', label: t(locale, 'cde.manager') },
    { value: 'owner', label: t(locale, 'admin.workspaces.owner') },
  ];
  const panelMeta: Record<SidebarNavId, { icon: React.FC<{ className?: string; size?: number }>; eyebrow: string }> = {
    home: { icon: FolderIcon, eyebrow: t(locale, 'transmittal.documents') },
    'my-files': { icon: FolderIcon, eyebrow: 'Files' },
    recent: { icon: ActivityIcon, eyebrow: t(locale, 'cde.activity') },
    favorites: { icon: FolderIcon, eyebrow: t(locale, 'cde.collection') },
    shared: { icon: UsersIcon, eyebrow: t(locale, 'cde.collaboration') },
    'shared-by-me': { icon: UsersIcon, eyebrow: t(locale, 'cde.collaboration') },
    'my-tasks': { icon: ActivityIcon, eyebrow: t(locale, 'cde.workManagement') },
    kanban: { icon: ActivityIcon, eyebrow: t(locale, 'cde.workManagement') },
    'approval-inbox': { icon: ShieldIcon, eyebrow: t(locale, 'transmittal.approvals') },
    workflows: { icon: ShieldIcon, eyebrow: t(locale, 'transmittal.approvals') },
    reports: { icon: ActivityIcon, eyebrow: t(locale, 'nav.reports') },
    'information-management': { icon: ActivityIcon, eyebrow: 'CDE · TIDP / MIDP' },
    trash: { icon: AlertTriangleIcon, eyebrow: t(locale, 'cde.retention') },
    workspaces: { icon: WorkspaceIcon, eyebrow: t(locale, 'cde.sharedLibraries') },
    tags: { icon: FolderIcon, eyebrow: t(locale, 'cde.metadata') },
    members: { icon: UsersIcon, eyebrow: t(locale, 'cde.accessControl') },
    audit: { icon: ShieldIcon, eyebrow: t(locale, 'transmittal.commentCompliance') },
    'admin-center': { icon: ShieldIcon, eyebrow: t(locale, 'cde.tenantControls') },
    settings: { icon: WorkspaceIcon, eyebrow: t(locale, 'settings.profileTitle') },
    'workspace-settings': { icon: WorkspaceIcon, eyebrow: t(locale, 'common.projectSettings') },
    'storage-pools': { icon: FolderIcon, eyebrow: t(locale, 'cde.storage') },
    'document-links': { icon: FolderIcon, eyebrow: t(locale, 'transmittal.documents') },
    'workspace-documents': { icon: FolderIcon, eyebrow: t(locale, 'cde.workspaceDocuments') },
    transmittals: { icon: ShieldIcon, eyebrow: t(locale, 'cde.workManagement') },
    drawings: { icon: FolderIcon, eyebrow: t(locale, 'cde.workspaceDocuments') },
    models: { icon: WorkspaceIcon, eyebrow: t(locale, 'cde.workspaceDocuments') },
  };
  const pluginTitle = pluginRouteId ? getPluginModule(pluginRouteId)?.name : undefined;
  const PanelIcon = pluginTitle ? FolderIcon : panelMeta[navId].icon;
  const panelEyebrow = pluginTitle ? t(locale, 'cde.workspacePlugin') : panelMeta[navId].eyebrow;
  const panelTitle = pluginTitle ?? navLabels[navId];

  return (
    <section className="dms-panel flex flex-1 flex-col overflow-hidden">
      <div className="flex items-start gap-3 border-b border-slate-100 px-4 py-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
          <PanelIcon size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{panelEyebrow}</p>
          <h2 className="text-lg font-semibold text-slate-950">{panelTitle}</h2>
        </div>
        {onRefresh && isActivePanelCapabilityAvailable && navId !== 'information-management' && (
          <button type="button" onClick={onRefresh} className="dms-button-secondary h-9">
            <RefreshIcon size={14} />
            {t(locale, 'common.refresh')}
          </button>
        )}
      </div>

      {loading && (
        <div className="space-y-3 p-4" role="status" aria-label={t(locale, 'cde.loading0', navLabels[navId])}>
          <div className="dms-skeleton h-10 w-2/3" />
          <div className="dms-skeleton h-16 w-full" />
          <div className="dms-skeleton h-16 w-full" />
          <div className="dms-skeleton h-16 w-5/6" />
        </div>
      )}

      {!loading && error && (
        <div className="m-4 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangleIcon size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Could not load {navLabels[navId]}</p>
            <p className="mt-0.5 text-red-600">{error}</p>
          </div>
        </div>
      )}
      {!loading && !error && !isActivePanelCapabilityAvailable && (
        <div className="m-4 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <ShieldIcon size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">{t(locale, 'workspace.featureDisabled')}</p>
            <p className="mt-0.5 text-amber-700">
              {t(locale, 'workspace.featureDisabledHint')}
            </p>
            {canManageWorkspace && onOpenWorkspaceSettings && (
              <button className="dms-button-secondary mt-3" onClick={onOpenWorkspaceSettings}>
                {t(locale, 'workspace.configureFeatures')}
              </button>
            )}
          </div>
        </div>
      )}
      {!loading &&
        !error &&
        isActivePanelCapabilityAvailable &&
        navId === 'information-management' &&
        currentWorkspaceId && (
          <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
            <InformationManagementPanel workspaceId={currentWorkspaceId} />
          </div>
        )}
      {!loading && !error && navId === 'workspaces' && (
        <WorkspaceManagementPanel
          currentWorkspaceId={currentWorkspaceId}
          onSelectWorkspace={onSelectWorkspace}
          onOpenFiles={onOpenFiles}
          dialog={dialog}
          showToast={showToast}
          currentUserId={profile?.id}
          isSuperAdmin={Boolean((profile as { roles?: string[] } | null)?.roles?.includes('super_admin'))}
        />
      )}

      {!loading && !error && navId === 'tags' && (
        <TagManagerPanel currentWorkspaceId={currentWorkspaceId} tags={tags} onRefresh={onRefresh} />
      )}

      {!loading && !error && navId === 'members' && (
        <div className="flex min-h-0 flex-1 flex-col">
          {canManageWorkspace && <div className="border-b border-slate-100 p-4">
            <button
              type="button"
              onClick={async () => {
                const values = await dialog.prompt({
                  title: 'Add member',
                  description: 'Invite a user into this workspace with a scoped role.',
                  submitLabel: 'Add member',
                  fields: [
                    { name: 'email', label: 'User email', type: 'email', required: true },
                    {
                      name: 'role',
                      label: 'Role',
                      type: 'select',
                      defaultValue: 'viewer',
                      required: true,
                      options: roleOptions,
                    },
                  ],
                });
                const email = values?.email.trim();
                const role = values?.role;
                if (!email || !role) return;
                try {
                  await api.post(`/workspaces/${currentWorkspaceId}/members`, { email, role });
                  if (onRefresh) onRefresh();
                  showToast({ tone: 'success', title: 'Member added', message: email });
                } catch (err) {
                  showToast({
                    tone: 'error',
                    title: 'Member was not added',
                    message: err instanceof Error ? err.message : 'Failed to add member.',
                  });
                }
              }}
              className="dms-button-primary w-full"
            >
              <PlusIcon size={15} />
              Add Member
            </button>
          </div>}
          <ul className="space-y-3 overflow-auto p-4">
            {members.map((member) => (
              <li key={member.id} className="dms-panel-muted flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-sm font-semibold text-sky-800 ring-1 ring-slate-200">
                    {(member.user?.name ?? member.user?.email ?? member.userId).slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-950">{member.user?.name ?? member.userId}</p>
                    <p className="truncate text-xs text-slate-500">{member.user?.email ?? 'Unknown email'}</p>
                  </div>
                  <RoleBadge role={member.role} />
                </div>
                {canManageWorkspace && <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={async () => {
                    const values = await dialog.prompt({
                      title: 'Change member role',
                      submitLabel: 'Save role',
                      fields: [
                        {
                          name: 'role',
                          label: 'Role',
                          type: 'select',
                          defaultValue: member.role,
                          required: true,
                          options: roleOptions,
                        },
                      ],
                    });
                    const role = values?.role;
                    if (!role || role === member.role) return;
                    try {
                      await api.patch(`/workspaces/${currentWorkspaceId}/members/${member.id}`, { role });
                      if (onRefresh) onRefresh();
                      showToast({ tone: 'success', title: 'Role updated', message: role });
                    } catch (err) {
                      showToast({
                        tone: 'error',
                        title: 'Role was not updated',
                        message: err instanceof Error ? err.message : 'Failed to update role.',
                      });
                    }
                  }} className="dms-link-button text-xs">Change Role</button>
                  <button type="button" onClick={async () => {
                    const confirmed = await dialog.confirm({
                      title: 'Remove member',
                      description: `Remove ${member.user?.email ?? member.userId} from this workspace?`,
                      confirmLabel: 'Remove',
                      destructive: true,
                    });
                    if (!confirmed) return;
                    try {
                      await api.delete(`/workspaces/${currentWorkspaceId}/members/${member.id}`);
                      if (onRefresh) onRefresh();
                      showToast({ tone: 'success', title: 'Member removed' });
                    } catch (err) {
                      showToast({
                        tone: 'error',
                        title: 'Member was not removed',
                        message: err instanceof Error ? err.message : 'Failed to remove member.',
                      });
                    }
                  }} className="dms-focus rounded-md px-2 py-1 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50">Remove</button>
                </div>}
              </li>
            ))}
            {members.length === 0 && (
              <EmptyPanel title="No members found" message="Invite members after backend role policy confirms the user can manage this workspace." />
            )}
          </ul>
        </div>
      )}

      {!loading && !error && navId === 'audit' && (
        <ul className="space-y-3 overflow-auto p-4">
          {auditItems.map((item) => (
            <li key={item.id} className="dms-panel-muted flex items-start gap-3 p-4">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-slate-600 ring-1 ring-slate-200">
                <ShieldIcon size={14} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-950">{item.action}</p>
                <p className="mt-1 truncate text-xs text-slate-500">{item.resourceType}:{item.resourceId}</p>
              </div>
              <time className="shrink-0 text-xs text-slate-500" dateTime={item.createdAt}>
                {formatDateTime(item.createdAt, locale, timeZone)}
              </time>
            </li>
          ))}
          {auditItems.length === 0 && (
            <EmptyPanel title="No audit log entries" message="Security and workspace actions will appear here when the API returns audit data." />
          )}
        </ul>
      )}

      {!loading && !error && isActivePanelCapabilityAvailable && navId === 'my-tasks' && (
        <TaskWorkspacePanel workspaceId={currentWorkspaceId} mode="my-tasks" locale={locale} timeZone={timeZone} />
      )}

      {!loading && !error && isActivePanelCapabilityAvailable && navId === 'kanban' && (
        <TaskWorkspacePanel workspaceId={currentWorkspaceId} mode="kanban" locale={locale} timeZone={timeZone} />
      )}

      {!loading && !error && isActivePanelCapabilityAvailable && navId === 'approval-inbox' && (
        <div className="min-h-0 space-y-6 overflow-auto"><TaskWorkspacePanel workspaceId={currentWorkspaceId} mode="approval-inbox" locale={locale} timeZone={timeZone} />{currentWorkspaceId && <><ApprovalInbox key={currentWorkspaceId} workspaceId={currentWorkspaceId} currentUserId={profile?.id} /><SigningPanel workspaceId={currentWorkspaceId} /></>}</div>
      )}

      {!loading && !error && isActivePanelCapabilityAvailable && navId === 'workflows' && (
        <div className="min-h-0 overflow-auto"><PresetWorkflowSummary localization={presetLocalization} workflows={presetWorkflows} /><WorkflowWorkspacePanel workspaceId={currentWorkspaceId} locale={locale} timeZone={timeZone} /></div>
      )}

      {!loading && !error && isActivePanelCapabilityAvailable && navId === 'reports' && (
        <ReportsWorkspacePanel workspaceId={currentWorkspaceId} locale={locale} timeZone={timeZone} />
      )}

      {!loading && !error && navId === 'admin-center' && (
        <AdminCenterPanel />
      )}

      {!loading && !error && pluginRouteId && (!enabledPluginModule || !pluginModule) && (
        <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" role="status">
          This plugin module is no longer available in the active workspace preset.
        </div>
      )}
      {!loading && !error && enabledPluginModule && pluginModule && isActivePanelCapabilityAvailable && pluginModule.id === pluginRouteId && (
        <pluginModule.component workspaceId={currentWorkspaceId} config={enabledPluginModule.config ?? {}} />
      )}

      {!loading && !error && navId === 'storage-pools' && (
        <StoragePoolPanel currentWorkspaceId={currentWorkspaceId} />
      )}

      {!loading && !error && navId === 'document-links' && (
        <DocumentLinkPanel currentWorkspaceId={currentWorkspaceId} />
      )}

      {!loading && !error && isActivePanelCapabilityAvailable && navId === 'transmittals' && (
        <TransmittalPanel workspaceId={currentWorkspaceId} locale={locale} timeZone={timeZone} />
      )}

      {!loading && !error && (navId === 'settings' || navId === 'workspace-settings') && (
        <div className="overflow-auto p-4">
          {navId === 'settings' && <ProfilePreferencesPanel
            profile={profile}
            locale={locale}
            onUpdatePreferences={onUpdatePreferences}
          />}
          {navId === 'workspace-settings' && !workspaceDetails && (
            <EmptyPanel
              as="div"
              title="No workspace settings found"
              message="Select a workspace and refresh to load quota, type, and policy details."
            />
          )}
          {navId === 'workspace-settings' && workspaceDetails && (
            <>
            <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
              <div className="dms-panel-muted p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Workspace name</p>
                    <h3 className="mt-1 truncate text-xl font-semibold text-slate-950">{workspaceDetails.name}</h3>
                  </div>
                  {canManageWorkspace && <button
                    type="button"
                    onClick={async () => {
                      const values = await dialog.prompt({
                        title: 'Rename workspace',
                        submitLabel: 'Save',
                        fields: [{ name: 'name', label: 'Workspace name', defaultValue: workspaceDetails.name, required: true }],
                      });
                      const name = values?.name.trim();
                      if (!name || name === workspaceDetails.name) return;
                      try {
                        await api.patch(`/workspaces/${currentWorkspaceId}/settings`, { name });
                        if (onRefresh) onRefresh();
                        showToast({ tone: 'success', title: 'Workspace renamed', message: name });
                      } catch (err) {
                        showToast({
                          tone: 'error',
                          title: 'Workspace was not renamed',
                          message: err instanceof Error ? err.message : 'Failed to rename workspace.',
                        });
                      }
                    }}
                    className="dms-link-button shrink-0"
                  >
                    Edit
                  </button>}
                </div>
                <dl className="mt-5 grid gap-3 sm:grid-cols-2">
                  <MetricTile label="Type" value={workspaceDetails.type} />
                  <MetricTile label="Quota used" value={`${storagePercent(workspaceDetails)}%`} />
                  <MetricTile label="Used storage" value={formatBytes(workspaceDetails.storageUsedBytes)} />
                  <MetricTile label="Account quota" value={formatBytes(workspaceDetails.storageQuotaBytes)} />
                </dl>
              </div>
              <div className="space-y-4">
                <div className="dms-panel-muted p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Description</p>
                  <p className="mt-2 text-sm leading-6 text-slate-700">{workspaceDetails.description || 'No description has been set for this workspace.'}</p>
                </div>
                <WorkspaceQuotaEditor
                  workspace={workspaceDetails}
                  currentUserId={profile?.id ?? ''}
                  isSuperAdmin={Boolean((profile as { roles?: string[] } | null)?.roles?.includes('super_admin'))}
                  onSaved={() => onRefresh?.()}
                />
              </div>
            </div>
            <div className="mt-6 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
              <WorkspacePresetSettings key={workspaceDetails.id} workspaceId={workspaceDetails.id} workspaceName={workspaceDetails.name} canManage={Boolean(canManageWorkspace)} />
              <WorkspaceCapabilitySettings workspace={workspaceDetails} canManage={Boolean(canManageWorkspace)} onChanged={onRefresh} />
            </div>
            {workspaceDetails.permissions?.can_manage_members && (
              <div className="mt-6 rounded-lg border border-red-200 bg-red-50/60 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-red-900">Danger Zone</h4>
                    <p className="mt-1 text-xs text-red-700">Permanently delete this workspace. It cannot be deleted while it contains files.</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const confirmed = await dialog.confirm({
                        title: 'Delete workspace',
                        description: `Permanently delete "${workspaceDetails.name}"? This action cannot be undone.`,
                        confirmLabel: 'Delete workspace',
                        destructive: true,
                      });
                      if (!confirmed || !currentWorkspaceId) return;
                      try {
                        await api.delete(`/workspaces/${currentWorkspaceId}`);
                        showToast({ tone: 'success', title: 'Workspace deleted', message: workspaceDetails.name });
                        if (onWorkspaceDeleted) await onWorkspaceDeleted(currentWorkspaceId);
                        else {
                          await onRefresh?.();
                          onOpenFiles();
                        }
                      } catch (err) {
                        showToast({
                          tone: 'error',
                          title: 'Workspace was not deleted',
                          message: formatErrorMessage(err, locale),
                        });
                      }
                    }}
                    className="inline-flex shrink-0 items-center justify-center rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500"
                  >
                    <TrashIcon size={14} className="mr-1.5" />
                    Delete Workspace
                  </button>
                </div>
              </div>
            )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

function EmptyPanel({
  title,
  message,
  as = 'li',
}: {
  title: string;
  message: string;
  as?: 'div' | 'li';
}): JSX.Element {
  const Component = as;
  return (
    <Component className="dms-state-card dms-panel-muted col-span-full">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-white text-slate-400 ring-1 ring-slate-200">
        <InboxIcon size={22} />
      </div>
      <p className="text-sm font-semibold text-slate-950">{title}</p>
      <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">{message}</p>
    </Component>
  );
}

const NOTIFICATION_CATEGORIES = [
  { key: 'security', label: 'Security' },
  { key: 'sharing', label: 'Sharing' },
  { key: 'jobs', label: 'Jobs' },
  { key: 'comments', label: 'Comments' },
  { key: 'approvals', label: 'Approvals' },
];

function ProfilePreferencesPanel({
  profile,
  locale,
  onUpdatePreferences,
}: {
  profile: { name: string; email: string; preferences?: Record<string, unknown> } | null;
  locale: SupportedLocale;
  onUpdatePreferences: (preferences: Record<string, unknown>) => Promise<void>;
}): JSX.Element {
  const { showToast } = useToast();
  const { setLocale } = useI18n();
  const [language, setLanguage] = useState(getPreferredLocale(profile?.preferences));
  const [timeZone, setTimeZone] = useState(getPreferredTimezone(profile?.preferences));
  const [defaultView, setDefaultView] = useState(getDefaultView(profile?.preferences));
  const [notificationSettings, setNotificationSettings] = useState(
    () => Object.fromEntries(
      NOTIFICATION_CATEGORIES.map((category) => [
        category.key,
        getNotificationChannelSettings(profile?.preferences, category.key),
      ]),
    ) as Record<string, { inApp: boolean; email: boolean }>,
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLanguage(getPreferredLocale(profile?.preferences));
    setTimeZone(getPreferredTimezone(profile?.preferences));
    setDefaultView(getDefaultView(profile?.preferences));
    setNotificationSettings(Object.fromEntries(
      NOTIFICATION_CATEGORIES.map((category) => [
        category.key,
        getNotificationChannelSettings(profile?.preferences, category.key),
      ]),
    ) as Record<string, { inApp: boolean; email: boolean }>);
  }, [profile?.preferences]);

  const updateChannel = (category: string, channel: 'inApp' | 'email', checked: boolean): void => {
    setNotificationSettings((current) => ({
      ...current,
      [category]: {
        ...(current[category] ?? { inApp: true, email: true }),
        [channel]: checked,
      },
    }));
  };

  const savePreferences = async (): Promise<void> => {
    setSaving(true);
    try {
      await onUpdatePreferences({
        language,
        timezone: timeZone,
        defaultView,
        notificationSettings,
      });
      setLocale(language);
      showToast({ tone: 'success', title: t(locale, 'settings.saved') });
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'settings.saveFailed'),
        message: err instanceof Error ? err.message : 'Profile preference update failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="dms-panel-muted p-4">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'settings.profileEyebrow')}</p>
          <h3 className="mt-1 text-lg font-semibold text-slate-950">{t(locale, 'settings.profileTitle')}</h3>
          <p className="mt-1 truncate text-sm text-slate-500">{profile?.name ?? 'User'} · {profile?.email ?? 'unknown'}</p>
        </div>
        <button type="button" className="dms-button-primary shrink-0" onClick={() => savePreferences()} disabled={saving || !profile}>
          {saving ? t(locale, 'common.loading') : t(locale, 'settings.save')}
        </button>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'settings.language')}</span>
            <select
              className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
              value={language}
              onChange={(event) => {
                const next = event.currentTarget.value as SupportedLocale;
                setLanguage(next);
                setLocale(next);
              }}
            >
              {(Object.keys(LOCALE_LABELS) as SupportedLocale[]).map((loc) => (
                <option key={loc} value={loc}>
                  {LOCALE_LABELS[loc].flag} {LOCALE_LABELS[loc].nativeName}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'settings.timezone')}</span>
            <select
              className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
              value={timeZone}
              onChange={(event) => setTimeZone(event.currentTarget.value)}
            >
              <option value="Asia/Saigon">Asia/Saigon</option>
              <option value="UTC">UTC</option>
              <option value="America/New_York">America/New_York</option>
              <option value="Europe/London">Europe/London</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'settings.defaultView')}</span>
            <select
              className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
              value={defaultView}
              onChange={(event) => setDefaultView(event.currentTarget.value as 'list' | 'grid')}
            >
              <option value="list">{t(locale, 'settings.list')}</option>
              <option value="grid">{t(locale, 'settings.grid')}</option>
            </select>
          </label>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'settings.notifications')}</p>
          <div className="mt-2 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="grid grid-cols-[1fr_88px_88px] border-b border-slate-100 bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span>Category</span>
              <span>{t(locale, 'settings.inApp')}</span>
              <span>{t(locale, 'settings.email')}</span>
            </div>
            {NOTIFICATION_CATEGORIES.map((category) => {
              const channels = notificationSettings[category.key] ?? { inApp: true, email: true };
              return (
                <div key={category.key} className="grid grid-cols-[1fr_88px_88px] items-center border-b border-slate-100 px-3 py-2 last:border-b-0">
                  <span className="text-sm font-medium text-slate-800">{category.label}</span>
                  <input
                    type="checkbox"
                    className="dms-focus h-4 w-4"
                    checked={channels.inApp}
                    aria-label={`${category.label} in-app notifications`}
                    onChange={(event) => updateChannel(category.key, 'inApp', event.currentTarget.checked)}
                  />
                  <input
                    type="checkbox"
                    className="dms-focus h-4 w-4"
                    checked={channels.email}
                    aria-label={`${category.label} email notifications`}
                    onChange={(event) => updateChannel(category.key, 'email', event.currentTarget.checked)}
                  />
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-500">{t(locale, 'settings.rtlPartial')}</p>
        </div>
      </div>
    </section>
  );
}

function RoleBadge({ role }: { role: string }): JSX.Element {
  const tone =
    role === 'owner' || role === 'manager'
      ? 'bg-sky-50 text-sky-800 ring-sky-100'
      : role === 'editor'
        ? 'bg-emerald-50 text-emerald-800 ring-emerald-100'
        : role === 'guest'
          ? 'bg-amber-50 text-amber-800 ring-amber-100'
          : 'bg-slate-100 text-slate-700 ring-slate-200';

  return (
    <span className={clsx('shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold capitalize ring-1', tone)}>
      {role}
    </span>
  );
}

function MetricTile({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 truncate text-sm font-semibold capitalize text-slate-950">{value}</dd>
    </div>
  );
}
