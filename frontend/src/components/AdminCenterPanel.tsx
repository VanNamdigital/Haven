import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { clsx } from 'clsx';
import { useDialog, useToast } from './AppFeedback';
import {
  ShieldIcon,
  UsersIcon,
  WorkspaceIcon,
  ActivityIcon,
  AlertTriangleIcon,
  LockIcon,
  RefreshIcon,
  CogIcon,
} from './icons';
import { UserAdminPanel } from './admin/UserAdminPanel';
import { WorkspaceAdminPanel } from './admin/WorkspaceAdminPanel';
import { QuotaAdminPanel } from './admin/QuotaAdminPanel';
import { PolicyAdminPanel } from './admin/PolicyAdminPanel';
import { AuditAdminPanel } from './admin/AuditAdminPanel';
import { AntivirusAdminPanel } from './admin/AntivirusAdminPanel';
import { SpecialAccessAdminPanel } from './admin/SpecialAccessAdminPanel';
import { DrReportsAdminPanel } from './admin/DrReportsAdminPanel';
import { PluginAdminPanel } from './admin/PluginAdminPanel';
import { useI18n, type TranslationKey } from '../lib/i18n';
import { PresetListPage } from '../features/presets/PresetListPage';
import { PresetBuilder } from '../features/presets/PresetBuilder';
import type { PresetDto } from '../features/presets/presetTypes';

type AdminTab = 'users' | 'workspaces' | 'presets' | 'plugins' | 'quotas' | 'policies' | 'audit' | 'antivirus' | 'special-access' | 'dr';

const TAB_KEYS: Record<AdminTab, TranslationKey> = {
  users: 'admin.tabUsers',
  workspaces: 'admin.tabWorkspaces',
  presets: 'admin.tabPresets',
  plugins: 'admin.tabPlugins',
  quotas: 'admin.tabQuotas',
  policies: 'admin.tabPolicies',
  audit: 'admin.tabAudit',
  antivirus: 'admin.tabAntivirus',
  'special-access': 'admin.tabSpecialAccess',
  dr: 'admin.tabDr',
};

function SkeletonBlocks(): JSX.Element {
  return (
    <div className="space-y-3 p-4">
      <div className="dms-skeleton h-10 w-2/3" />
      <div className="dms-skeleton h-16 w-full" />
      <div className="dms-skeleton h-16 w-full" />
      <div className="dms-skeleton h-16 w-5/6" />
    </div>
  );
}

function ErrorBlock({
  title,
  error,
  onRetry,
}: {
  title: string;
  error: string;
  onRetry: () => void;
}): JSX.Element {
  const { t, locale } = useI18n();
  return (
    <div className="m-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      <div className="flex items-center gap-2 font-semibold">
        <AlertTriangleIcon size={16} />
        {title}
      </div>
      <p className="mt-1 text-red-600">{error}</p>
      <button type="button" className="dms-button-secondary mt-3" onClick={onRetry}>
        <RefreshIcon size={14} />
        {t(locale, 'common.retry')}
      </button>
    </div>
  );
}

export function AdminCenterPanel(): JSX.Element {
  const { t, locale } = useI18n();
  const dialog = useDialog();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [tabLoading, setTabLoading] = useState<Record<AdminTab, boolean>>({
    users: false,
    workspaces: false,
    presets: false,
    plugins: false,
    quotas: false,
    policies: false,
    audit: false,
    antivirus: false,
    'special-access': false,
    dr: false,
  });
  const [tabError, setTabError] = useState<Record<AdminTab, string | null>>({
    users: null,
    workspaces: null,
    presets: null,
    plugins: null,
    quotas: null,
    policies: null,
    audit: null,
    antivirus: null,
    'special-access': null,
    dr: null,
  });
  const [renderedTabs, setRenderedTabs] = useState<Set<AdminTab>>(new Set(['users']));
  const [editingPreset, setEditingPreset] = useState<PresetDto | null | undefined>(undefined);

  const setLoading = useCallback(
    (tab: AdminTab, loading: boolean) =>
      setTabLoading((prev) => (prev[tab] === loading ? prev : { ...prev, [tab]: loading })),
    [],
  );
  const setError = useCallback(
    (tab: AdminTab, error: string | null) =>
      setTabError((prev) => (prev[tab] === error ? prev : { ...prev, [tab]: error })),
    [],
  );

  const loadingCallbacks = useMemo(() => {
    const entries = (Object.keys(TAB_KEYS) as AdminTab[]).map(
      (tab) => [tab, (loading: boolean) => setLoading(tab, loading)] as const,
    );
    return Object.fromEntries(entries) as Record<AdminTab, (loading: boolean) => void>;
  }, [setLoading]);

  const errorCallbacks = useMemo(() => {
    const entries = (Object.keys(TAB_KEYS) as AdminTab[]).map(
      (tab) => [tab, (error: string | null) => setError(tab, error)] as const,
    );
    return Object.fromEntries(entries) as Record<AdminTab, (error: string | null) => void>;
  }, [setError]);

  useEffect(() => {
    setRenderedTabs((prev) => new Set([...prev, activeTab]));
  }, [activeTab]);

  const handleRetry = useCallback(
    (tab: AdminTab) => {
      setError(tab, null);
      setRenderedTabs((prev) => {
        const next = new Set(prev);
        next.delete(tab);
        return next;
      });
      window.setTimeout(() => {
        setRenderedTabs((prev) => new Set([...prev, tab]));
      }, 50);
    },
    [setError],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="dms-panel-muted flex flex-wrap gap-2 p-2">
        {(Object.entries(TAB_KEYS) as [AdminTab, TranslationKey][]).map(([tabId, key]) => {
          const icons: Record<AdminTab, React.FC<{ size?: number; className?: string }>> = {
            users: UsersIcon,
            workspaces: WorkspaceIcon,
            presets: CogIcon,
            plugins: CogIcon,
            quotas: ActivityIcon,
            policies: ShieldIcon,
            audit: LockIcon,
            antivirus: AlertTriangleIcon,
            'special-access': ShieldIcon,
            dr: ActivityIcon,
          };
          const TabIcon = icons[tabId];
          return (
            <button
              key={tabId}
              type="button"
              className={clsx(
                'dms-focus rounded-md px-3 py-2 text-sm font-semibold transition-colors',
                activeTab === tabId
                  ? 'bg-white text-sky-800 shadow-sm ring-1 ring-slate-200'
                  : 'text-slate-600 hover:bg-white/70',
              )}
              onClick={() => setActiveTab(tabId)}
            >
              <TabIcon size={14} className="mr-1.5 inline-block" />
              {t(locale, key)}
            </button>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {renderedTabs.has('plugins') && <div className={clsx(activeTab === 'plugins' ? '' : 'hidden')}><PluginAdminPanel /></div>}
        {tabLoading[activeTab] && !renderedTabs.has(activeTab) && <SkeletonBlocks />}

        {tabError[activeTab] && (
          <ErrorBlock
            title={`Failed to load ${activeTab}`}
            error={tabError[activeTab] ?? 'Unknown error'}
            onRetry={() => handleRetry(activeTab)}
          />
        )}

        {renderedTabs.has('users') && (
          <div className={clsx(activeTab === 'users' ? '' : 'hidden')}>
            <UserAdminPanel
              dialog={dialog}
              showToast={showToast}
              onLoading={loadingCallbacks.users}
              onError={errorCallbacks.users}
            />
          </div>
        )}

        {renderedTabs.has('workspaces') && (
          <div className={clsx(activeTab === 'workspaces' ? '' : 'hidden')}>
            <WorkspaceAdminPanel
              dialog={dialog}
              showToast={showToast}
              onLoading={loadingCallbacks.workspaces}
              onError={errorCallbacks.workspaces}
            />
          </div>
        )}

        {renderedTabs.has('presets') && (
          <div className={clsx(activeTab === 'presets' ? '' : 'hidden', 'p-4')}>
            {editingPreset !== undefined ? (
              <PresetBuilder
                key={editingPreset?.id ?? 'new-preset'}
                preset={editingPreset}
                onSaved={() => {
                  setEditingPreset(undefined);
                  showToast({ tone: 'success', title: t(locale, 'preset.saved') });
                }}
                onClose={() => setEditingPreset(undefined)}
              />
            ) : (
              <PresetListPage
                onOpenBuilder={(preset) => setEditingPreset(preset ?? null)}
                onSelect={(preset) => setEditingPreset(preset)}
              />
            )}
          </div>
        )}

        {renderedTabs.has('quotas') && (
          <div className={clsx(activeTab === 'quotas' ? '' : 'hidden')}>
            <QuotaAdminPanel
              showToast={showToast}
              onLoading={loadingCallbacks.quotas}
              onError={errorCallbacks.quotas}
            />
          </div>
        )}

        {renderedTabs.has('policies') && (
          <div className={clsx(activeTab === 'policies' ? '' : 'hidden')}>
            <PolicyAdminPanel
              showToast={showToast}
              onLoading={loadingCallbacks.policies}
              onError={errorCallbacks.policies}
            />
          </div>
        )}

        {renderedTabs.has('audit') && (
          <div className={clsx(activeTab === 'audit' ? '' : 'hidden')}>
            <AuditAdminPanel
              showToast={showToast}
              onLoading={loadingCallbacks.audit}
              onError={errorCallbacks.audit}
            />
          </div>
        )}

        {renderedTabs.has('antivirus') && (
          <div className={clsx(activeTab === 'antivirus' ? '' : 'hidden')}>
            <AntivirusAdminPanel
              dialog={dialog}
              showToast={showToast}
              onLoading={loadingCallbacks.antivirus}
              onError={errorCallbacks.antivirus}
            />
          </div>
        )}

        {renderedTabs.has('special-access') && (
          <div className={clsx(activeTab === 'special-access' ? '' : 'hidden')}>
            <SpecialAccessAdminPanel
              dialog={dialog}
              showToast={showToast}
              onLoading={loadingCallbacks['special-access']}
              onError={errorCallbacks['special-access']}
            />
          </div>
        )}

        {renderedTabs.has('dr') && (
          <div className={clsx(activeTab === 'dr' ? '' : 'hidden')}>
            <DrReportsAdminPanel
              onLoading={loadingCallbacks.dr}
              onError={errorCallbacks.dr}
            />
          </div>
        )}
      </div>
    </div>
  );
}
