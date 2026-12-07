import { useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { api } from '../lib/api';
import { formatBytes } from '../AppShared';
import type { Workspace } from '../lib/types';
import { useCapabilityContext } from '../capabilities/CapabilityContext';
import { useI18n } from '../lib/i18n';
import { pluginModules } from '../generated/plugins.registry';
import {
  isCapabilityReadable,
  type CapabilityCollection,
  type CapabilityKey,
} from '../capabilities/capabilityTypes';
import {
  ActivityIcon,
  ClockIcon,
  CogIcon,
  DatabaseIcon,
  FolderIcon,
  InboxIcon,
  ShareIcon,
  ShieldIcon,
  StarIcon,
  TrashIcon,
  UsersIcon,
  WorkspaceIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from './icons';

type NavItem = {
  id: string;
  label: string;
  icon: React.FC<{ className?: string; size?: number }>;
  capabilities?: readonly CapabilityKey[];
  presetLabel?: boolean;
};

type SidebarProps = {
  collapsed: boolean;
  onToggle: () => void;
  activeItem: string;
  onNavigate: (id: string) => void;
  unreadNotifications?: number;
  className?: string;
  onClose?: () => void;
  labels?: Partial<Record<string, string>>;
  hasWorkspace?: boolean;
  isSystemAdmin?: boolean;
  isWorkspaceAdmin?: boolean;
  canManageContent?: boolean;
  canManageWorkspace?: boolean;
  canViewWorkspaceMembers?: boolean;
  canViewWorkspaceAudit?: boolean;
  workspaces?: Workspace[];
  currentWorkspaceId?: string | null;
  appMode: 'personal' | 'workspace';
  workspace?: Workspace | null;
  modules?: Array<{ key: string; enabled: boolean; label?: string }>;
  capabilities?: CapabilityCollection;
  informationManagement?: boolean;
  presetSemver?: string | null;
};

export function Sidebar({
  collapsed,
  onToggle,
  activeItem,
  onNavigate,
  className,
  onClose,
  labels,
  hasWorkspace = false,
  isSystemAdmin = false,
  canManageWorkspace = false,
  canViewWorkspaceMembers = false,
  canViewWorkspaceAudit = false,
  workspaces = [],
  currentWorkspaceId = null,
  appMode,
  workspace = null,
  modules = [{ key: 'documents', enabled: true }],
  capabilities: capabilityOverride,
  informationManagement = false,
  presetSemver,
}: SidebarProps): JSX.Element {
  const { t } = useI18n();
  const capabilityContext = useCapabilityContext();
  const capabilities = capabilityOverride ?? capabilityContext.capabilities;
  const activeWorkspace = workspace ?? workspaces.find((item) => item.id === currentWorkspaceId) ?? null;
  const capabilityNotice = capabilityContext.status === 'loading'
    ? t('cde.checkingWorkspaceCapabilities')
    : capabilityContext.status === 'fallback'
      ? t('cde.businessToolsAreHiddenUntilWorkspaceCapabilitiesCanBeLoaded')
      : null;

  const personalItems: NavItem[] = [
    { id: 'my-files', label: labels?.['my-files'] ?? t('nav.myFiles'), icon: FolderIcon },
    { id: 'recent', label: labels?.recent ?? t('nav.recent'), icon: ClockIcon },
    { id: 'favorites', label: labels?.favorites ?? t('nav.favorites'), icon: StarIcon },
    { id: 'shared', label: labels?.shared ?? t('nav.shared'), icon: ShareIcon },
    { id: 'shared-by-me', label: labels?.['shared-by-me'] ?? t('nav.sharedByMe'), icon: ShareIcon },
    { id: 'trash', label: labels?.trash ?? t('nav.trash'), icon: TrashIcon },
  ];

  const moduleItems: Record<string, NavItem> = {
    documents: {
      id: 'workspace-documents',
      label: labels?.['workspace-documents'] ?? t('nav.workspaceDocuments'),
      icon: FolderIcon,
      capabilities: ['files'],
    },
    drawings: {
      id: 'drawings',
      label: labels?.drawings ?? t('nav.drawings'),
      icon: FolderIcon,
      capabilities: ['files'],
    },
    models: {
      id: 'models',
      label: labels?.models ?? t('nav.models'),
      icon: WorkspaceIcon,
      capabilities: ['files'],
    },
    transmittals: {
      id: 'transmittals',
      label: labels?.transmittals ?? t('nav.transmittals'),
      icon: InboxIcon,
      capabilities: ['transmittal'],
    },
  };

  const handleNavigate = (id: string): void => {
    onNavigate(id);
    onClose?.();
  };
  const visibleItems = (items: NavItem[]): NavItem[] =>
    items.filter(
      (item) =>
        !item.capabilities ||
        item.capabilities.some((key) => isCapabilityReadable(capabilities, key)),
    );
  const renderItems = (items: NavItem[]): JSX.Element[] =>
    visibleItems(items).map((item) => (
      <NavButton
        key={`${item.id}-${item.label}`}
        item={{
          ...item,
          label:
            item.id === 'workspaces' || item.presetLabel
              ? item.label
              : (labels?.[item.id] ?? item.label),
        }}
        active={activeItem === item.id}
        collapsed={collapsed}
        onClick={() => handleNavigate(item.id)}
      />
    ));
  const renderSection = (title: string, items: NavItem[]): JSX.Element | null => {
    const visible = visibleItems(items);
    if (visible.length === 0) return null;
    return (
      <section className="mt-3 border-t border-slate-100 pt-2">
        <p className={clsx('px-2 pb-1 text-[11px] font-semibold tracking-wide text-slate-400', collapsed && 'sr-only')}>{title}</p>
        <div className="flex flex-col gap-0.5">{renderItems(visible)}</div>
      </section>
    );
  };

  return (
    <aside
      className={clsx(
        'sidebar-transition flex h-full shrink-0 flex-col border-r border-slate-200 bg-white',
        collapsed ? 'w-16' : 'w-64',
        className,
      )}
      aria-label={t('cde.mainNavigation')}
    >
      <div
        className={clsx(
          'flex h-14 shrink-0 items-center border-b border-slate-100',
          collapsed ? 'justify-center px-0' : 'gap-2.5 px-4',
        )}
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
          <WorkspaceIcon size={16} />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <span className="block truncate text-sm font-semibold text-slate-950">{appMode === 'workspace' ? activeWorkspace?.name ?? t('common.project') : 'HAVEN'}</span>
            <span className="block truncate text-[11px] font-medium text-slate-500">{appMode === 'workspace' ? activeWorkspace?.preset?.name ?? activeWorkspace?.preset?.key ?? t('common.project') : t('common.personalDrive')}</span>
          </div>
        )}
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2 pt-3">
        {capabilityNotice && !collapsed && <p className={clsx('mb-2 rounded-md px-2 py-1.5 text-[11px] font-medium leading-4', capabilityContext.status === 'fallback' ? 'bg-amber-50 text-amber-800' : 'bg-slate-50 text-slate-500')} role="status" title={capabilityContext.error?.message}>{capabilityNotice}</p>}
        {appMode === 'personal' ? (
          <>
            {renderSection(t('common.personalDrive'), personalItems)}
            {renderSection(t('common.project'), [{ id: 'workspaces', label: labels?.workspaces ?? t('nav.workspaces'), icon: WorkspaceIcon }])}
            <div className="mt-auto border-t border-slate-100 pt-2" />
            <PersonalStorageWidget collapsed={collapsed} onOpen={() => handleNavigate('storage-pools')} />
            <NavButton item={{ id: 'settings', label: labels?.settings ?? t('nav.settings'), icon: CogIcon }} active={activeItem === 'settings'} collapsed={collapsed} onClick={() => handleNavigate('settings')} />
            {isSystemAdmin && <NavButton item={{ id: 'admin-center', label: labels?.['admin-center'] ?? t('nav.adminCenter'), icon: ShieldIcon }} active={activeItem === 'admin-center'} collapsed={collapsed} onClick={() => handleNavigate('admin-center')} />}
          </>
        ) : (
          <>
            {activeWorkspace && !collapsed && (
              <div className="mb-2 flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
                  style={{ backgroundColor: activeWorkspace.color ?? '#0f6cbd' }}
                >
                  {activeWorkspace.name.slice(0, 2).toLocaleUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-slate-800">
                    {activeWorkspace.name}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                    {activeWorkspace.preset?.name ?? activeWorkspace.preset?.key ?? 'Workspace'}
                    {presetSemver && ` · v${presetSemver}`}
                  </span>
                </span>
              </div>
            )}
            {hasWorkspace &&
              renderSection(
                t('common.projectModules'),
                modules.flatMap((module) => {
                  if (!module.enabled) return [];
                  const item = moduleItems[module.key];
                  if (item)
                    return [{ ...item, label: module.label ?? item.label, presetLabel: true }];
                  const plugin = pluginModules.find((candidate) => candidate.id === module.key);
                  return plugin
                    ? [
                        {
                          id: `plugin:${plugin.id}`,
                          label: module.label ?? plugin.name,
                          icon: FolderIcon,
                          presetLabel: true,
                        },
                      ]
                    : [];
                }),
              )}
            {hasWorkspace &&
              renderSection(t('nav.workflows'), [
                ...(informationManagement
                  ? [
                      {
                        id: 'information-management',
                        label: t('nav.informationManagement'),
                        icon: DatabaseIcon,
                      },
                    ]
                  : []),
                {
                  id: 'approval-inbox',
                  label: t('nav.approvalInbox'),
                  icon: InboxIcon,
                  capabilities: ['approval', 'review'] as const,
                },
                {
                  id: 'workflows',
                  label: t('nav.workflows'),
                  icon: ActivityIcon,
                  capabilities: ['workflow'] as const,
                },
                {
                  id: 'my-tasks',
                  label: t('nav.myTasks'),
                  icon: ClockIcon,
                  capabilities: ['tasks'] as const,
                },
                {
                  id: 'reports',
                  label: t('nav.reports'),
                  icon: ActivityIcon,
                  capabilities: [
                    'workflow',
                    'approval',
                    'review',
                    'transmittal',
                    'tasks',
                    'issues',
                    'handover',
                  ] as const,
                },
              ])}
            {hasWorkspace &&
              (canViewWorkspaceMembers || canManageWorkspace || canViewWorkspaceAudit) &&
              renderSection(t('common.projectManagement'), [
                ...(canViewWorkspaceMembers
                  ? [
                      {
                        id: 'members',
                        label: labels?.members ?? t('common.projectMembers'),
                        icon: UsersIcon,
                      },
                    ]
                  : []),
                ...(canViewWorkspaceAudit
                  ? [
                      {
                        id: 'audit',
                        label: labels?.audit ?? t('common.projectAudit'),
                        icon: ActivityIcon,
                      },
                    ]
                  : []),
                ...(canManageWorkspace
                  ? [
                      {
                        id: 'workspace-settings',
                        label: labels?.['workspace-settings'] ?? t('common.projectSettings'),
                        icon: CogIcon,
                      },
                    ]
                  : []),
              ])}
            {hasWorkspace &&
              renderItems([
                { id: 'trash', label: labels?.trash ?? t('nav.trash'), icon: TrashIcon },
              ])}
            <div className="mt-auto border-t border-slate-100 pt-2" />
          </>
        )}
      </nav>

      <div className="shrink-0 border-t border-slate-100 p-2">
        {!collapsed && <p className="px-2 pt-1 text-center text-[10px] text-slate-500">Developed by <a href="https://vannamdigital.top" target="_blank" rel="noopener noreferrer" className="dms-focus hover:text-sky-700">VanNamDigital</a></p>}
        <button type="button" onClick={onToggle} aria-label={collapsed ? t('common.expand') : t('common.collapse')} className={clsx('dms-focus flex w-full items-center rounded-md px-2 py-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700', collapsed ? 'justify-center' : 'gap-2')}>
          {collapsed ? <ChevronRightIcon size={16} /> : <><ChevronLeftIcon size={16} /><span className="text-xs font-medium">{t('common.collapse')}</span></>}
        </button>
      </div>
    </aside>
  );
}

function PersonalStorageWidget({ collapsed, onOpen }: { collapsed: boolean; onOpen: () => void }): JSX.Element {
  const { t } = useI18n();
  const [pool, setPool] = useState<{ usedBytes: string; quotaBytes: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.get('/storage-pools/mine').then((response) => {
      const data = response.data?.data ?? response.data;
      if (!cancelled && data) setPool(data as { usedBytes: string; quotaBytes: string });
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);
  const used = Number(pool?.usedBytes ?? 0);
  const quota = Number(pool?.quotaBytes ?? 0);
  const percentage = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={collapsed ? `${t('common.personalStorage')} ${percentage}%` : undefined}
      className={clsx(
        'dms-focus mb-1 rounded-md text-left hover:bg-slate-50',
        collapsed ? 'flex h-10 w-full items-center justify-center' : 'w-full px-2 py-2',
      )}
    >
      {collapsed ? (
        <DatabaseIcon size={17} className="text-slate-500" />
      ) : (
        <>
          <span className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
            <span>{t('common.personalStorage')}</span>
            <span>{percentage}%</span>
          </span>
          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100">
            <span
              className="block h-full rounded-full bg-sky-600"
              style={{ width: `${percentage}%` }}
            />
          </span>
          <span className="mt-1 block text-[10px] text-slate-400">
            {formatBytes(used)} / {formatBytes(quota)}
          </span>
        </>
      )}
    </button>
  );
}

function NavButton({ item, active, collapsed, onClick }: { item: NavItem; active: boolean; collapsed: boolean; onClick: () => void }): JSX.Element {
  const Icon = item.icon;
  return <button type="button" onClick={onClick} title={collapsed ? item.label : undefined} aria-current={active ? 'page' : undefined} className={clsx('dms-focus group relative flex w-full items-center rounded-md px-2 py-2 text-sm font-medium transition-colors', collapsed ? 'justify-center' : 'gap-3', active ? 'bg-sky-50 text-sky-800' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900')}><Icon size={18} className={clsx('shrink-0 transition-colors', active ? 'text-sky-700' : 'text-slate-400 group-hover:text-slate-600')} />{!collapsed && <span className="truncate">{item.label}</span>}{collapsed && <span className="pointer-events-none absolute left-full z-50 ml-2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100">{item.label}</span>}</button>;
}
