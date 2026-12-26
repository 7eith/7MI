import {
  Car,
  CloudDownload,
  Disc3,
  Heart,
  Home,
  Library,
  ListEnd,
  ListMusic,
  LogOut,
  Search,
  Settings,
  Shield,
  UserRound,
} from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';

import { useAuthUser } from '../lib/auth';
import { cn, initials } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useLogout } from '../lib/logout';
import { usePlayer } from '../lib/player';
import { useRequests } from '../lib/requests';
import { useRouter } from '../lib/router';

interface NavItem {
  label: string;
  to: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  active: boolean;
  badge?: string | number;
}

function isActivePath(pathname: string, to: string): boolean {
  if (to === '/') return pathname === '/';
  if (to === '/library') {
    return (
      pathname === '/library' ||
      pathname.startsWith('/albums/') ||
      pathname.startsWith('/artists/')
    );
  }
  if (to === '/playlists') return pathname === '/playlists' || pathname.startsWith('/playlists/');
  return pathname === to || pathname.startsWith(`${to}/`);
}

function NavRow({
  label,
  to,
  icon: Icon,
  active,
  badge,
  onNavigate,
}: NavItem & { onNavigate?: () => void }) {
  const { navigate } = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        navigate(to);
        onNavigate?.();
      }}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex min-h-11 w-full touch-manipulation items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors',
        active
          ? 'bg-surface-2 text-text ring-1 ring-border'
          : 'text-muted hover:bg-surface-2/70 hover:text-text',
      )}
    >
      <Icon
        className={cn('size-[18px] shrink-0', active ? 'text-accent' : 'text-faint group-hover:text-muted')}
        strokeWidth={1.8}
      />
      <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
      {badge !== undefined && badge !== '' ? (
        <span className="rounded-md bg-surface-3 px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-faint">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useI18n();
  const user = useAuthUser();
  const { pathname, navigate } = useRouter();
  const { queue } = usePlayer();
  const logout = useLogout();
  const pendingApprovals = useRequests().data?.access.pending_approvals;

  const listenNav: NavItem[] = [
    { label: t('nav.home'), to: '/', icon: Home, active: isActivePath(pathname, '/') },
    { label: t('nav.search'), to: '/search', icon: Search, active: isActivePath(pathname, '/search') },
    { label: t('nav.library'), to: '/library', icon: Library, active: isActivePath(pathname, '/library') },
    { label: t('nav.favorites'), to: '/favorites', icon: Heart, active: isActivePath(pathname, '/favorites') },
    {
      label: t('nav.playlists'),
      to: '/playlists',
      icon: ListMusic,
      active: isActivePath(pathname, '/playlists'),
    },
    {
      label: t('nav.queue'),
      to: '/queue',
      icon: ListEnd,
      active: isActivePath(pathname, '/queue'),
      badge: queue.length > 0 ? queue.length : undefined,
    },
    {
      label: t('nav.requests'),
      to: '/requests',
      icon: CloudDownload,
      active: isActivePath(pathname, '/requests'),
    },
    { label: t('nav.car'), to: '/car', icon: Car, active: isActivePath(pathname, '/car') },
  ];

  const accountNav: NavItem[] = [
    { label: t('nav.myAccount'), to: '/account', icon: UserRound, active: isActivePath(pathname, '/account') },
    { label: t('nav.settings'), to: '/settings', icon: Settings, active: isActivePath(pathname, '/settings') },
  ];
  if (user.role === 'admin') {
    accountNav.push({
      label: t('nav.admin'),
      to: '/admin',
      icon: Shield,
      active: isActivePath(pathname, '/admin'),
      badge: pendingApprovals || undefined,
    });
  }

  const displayName = user.display_name || user.username;

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-border bg-surface/70 px-4 py-5">
      <div className="flex items-center gap-3 px-2">
        <button
          type="button"
          onClick={() => {
            navigate('/');
            onNavigate?.();
          }}
          className="flex min-w-0 items-center gap-3 text-left"
          aria-label={t('sidebar.homeAria')}
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border-strong bg-bg">
            <span className="font-mono text-lg font-bold text-accent">7</span>
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold tracking-tight">7MI</span>
            <span className="block truncate text-xs text-faint">{t('sidebar.tagline')}</span>
          </span>
        </button>
      </div>

      <div className="mt-7 min-h-0 flex-1 overflow-y-auto pr-0.5">
        <p className="px-2 font-mono text-[10px] uppercase tracking-[0.18em] text-faint">{t('sidebar.listen')}</p>
        <nav className="mt-2 flex flex-col gap-1">
          {listenNav.map((item) => (
            <NavRow key={item.to} {...item} onNavigate={onNavigate} />
          ))}
        </nav>

        <p className="mt-7 px-2 font-mono text-[10px] uppercase tracking-[0.18em] text-faint">{t('sidebar.account')}</p>
        <nav className="mt-2 flex flex-col gap-1">
          {accountNav.map((item) => (
            <NavRow key={item.to} {...item} onNavigate={onNavigate} />
          ))}
        </nav>
      </div>

      <div className="mt-4 rounded-2xl border border-border bg-bg/70 p-3">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full border border-border-strong bg-surface-2 font-mono text-xs font-semibold text-accent">
            {initials(displayName)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-text">{displayName}</p>
            <p className="truncate font-mono text-[10px] text-faint">
              @{user.username} · {user.role === 'admin' ? 'admin' : t('sidebar.roleMember')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (window.confirm(t('sidebar.logoutConfirm'))) {
                void logout();
              }
            }}
            aria-label={t('sidebar.logout')}
            title={t('sidebar.logout')}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger"
          >
            <LogOut className="size-4" />
          </button>
        </div>
        <div className="mt-3 flex items-center gap-2 border-t border-border pt-3 font-mono text-[10px] uppercase tracking-wider text-faint">
          <Disc3 className="size-3.5" />
          v0.1.0 · phase 5
        </div>
      </div>
    </aside>
  );
}
