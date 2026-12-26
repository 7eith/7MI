import { useQuery } from '@tanstack/react-query';
import {
  Car,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  House,
  ListMusic,
  Search,
  Settings,
  Shield,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, MouseEvent, ReactNode } from 'react';

import { api } from '../../../../lib/api';
import { useAuthUser } from '../../../../lib/auth';
import { initials } from '../../../../lib/format';
import { useI18n } from '../../../../lib/i18n';
import { usePlayer } from '../../../../lib/player';
import { useRouter } from '../../../../lib/router';
import { LibraryPanel } from './LibraryPanel';
import { NowPlayingPanel } from './NowPlayingPanel';
import { PioneerEngine } from './PioneerEngine';

const ENTITY_PATH = /^\/(albums|artists|playlists)\/.|^\/favorites$/;

/** Les écrans que l'original dessine bord à bord ; les autres gardent leurs marges. */
const FULL_BLEED_PATH = /^\/$|^\/lyrics$|^\/(albums|artists|playlists)\/.|^\/favorites$/;

function GlobalNav() {
  const { t } = useI18n();
  const user = useAuthUser();
  const { pathname, search, navigate, back } = useRouter();
  const query = pathname === '/search' ? (new URLSearchParams(search).get('q') ?? '') : '';
  const [term, setTerm] = useState(query);
  useEffect(() => setTerm(query), [query]);

  const health = useQuery({
    queryKey: ['app', 'health'],
    queryFn: api.health,
    refetchInterval: 15_000,
    retry: false,
  });
  const online = health.data?.status === 'ok';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = term.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  };

  return (
    <div id="global-nav-bar" className="Root__globalNav">
      <div className="p7-nav-side">
        <button type="button" aria-label={t('common.back')} title={t('common.back')} onClick={back}>
          <ChevronLeft />
        </button>
        <button
          type="button"
          aria-label={t('pioneer.forward')}
          title={t('pioneer.forward')}
          onClick={() => window.history.forward()}
        >
          <ChevronRight />
        </button>
        <button type="button" aria-label={t('nav.car')} title={t('nav.car')} onClick={() => navigate('/car')}>
          <Car />
        </button>
      </div>

      <div className="main-globalNav-searchSection p7-nav-center">
        <button
          type="button"
          aria-label={t('nav.home')}
          title={t('nav.home')}
          aria-current={pathname === '/' ? 'page' : undefined}
          onClick={() => navigate('/')}
        >
          <House />
        </button>
        <form role="search" className="main-globalNav-searchInputContainer" onSubmit={submit}>
          <span className="e-101040-form-input-icon--leading">
            <Search />
          </span>
          <input
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            aria-label={t('topbar.searchLabel')}
            placeholder={t('pioneer.searchPlaceholder')}
          />
          <span className="p7-nav-divider" />
          <button
            type="button"
            aria-label={t('nav.library')}
            title={t('nav.library')}
            onClick={() => navigate('/library')}
          >
            <ListMusic />
          </button>
        </form>
      </div>

      <div className="p7-nav-side p7-nav-end">
        <span
          className="p7-nav-status"
          role="img"
          aria-label={online ? t('topbar.coreOnline') : t('topbar.coreOffline')}
          title={online ? t('topbar.coreOnline') : t('topbar.coreOffline')}
        >
          {online || health.isLoading ? <Wifi /> : <WifiOff />}
        </span>
        <button
          type="button"
          aria-label={t('nav.requests')}
          title={t('nav.requests')}
          onClick={() => navigate('/requests')}
        >
          <CloudDownload />
        </button>
        {user.role === 'admin' ? (
          <button type="button" aria-label={t('nav.admin')} title={t('nav.admin')} onClick={() => navigate('/admin')}>
            <Shield />
          </button>
        ) : null}
        <button
          type="button"
          aria-label={t('nav.settings')}
          title={t('nav.settings')}
          onClick={() => navigate('/settings')}
        >
          <Settings />
        </button>
        <button
          type="button"
          className="p7-nav-avatar"
          aria-label={t('nav.myAccount')}
          title={t('nav.myAccount')}
          onClick={() => navigate('/account')}
        >
          {initials(user.display_name || user.username)}
        </button>
      </div>
    </div>
  );
}

/**
 * Commandes que la façade actionne par programme, comme elle le fait avec le
 * lecteur natif de Spotify. Elles restent masquées sous le châssis.
 */
function NativeControls({
  onToggleNowPlaying,
  onTrackMenu,
}: {
  onToggleNowPlaying: () => void;
  onTrackMenu: (event: MouseEvent) => void;
}) {
  const { pathname, navigate, back } = useRouter();
  return (
    <div className="p7-native-controls" inert>
      <button
        type="button"
        data-testid="control-button-queue"
        onClick={() => (pathname === '/queue' ? back() : navigate('/queue'))}
      >
        queue
      </button>
      <button type="button" data-testid="control-button-npv" onClick={onToggleNowPlaying}>
        npv
      </button>
      <button
        type="button"
        data-testid="control-button-connect-picker"
        onClick={() => navigate('/settings')}
      >
        source
      </button>
      <button type="button" data-testid="cover-art-button" onContextMenu={onTrackMenu}>
        track
      </button>
    </div>
  );
}

function TrackMenu({ x, y, onClose }: { x: number; y: number; onClose: () => void }) {
  const { t } = useI18n();
  const { navigate } = useRouter();
  const { currentTrack } = usePlayer();
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    menuRef.current?.querySelector('button')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const entries: Array<[string, string]> = [];
  if (currentTrack?.album_id) {
    entries.push([t('pioneer.goToAlbum'), `/albums/${encodeURIComponent(currentTrack.album_id)}`]);
  }
  if (currentTrack?.artist_id) {
    entries.push([t('pioneer.goToArtist'), `/artists/${encodeURIComponent(currentTrack.artist_id)}`]);
  }
  entries.push([t('player.lyrics'), '/lyrics'], [t('player.queue'), '/queue']);

  return (
    <div
      ref={menuRef}
      role="menu"
      className="p7-track-menu"
      style={{
        left: Math.min(x, window.innerWidth - 220),
        bottom: Math.max(8, window.innerHeight - y),
      }}
    >
      {entries.map(([label, to]) => (
        <button
          key={to}
          type="button"
          role="menuitem"
          onClick={() => {
            navigate(to);
            onClose();
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * Reproduit la structure DOM de Spotify (Root__*, main-*), que la feuille de
 * style PioneerVFD d'origine cible. La façade elle-même est montée par le
 * moteur dans `.Root__now-playing-bar`.
 */
export function PioneerShell({ children }: { children: ReactNode }) {
  const { pathname } = useRouter();
  const [nowPlayingOpen, setNowPlayingOpen] = useState(true);
  const [trackMenu, setTrackMenu] = useState<{ x: number; y: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="Root">
      <div className="Root__top-container" data-now-playing={nowPlayingOpen ? 'open' : 'closed'}>
        <GlobalNav />
        <LibraryPanel />
        <div id="main-view" className="Root__main-view">
          <div className="main-view-container">
            {ENTITY_PATH.test(pathname) ? (
              <div className="main-topBar-container p7-topbar" aria-hidden="true" />
            ) : null}
            <div ref={scrollRef} className="main-view-container__scroll-node">
              <div className="main-view-container__scroll-node-child">
                <main className={FULL_BLEED_PATH.test(pathname) ? undefined : 'p7-page'}>{children}</main>
              </div>
            </div>
          </div>
        </div>
        {nowPlayingOpen ? <NowPlayingPanel /> : null}
        <div className="Root__now-playing-bar">
          <NativeControls
            onToggleNowPlaying={() => setNowPlayingOpen((open) => !open)}
            onTrackMenu={(event) => {
              event.preventDefault();
              setTrackMenu({ x: event.clientX, y: event.clientY });
            }}
          />
        </div>
      </div>
      {trackMenu ? <TrackMenu {...trackMenu} onClose={() => setTrackMenu(null)} /> : null}
      <PioneerEngine />
    </div>
  );
}
