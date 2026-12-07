import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { SearchIcon, BellIcon, ChevronDownIcon, ChevronLeftIcon, LogOutIcon, CogIcon, RefreshIcon, MenuIcon, MaximizeIcon, MinimizeIcon, CheckIcon } from './icons';
import { UniversalSearchPalette } from './UniversalSearchPalette';
import { AboutDialog } from './AboutDialog';
import type { Notification } from '../lib/types';
import { formatDateTime, t, LOCALE_LABELS, useI18n } from '../lib/i18n';
import type { SupportedLocale } from '../lib/i18n';

type TopbarProps = {
  profile: { name: string; email: string } | null;
  notifications: Notification[];
  onLogout: () => void;
  onSearch: (query: string) => void;
  searchQuery: string;
  onMarkAllRead: () => void;
  onOpenSidebar?: () => void;
  onOpenSettings?: () => void;
  workspaceName?: string;
  presetName?: string | null;
  activeView?: string;
  folderPath?: string[];
  showViewCrumb?: boolean;
  onGoHome?: () => void;
  appMode?: 'personal' | 'workspace';
  onGoToPersonal?: () => void;
  locale: SupportedLocale;
  timeZone: string;
  onLocaleChange?: (locale: SupportedLocale) => void;
};

type NotificationTab = 'events' | 'security';

function isSecurityNotification(notification: Notification): boolean {
  return (
    notification.type.startsWith('security.') ||
    notification.type.includes('login') ||
    notification.type.includes('session')
  );
}

export function Topbar({
  profile,
  notifications,
  onLogout,
  onSearch,
  searchQuery,
  onMarkAllRead,
  onOpenSidebar,
  onOpenSettings,
  workspaceName,
  presetName,
  activeView,
  folderPath = [],
  showViewCrumb = true,
  onGoHome,
  appMode = 'personal',
  onGoToPersonal,
  locale,
  timeZone,
  onLocaleChange,
}: TopbarProps): JSX.Element {
  const { setLocale } = useI18n();
  const [notifOpen, setNotifOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const eventNotifications = useMemo(
    () => notifications.filter((notification) => !isSecurityNotification(notification)),
    [notifications],
  );
  const unread = eventNotifications.filter((n: Notification) => !n.readAt).length;

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  }, []);

  useEffect(() => {
    const handler = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setUserOpen(false);
        setLangOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    const handleDocumentMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;

      if (notifOpen && notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (userOpen && userRef.current && !userRef.current.contains(target)) {
        setUserOpen(false);
      }
      if (langOpen && langRef.current && !langRef.current.contains(target)) {
        setLangOpen(false);
      }
    };

    document.addEventListener('mousedown', handleDocumentMouseDown);
    return () => document.removeEventListener('mousedown', handleDocumentMouseDown);
  }, [notifOpen, userOpen, langOpen]);

  const initials = profile?.name
    ? profile.name
        .split(' ')
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase()
    : '?';

  const defaultWorkspaceName = t(locale, 'common.personalDrive');
  const defaultViewName = t(locale, 'nav.myFiles');

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 sm:h-14 sm:flex-nowrap sm:gap-3 sm:px-4 sm:py-0">
      <button
        type="button"
        onClick={onOpenSidebar}
        aria-label={t(locale, 'cde.openNavigation')}
        className="dms-icon-button lg:hidden"
      >
        <MenuIcon size={18} />
      </button>

      {appMode === 'workspace' && (
        <button type="button" onClick={onGoToPersonal} aria-label={t(locale, 'common.backToPersonal')} className="dms-button-secondary h-9 shrink-0 max-sm:px-2">
          <ChevronLeftIcon size={15} />
          <span className="hidden sm:inline">{t(locale, 'common.backToPersonal')}</span>
        </button>
      )}

      {appMode === 'workspace' && (
        <div className="order-last flex w-full min-w-0 flex-col justify-center sm:order-none sm:w-auto sm:flex-1 xl:hidden">
          <span className="truncate text-xs font-semibold text-slate-800">
            {workspaceName ?? defaultWorkspaceName}
          </span>
          {presetName && (
            <span className="truncate text-[10px] font-medium text-sky-700">{presetName}</span>
          )}
        </div>
      )}

      <nav
        aria-label={t(locale, 'cde.pageBreadcrumb')}
        className="hidden min-w-0 items-center gap-1 text-xs text-slate-500 xl:flex"
      >
        <button
          type="button"
          className="dms-focus shrink-0 rounded px-1 py-1 hover:text-slate-900"
          onClick={onGoHome}
        >
          {t(locale, 'nav.home')}
        </button>
        <span aria-hidden="true">›</span>
        {appMode === 'personal' ? (
          <span className="font-semibold text-slate-700">{t(locale, 'common.personalDrive')}</span>
        ) : (
          <>
            <span className="max-w-48 truncate font-semibold text-slate-800">{workspaceName ?? defaultWorkspaceName}</span>
            {presetName && <span className="ml-1 max-w-40 truncate rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">{presetName}</span>}
          </>
        )}
        {showViewCrumb && (
          <>
            <span aria-hidden="true">›</span>
            <span className="max-w-32 truncate">{activeView ?? defaultViewName}</span>
          </>
        )}
        {folderPath.map((name, index) => (
          <span key={index} className="contents">
            <span aria-hidden="true">›</span>
            <span title={name} className="max-w-32 truncate font-medium text-slate-700">
              {name}
            </span>
          </span>
        ))}
      </nav>

      <button type="button" className="dms-icon-button md:hidden" aria-label={t(locale, 'common.search')} onClick={() => setSearchOpen(true)}><SearchIcon size={18} /></button>
      <div className="relative hidden min-w-0 flex-1 md:block md:max-w-xl">
        <SearchIcon
          size={16}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearch(e.target.value)}
          className="dms-focus h-9 w-full rounded-md border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 transition-colors placeholder:text-slate-400 focus:border-sky-500 focus:bg-white"
          aria-label={t(locale, 'common.search')}
          placeholder={t(locale, 'topbar.search')}
        />
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? t(locale, 'common.exitFullScreen') : t(locale, 'common.fullScreen')}
          title={isFullscreen ? t(locale, 'common.exitFullScreen') : t(locale, 'common.fullScreen')}
          className="dms-icon-button hidden sm:inline-flex"
        >
          {isFullscreen ? <MinimizeIcon size={18} /> : <MaximizeIcon size={18} />}
        </button>

        {/* Language Switcher */}
        <div className="relative" ref={langRef}>
          <button
            type="button"
            onClick={() => {
              setLangOpen((v: boolean) => !v);
              setNotifOpen(false);
              setUserOpen(false);
            }}
            className="dms-focus flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
            aria-label={t(locale, 'topbar.changeLanguage')}
            aria-expanded={langOpen}
          >
            <span className="hidden text-sm leading-none sm:inline" role="img" aria-label={LOCALE_LABELS[locale].label}>
              {LOCALE_LABELS[locale].flag}
            </span>
            <span className="font-semibold">{LOCALE_LABELS[locale].short}</span>
            <ChevronDownIcon size={12} className="hidden text-slate-400 sm:block" />
          </button>

          {langOpen && (
            <div className="dms-menu absolute right-0 top-full z-40 mt-1.5 w-44 rounded-lg border border-slate-200 bg-white p-1 shadow-lg ring-1 ring-black/5">
              {(Object.entries(LOCALE_LABELS) as [SupportedLocale, (typeof LOCALE_LABELS)[SupportedLocale]][]).map(
                ([code, meta]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setLangOpen(false);
                      if (onLocaleChange) {
                        onLocaleChange(code);
                      } else {
                        setLocale(code);
                      }
                    }}
                    className={clsx(
                      'dms-focus flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                      locale === code
                        ? 'bg-sky-50 font-semibold text-sky-800'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className="text-sm leading-none">{meta.flag}</span>
                      <span>{meta.nativeName}</span>
                    </span>
                    {locale === code && <CheckIcon size={14} className="text-sky-700" />}
                  </button>
                ),
              )}
            </div>
          )}
        </div>

        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v: boolean) => !v);
              setUserOpen(false);
              setLangOpen(false);
            }}
            aria-label={unread > 0 ? t(locale, 'cde.0UnreadNotifications', unread) : t(locale, 'topbar.notifications')}
            aria-expanded={notifOpen}
            className="dms-icon-button relative"
          >
            <BellIcon size={18} />
            {unread > 0 && (
              <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white leading-none">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </button>

          {notifOpen && (
            <NotificationPanel
              notifications={notifications}
              onMarkAllRead={onMarkAllRead}
              locale={locale}
              timeZone={timeZone}
            />
          )}
        </div>

        <div className="relative" ref={userRef}>
          <button
            type="button"
            onClick={() => {
              setUserOpen((v: boolean) => !v);
              setNotifOpen(false);
              setLangOpen(false);
            }}
            className="dms-focus flex h-9 items-center gap-2 rounded-md px-2 text-sm text-slate-700 transition-colors hover:bg-slate-100 max-sm:w-9 max-sm:justify-center max-sm:px-0"
            aria-label={t(locale, 'topbar.userMenu')}
            aria-expanded={userOpen}
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sky-700 text-xs font-semibold text-white">
              {initials}
            </span>
            <span className="hidden max-w-[120px] truncate font-medium sm:block">
              {profile?.name ?? t(locale, 'admin.audit.user')}
            </span>
            <ChevronDownIcon size={14} className="hidden text-slate-400 sm:block" />
          </button>

          {userOpen && (
            <UserMenu
              profile={profile}
              onOpenAbout={() => {
                setUserOpen(false);
                setAboutOpen(true);
              }}
              onOpenSettings={() => {
                setUserOpen(false);
                onOpenSettings?.();
              }}
              onLogout={() => {
                setUserOpen(false);
                onLogout();
              }}
              locale={locale}
            />
          )}
        </div>
      </div>
      <UniversalSearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} onSelect={(hit) => onSearch(hit.fileName)} />
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </header>
  );
}

function NotificationPanel({
  notifications,
  onMarkAllRead,
  locale,
  timeZone,
}: {
  notifications: Notification[];
  onMarkAllRead: () => void;
  locale: SupportedLocale;
  timeZone: string;
}): JSX.Element {
  const [activeTab, setActiveTab] = useState<NotificationTab>('events');
  const eventNotifications = notifications.filter((notification) => !isSecurityNotification(notification));
  const securityNotifications = notifications.filter(isSecurityNotification);
  const visibleNotifications =
    activeTab === 'events' ? eventNotifications : securityNotifications;
  const recent = visibleNotifications.slice(0, 10);

  return (
    <div className="dms-menu fixed left-4 right-4 top-14 z-40 mt-2 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:w-80">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <span className="text-sm font-semibold text-slate-900">{t(locale, 'topbar.notifications')}</span>
        <button
          type="button"
          onClick={onMarkAllRead}
          className="dms-link-button text-xs"
        >
          <RefreshIcon size={12} />
          {t(locale, 'topbar.markAllRead')}
        </button>
      </div>
      <div className="grid grid-cols-2 border-b border-slate-100 p-1 text-xs font-semibold">
        {[
          { id: 'events' as const, label: t(locale, 'topbar.events'), count: eventNotifications.length },
          { id: 'security' as const, label: t(locale, 'topbar.security'), count: securityNotifications.length },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={clsx(
              'dms-focus h-8 rounded-md transition-colors',
              activeTab === tab.id
                ? 'bg-sky-700 text-white'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
            )}
          >
            {tab.label} {tab.count > 0 ? `(${tab.count})` : ''}
          </button>
        ))}
      </div>
      <ul className="max-h-80 overflow-y-auto divide-y divide-slate-50">
        {recent.length === 0 && (
          <li className="px-4 py-6 text-center text-sm text-slate-400">
            {activeTab === 'events' ? t(locale, 'topbar.noEventNotifications') : t(locale, 'topbar.noNotifications')}
          </li>
        )}
        {recent.map((n) => (
          <li
            key={n.id}
            className={clsx(
              'flex gap-3 px-4 py-3 text-sm transition-colors hover:bg-slate-50',
              !n.readAt && 'bg-sky-50/60',
            )}
          >
            <div
              className={clsx(
                'mt-0.5 h-2 w-2 shrink-0 rounded-full',
                n.readAt ? 'bg-slate-300' : 'bg-sky-600',
              )}
            />
            <div className="min-w-0">
              <p className="font-medium text-slate-800 truncate">{n.title}</p>
              <p className="text-slate-500 truncate">{n.message}</p>
              <p className="mt-0.5 text-xs text-slate-400">
                {formatDateTime(n.createdAt, locale, timeZone)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UserMenu({
  profile,
  onOpenSettings,
  onOpenAbout,
  onLogout,
  locale,
}: {
  profile: { name: string; email: string } | null;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
  onLogout: () => void;
  locale: SupportedLocale;
}): JSX.Element {
  return (
    <div className="dms-menu absolute right-0 top-full z-40 mt-2 w-56">
      <div className="border-b border-slate-100 px-4 py-3">
        <p className="text-sm font-semibold text-slate-900 truncate">{profile?.name}</p>
        <p className="text-xs text-slate-500 truncate">{profile?.email}</p>
      </div>
      <div className="p-1">
        <MenuAction icon={CogIcon} label={t(locale, 'nav.settings')} onClick={onOpenSettings} />
        <MenuAction icon={CogIcon} label={locale === 'vi-VN' ? 'Giới thiệu & giấy phép' : 'About & licenses'} onClick={onOpenAbout} />
        <MenuAction icon={LogOutIcon} label={t(locale, 'topbar.signOut')} onClick={onLogout} danger />
      </div>
    </div>
  );
}

function MenuAction({
  icon: Icon,
  label,
  onClick,
  danger,
}: {
  icon: React.FC<{ size?: number; className?: string }>;
  label: string;
  onClick: () => void;
  danger?: boolean;
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'dms-focus flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors',
        danger
          ? 'text-red-600 hover:bg-red-50'
          : 'text-slate-700 hover:bg-slate-100',
      )}
    >
      <Icon size={15} />
      {label}
    </button>
  );
}
