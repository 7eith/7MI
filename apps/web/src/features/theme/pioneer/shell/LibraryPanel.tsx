import { useQuery } from '@tanstack/react-query';
import { List, Maximize2, Plus, Search, Volume2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { api } from '../../../../lib/api';
import { useAuthUser } from '../../../../lib/auth';
import { useI18n } from '../../../../lib/i18n';
import { usePlayer } from '../../../../lib/player';
import { useRouter } from '../../../../lib/router';
import { Artwork, LikedArtwork } from './Artwork';

type LibraryKind = 'playlist' | 'album' | 'artist';

interface LibraryEntry {
  key: string;
  kind: LibraryKind;
  title: string;
  detail: string;
  to: string;
  playing: boolean;
  art: ReactNode;
}

export function LibraryPanel() {
  const { t } = useI18n();
  const user = useAuthUser();
  const { pathname, navigate } = useRouter();
  const { currentTrack } = usePlayer();
  const [kind, setKind] = useState<LibraryKind | null>(null);
  const [filter, setFilter] = useState('');
  const [byName, setByName] = useState(false);

  const playlists = useQuery({
    queryKey: ['user', user.id, 'playlists'],
    queryFn: api.playlists,
    staleTime: 30_000,
  });
  const albums = useQuery({
    queryKey: ['library', 'albums', 'pioneer-panel'],
    queryFn: () => api.albums('newest', 50),
    staleTime: 60_000,
  });
  const artists = useQuery({
    queryKey: ['library', 'artists'],
    queryFn: api.artists,
    staleTime: 60_000,
  });

  const entries = useMemo<LibraryEntry[]>(() => {
    const owner = user.display_name || user.username;
    const all: LibraryEntry[] = [
      {
        key: 'liked',
        kind: 'playlist',
        title: t('pioneer.likedSongs'),
        detail: `${t('common.playlist')} · ${owner}`,
        to: '/favorites',
        playing: false,
        art: <LikedArtwork />,
      },
      ...(playlists.data?.playlists ?? []).map((playlist) => ({
        key: `playlist-${playlist.id}`,
        kind: 'playlist' as const,
        title: playlist.name,
        detail: `${t('common.playlist')} · ${owner}`,
        to: `/playlists/${encodeURIComponent(playlist.id)}`,
        playing: false,
        art: <Artwork url={null} />,
      })),
      ...(albums.data?.albums ?? []).map((album) => ({
        key: `album-${album.id}`,
        kind: 'album' as const,
        title: album.name,
        detail: `${t('albumCard.album')} · ${album.artist ?? t('common.unknownArtist')}`,
        to: `/albums/${encodeURIComponent(album.id)}`,
        playing: currentTrack?.album_id === album.id,
        art: <Artwork url={album.artwork_url} />,
      })),
      ...(artists.data?.artists ?? []).slice(0, 50).map((artist) => ({
        key: `artist-${artist.id}`,
        kind: 'artist' as const,
        title: artist.name,
        detail: t('pioneer.artist'),
        to: `/artists/${encodeURIComponent(artist.id)}`,
        playing: false,
        art: <Artwork url={artist.artwork_url ?? artist.image_url} />,
      })),
    ];
    const needle = filter.trim().toLowerCase();
    const visible = all.filter(
      (entry) =>
        (!kind || entry.kind === kind) &&
        (!needle || `${entry.title} ${entry.detail}`.toLowerCase().includes(needle)),
    );
    return byName ? visible.sort((left, right) => left.title.localeCompare(right.title)) : visible;
  }, [playlists.data, albums.data, artists.data, currentTrack?.album_id, filter, kind, byName, t, user]);

  const chips: Array<[LibraryKind, string]> = [
    ['playlist', t('nav.playlists')],
    ['album', t('common.albums')],
    ['artist', t('common.artists')],
  ];

  return (
    <div className="Root__nav-bar">
      <nav aria-label={t('pioneer.yourLibrary')} className="main-yourLibraryX-library">
        <div className="p7-library-head">
          <button type="button" data-testid="your-library-button" onClick={() => navigate('/library')}>
            <span data-encore-id="text">{t('pioneer.yourLibrary')}</span>
          </button>
          <button
            type="button"
            className="p7-library-create"
            data-testid="create-button"
            aria-label={t('pioneer.create')}
            title={t('pioneer.create')}
            onClick={() => navigate('/playlists')}
          >
            <Plus />
            <span data-encore-id="text">{t('pioneer.create')}</span>
          </button>
          <button
            type="button"
            className="p7-library-expand"
            aria-label={t('common.browseLibrary')}
            title={t('common.browseLibrary')}
            onClick={() => navigate('/library')}
          >
            <Maximize2 />
          </button>
        </div>

        <div className="main-yourLibraryX-filterArea p7-library-chips">
          {chips.map(([value, label]) => (
            <button
              key={value}
              type="button"
              data-encore-id="chip"
              aria-pressed={kind === value}
              onClick={() => setKind(kind === value ? null : value)}
            >
              <span className="e-101040-legacy-chip__inner">{label}</span>
            </button>
          ))}
        </div>

        <div className="p7-library-tools">
          <div className="x-filterBox-filterInputContainer">
            <span className="x-filterBox-searchIconContainer">
              <Search />
            </span>
            <input
              type="text"
              className="x-filterBox-filterInput"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              aria-label={t('pioneer.filterLibrary')}
              placeholder={t('pioneer.filterLibrary')}
            />
          </div>
          <button type="button" data-testid="library-recents" onClick={() => setByName((value) => !value)}>
            <span data-encore-id="text">{byName ? t('pioneer.byName') : t('pioneer.recents')}</span>
            <List />
          </button>
        </div>

        <ul className="main-rootlist-wrapper p7-library-list">
          {entries.map((entry) => (
            <li key={entry.key} className="main-yourLibraryX-listItem">
              <button
                type="button"
                title={entry.title}
                aria-current={pathname === entry.to ? 'page' : undefined}
                onClick={() => navigate(entry.to)}
              >
                {entry.art}
                <span className="p7-library-text">
                  <span className="p7-library-title">{entry.title}</span>
                  <span className="p7-library-detail">{entry.detail}</span>
                </span>
                {entry.playing ? <Volume2 className="p7-library-playing" /> : null}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
