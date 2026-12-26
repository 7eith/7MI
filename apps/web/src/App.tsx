import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, Loader2, RefreshCw, SearchX, X } from 'lucide-react';
import { Suspense, lazy, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { ErrorBlock, LoadingBlock } from './components/Feedback';
import { OfflineBanner } from './components/OfflineBanner';
import { PlayerBar } from './components/PlayerBar';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { ThemeProvider, useTheme } from './features/theme/pioneer/ThemeProvider';
import { api, clearStoredSession, restoreBearerToken } from './lib/api';
import type { PublicConfig, User } from './lib/api';
import { AuthContext } from './lib/auth';
import { clearUserCache } from './lib/cache';
import { I18nProvider, useI18n } from './lib/i18n';
import { PLAYER_CLEAR_EVENT } from './lib/logout';
import { purgeOfflineStorage } from './lib/offline';
import { OfflineProvider } from './lib/offline-context';
import { PlayerProvider } from './lib/player';
import { PreferencesProvider } from './lib/preferences';
import { RouterProvider, useRouter } from './lib/router';
import {
  ChangePasswordScreen,
  LoginScreen,
  SetupScreen,
} from './screens/AuthScreens';

const HomeScreen = lazy(() =>
  import('./screens/HomeScreen').then((module) => ({ default: module.HomeScreen })),
);
const SearchScreen = lazy(() =>
  import('./screens/SearchScreen').then((module) => ({ default: module.SearchScreen })),
);
const LibraryScreen = lazy(() =>
  import('./screens/LibraryScreen').then((module) => ({ default: module.LibraryScreen })),
);
const FavoritesScreen = lazy(() =>
  import('./screens/FavoritesScreen').then((module) => ({ default: module.FavoritesScreen })),
);
const PlaylistsScreen = lazy(() =>
  import('./screens/PlaylistsScreen').then((module) => ({ default: module.PlaylistsScreen })),
);
const PlaylistScreen = lazy(() =>
  import('./screens/PlaylistScreen').then((module) => ({ default: module.PlaylistScreen })),
);
const QueueScreen = lazy(() =>
  import('./screens/QueueScreen').then((module) => ({ default: module.QueueScreen })),
);
const AccountScreen = lazy(() =>
  import('./screens/AccountScreen').then((module) => ({ default: module.AccountScreen })),
);
const SettingsScreen = lazy(() =>
  import('./screens/SettingsScreen').then((module) => ({ default: module.SettingsScreen })),
);
const AdminScreen = lazy(() =>
  import('./screens/AdminScreen').then((module) => ({ default: module.AdminScreen })),
);
const AlbumScreen = lazy(() =>
  import('./screens/AlbumScreen').then((module) => ({ default: module.AlbumScreen })),
);
const ArtistScreen = lazy(() =>
  import('./screens/ArtistScreen').then((module) => ({ default: module.ArtistScreen })),
);
const RequestsScreen = lazy(() =>
  import('./screens/RequestsScreen').then((module) => ({ default: module.RequestsScreen })),
);
const LyricsScreen = lazy(() =>
  import('./screens/LyricsScreen').then((module) => ({ default: module.LyricsScreen })),
);
const PioneerShell = lazy(() =>
  import('./features/theme/pioneer/shell/PioneerShell').then((module) => ({
    default: module.PioneerShell,
  })),
);
const CarScreen = lazy(() =>
  import('./screens/CarScreen').then((module) => ({ default: module.CarScreen })),
);

function Splash({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-4 text-text">
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="grid size-14 place-items-center rounded-2xl border border-border-strong bg-surface shadow-2xl">
          <span className="font-mono text-2xl font-bold text-accent">7</span>
        </span>
        <div className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin text-accent" />
          {label ?? t('app.loading')}
        </div>
      </div>
    </div>
  );
}

const CONFIG_STARTUP_MAX_RETRIES = 60;

function CoreStartingScreen() {
  const { t } = useI18n();
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 8_000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-bg bg-grid px-4 text-text">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute size-72 rounded-full bg-accent/10 blur-3xl"
      />
      <div
        role="status"
        aria-live="polite"
        className="relative flex w-full max-w-md flex-col items-center gap-5 rounded-3xl border border-border bg-surface/90 px-6 py-8 text-center shadow-2xl backdrop-blur"
      >
        <span className="grid size-16 place-items-center rounded-2xl border border-border-strong bg-surface-2 shadow-lg">
          <span className="font-mono text-3xl font-bold text-accent">7</span>
        </span>
        <div className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <Loader2 className="size-5 animate-spin text-accent" />
          {t('app.startingCore')}
        </div>
        <p className="max-w-sm text-sm leading-relaxed text-muted">
          {t('app.startingCoreHint')}
        </p>
        {slow ? (
          <p className="max-w-sm rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs leading-relaxed text-faint">
            {t('app.startingCoreSlowHint')}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function FatalScreen({
  title,
  children,
  onRetry,
}: {
  title: string;
  children: ReactNode;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-4 text-text">
      <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-danger/25 bg-danger/10 text-danger">
            <CircleAlert className="size-5" />
          </span>
          <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
        </div>
        <div className="mt-4 text-sm leading-relaxed text-muted">{children}</div>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-[#d6c2ff]"
          >
            <RefreshCw className="size-4" />
            {t('common.retry')}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function RouteContent({ pathname }: { pathname: string }) {
  const { t } = useI18n();
  const { navigate } = useRouter();
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  if (clean === '/' || clean === '') return <HomeScreen />;
  if (clean === '/search') return <SearchScreen />;
  if (clean === '/library') return <LibraryScreen />;
  if (clean === '/favorites') return <FavoritesScreen />;
  if (clean === '/playlists') return <PlaylistsScreen />;
  if (clean === '/queue') return <QueueScreen />;
  if (clean === '/requests') return <RequestsScreen />;
  if (clean === '/account') return <AccountScreen />;
  if (clean === '/settings') return <SettingsScreen />;
  if (clean === '/admin') return <AdminScreen />;
  if (clean === '/car') return <CarScreen />;
  if (clean === '/lyrics') return <LyricsScreen />;

  const albumMatch = clean.match(/^\/albums\/([^/]+)$/);
  if (albumMatch) return <AlbumScreen key={albumMatch[1]} id={decodeParam(albumMatch[1])} />;

  const artistMatch = clean.match(/^\/artists\/([^/]+)$/);
  if (artistMatch) return <ArtistScreen key={artistMatch[1]} id={decodeParam(artistMatch[1])} />;

  const playlistMatch = clean.match(/^\/playlists\/([^/]+)$/);
  if (playlistMatch)
    return <PlaylistScreen key={playlistMatch[1]} id={decodeParam(playlistMatch[1])} />;

  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-border-strong bg-surface/60 px-4 py-16 text-center">
      <span className="grid size-12 place-items-center rounded-2xl border border-border bg-surface-2 text-faint">
        <SearchX className="size-6" />
      </span>
      <h1 className="mt-4 text-xl font-semibold tracking-tight text-text">{t('app.notFoundTitle')}</h1>
      <p className="mt-1.5 max-w-md text-sm text-muted">
        {t('app.notFoundText')}
      </p>
      <button
        type="button"
        onClick={() => navigate('/')}
        className="mt-5 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-[#d6c2ff]"
      >
        {t('app.backHome')}
      </button>
    </div>
  );
}

function RouteView({ pathname }: { pathname: string }) {
  const { t } = useI18n();
  return (
    <Suspense fallback={<LoadingBlock label={t('app.loading')} />}>
      <RouteContent pathname={pathname} />
    </Suspense>
  );
}

function MainShell() {
  const { t } = useI18n();
  const { pathname } = useRouter();
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navOpen]);

  return (
    <div className="flex h-dvh overflow-hidden bg-bg text-text">
      <div className="hidden h-full shrink-0 md:flex">
        <Sidebar />
      </div>

      {navOpen ? (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label={t('app.navigation')}>
          <button
            type="button"
            aria-label={t('app.closeNavigation')}
            onClick={() => setNavOpen(false)}
            className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
          />
          <div className="relative z-10 flex h-full w-72 max-w-[86vw] bg-surface shadow-2xl">
            <Sidebar onNavigate={() => setNavOpen(false)} />
            <button
              type="button"
              onClick={() => setNavOpen(false)}
              aria-label={t('app.closeNavigation')}
              className="absolute top-4 right-3 grid size-8 place-items-center rounded-lg border border-border bg-surface-2 text-muted transition-colors hover:text-text"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineBanner />
        <Topbar onOpenNav={() => setNavOpen(true)} />

        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1500px] px-4 py-6 pb-10 md:px-8 md:py-8">
            <RouteView pathname={pathname} />

          </div>
        </main>

        <PlayerBar />
      </div>
    </div>
  );
}

function ShellSwitch() {
  const { t } = useI18n();
  const { pathname } = useRouter();
  const { fullPioneer } = useTheme();
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  // Le mode voiture est autonome : pas de barre latérale, pas de player bar.
  if (clean === '/car') {
    return (
      <Suspense fallback={<Splash label={t('car.loading')} />}>
        <CarScreen />
      </Suspense>
    );
  }
  if (fullPioneer) {
    return (
      <Suspense fallback={<Splash />}>
        <PioneerShell>
          <RouteView pathname={pathname} />
        </PioneerShell>
      </Suspense>
    );
  }
  return <MainShell />;
}

function SessionGate({ config }: { config: PublicConfig }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();

  const meQuery = useQuery<User | null>({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        await restoreBearerToken();
        return await api.me();
      } catch (error) {
        if (error instanceof Error && 'status' in error && (error as { status?: number }).status === 401) {
          return null;
        }
        throw error;
      }
    },
    retry: false,
    staleTime: 30_000,
  });

  useEffect(() => {
    const onUnauthorized = () => {
      clearUserCache(queryClient);
      window.dispatchEvent(new CustomEvent(PLAYER_CLEAR_EVENT));
      void clearStoredSession();
      void purgeOfflineStorage();
      queryClient.setQueryData(['auth', 'me'], null);
    };
    window.addEventListener('7mi:unauthorized', onUnauthorized);
    return () => window.removeEventListener('7mi:unauthorized', onUnauthorized);
  }, [queryClient]);

  if (meQuery.isLoading) {
    return <Splash label={t('app.checkingSession')} />;
  }

  if (meQuery.isError) {
    return (
      <FatalScreen
        title={t('app.coreUnreachable')}
        onRetry={() => void meQuery.refetch()}
      >
        <div className="space-y-3">
          <ErrorBlock
            error={meQuery.error}
            onRetry={() => void meQuery.refetch()}
            compact
          />
          <p className="text-xs text-faint">
            {t('app.coreUnreachableHint')}
          </p>
        </div>
      </FatalScreen>
    );
  }

  const user = meQuery.data ?? null;
  if (!user) {
    return <LoginScreen config={config} />;
  }

  if (user.must_change_password) {
    return (
      <AuthContext.Provider value={user}>
        <ChangePasswordScreen user={user} />
      </AuthContext.Provider>
    );
  }

  return (
    <AuthContext.Provider value={user}>
      <OfflineProvider>
        <PreferencesProvider>
          <ThemeProvider>
            <PlayerProvider>
              <ShellSwitch />
            </PlayerProvider>
          </ThemeProvider>
        </PreferencesProvider>
      </OfflineProvider>
    </AuthContext.Provider>
  );
}

function AppRoot() {
  const { t } = useI18n();
  const configQuery = useQuery({
    queryKey: ['app', 'config'],
    queryFn: api.config,
    staleTime: 60_000,
    // Le Core peut être en cours de compilation/démarrage : on réessaie
    // automatiquement (≈ 2 min) en affichant un écran de chargement dédié.
    retry: (failureCount) => failureCount < CONFIG_STARTUP_MAX_RETRIES,
    retryDelay: (attemptIndex) => Math.min(400 * 2 ** Math.min(attemptIndex, 3), 2_000),
  });

  if (configQuery.isLoading) {
    return configQuery.failureCount > 0 ? <CoreStartingScreen /> : <Splash />;
  }

  if (configQuery.isError || !configQuery.data) {
    return (
      <FatalScreen title={t('app.unavailable')} onRetry={() => void configQuery.refetch()}>
        <ErrorBlock
          error={configQuery.error ?? new Error(t('app.configUnavailable'))}
          onRetry={() => void configQuery.refetch()}
          compact
        />
      </FatalScreen>
    );
  }

  const config = configQuery.data;
  if (config.setup_required) {
    return <SetupScreen config={config} />;
  }

  return <SessionGate config={config} />;
}

export function App() {
  return (
    <I18nProvider>
      <RouterProvider>
        <AppRoot />
      </RouterProvider>
    </I18nProvider>
  );
}
