import { useQuery } from '@tanstack/react-query';
import { Menu, RefreshCw, Search, Wifi, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import { api } from '../lib/api';
import { cn } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useRouter } from '../lib/router';
import { NotificationsBell } from './NotificationsBell';

export function Topbar({ onOpenNav }: { onOpenNav: () => void }) {
  const { t } = useI18n();
  const { navigate, pathname, search } = useRouter();
  const queryParam = pathname === '/search' ? (new URLSearchParams(search).get('q') ?? '') : '';
  const [term, setTerm] = useState(queryParam);

  useEffect(() => {
    setTerm(queryParam);
  }, [queryParam]);

  const healthQuery = useQuery({
    queryKey: ['app', 'health'],
    queryFn: api.health,
    refetchInterval: 15_000,
    retry: false,
  });

  const health = healthQuery.data;
  const healthy = health?.status === 'ok';
  const error = healthQuery.isError;
  const loading = healthQuery.isFetching;
  const label = error
    ? t('topbar.coreOffline')
    : healthy
      ? t('topbar.coreOnline')
      : loading
        ? t('topbar.coreChecking')
        : t('topbar.coreDegraded');

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = term.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  };

  return (
    <header className="z-20 flex h-16 shrink-0 items-center gap-2 border-b border-border bg-bg/90 px-3 sm:gap-3 md:px-8">
      <button
        type="button"
        onClick={onOpenNav}
        aria-label={t('topbar.openNav')}
        className="grid size-10 shrink-0 touch-manipulation place-items-center rounded-xl border border-border bg-surface text-muted transition-colors hover:text-text md:hidden"
      >
        <Menu className="size-4" />
      </button>

      <button
        type="button"
        onClick={() => navigate('/')}
        className="flex items-center gap-2 md:hidden"
        aria-label={t('topbar.homeAria')}
      >
        <span className="grid size-8 place-items-center rounded-lg border border-border-strong bg-surface">
          <span className="font-mono text-sm font-bold text-accent">7</span>
        </span>
      </button>

      <form onSubmit={onSubmit} className="min-w-0 flex-1" role="search">
        <label className="flex h-10 w-full max-w-xl items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm text-muted transition-colors focus-within:border-accent/50">
          <Search className="size-4 shrink-0 text-faint" />
          <span className="sr-only">{t('topbar.searchLabel')}</span>
          <input
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder={t('topbar.searchPlaceholder')}
            className="min-w-0 flex-1 bg-transparent text-sm text-text outline-none placeholder:text-faint"
          />
          {term.trim() ? (
            <kbd className="hidden rounded-md border border-border-strong bg-bg px-1.5 py-0.5 font-mono text-[10px] text-faint sm:inline">
              ↵
            </kbd>
          ) : null}
        </label>
      </form>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        <NotificationsBell />

        <span
          className={cn(
            'hidden items-center gap-1.5 rounded-full border px-2.5 py-1.5 font-mono text-[10px] tracking-wide sm:inline-flex sm:gap-2 sm:px-3 sm:text-[11px]',
            error
              ? 'border-danger/30 bg-danger/10 text-danger'
              : healthy
                ? 'border-success/25 bg-success/10 text-success'
                : 'border-border bg-surface text-muted',
          )}
          title={
            health
              ? t('topbar.healthTitle', {
                  database: health.checks.database,
                  navidrome: health.checks.navidrome,
                  lidarr: health.checks.lidarr,
                })
              : label
          }
        >
          {error ? <WifiOff className="size-3.5" /> : <Wifi className="size-3.5" />}
          <span className="hidden lg:inline">{label}</span>
        </span>

        <button
          type="button"
          onClick={() => void healthQuery.refetch()}
          disabled={loading}
          aria-label={t('topbar.refreshCore')}
          title={t('topbar.refreshCore')}
          className="grid size-10 place-items-center rounded-xl border border-border bg-surface text-muted transition-colors hover:border-border-strong hover:text-text disabled:opacity-50 md:size-9"
        >
          <RefreshCw className={cn('size-4', loading && 'animate-spin')} />
        </button>
      </div>
    </header>
  );
}
