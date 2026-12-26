import { useQuery } from '@tanstack/react-query';
import { Disc3, Heart, Library, Mic2, Music2, Play } from 'lucide-react';
import { useState } from 'react';

import { AlbumGrid } from '../components/AlbumCard';
import { ArtistCard } from '../components/ArtistCard';
import { EmptyBlock, ErrorBlock, LoadingBlock, PageHeader } from '../components/Feedback';
import { secondaryButtonClass } from '../components/Form';
import { TrackList } from '../components/TrackList';
import { useTheme } from '../features/theme/pioneer/ThemeProvider';
import { LikedArtwork } from '../features/theme/pioneer/shell/Artwork';
import { EntityView } from '../features/theme/pioneer/shell/EntityView';
import { api } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { cn } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import { useRouter } from '../lib/router';

type FavoriteFilter = 'all' | 'tracks' | 'albums' | 'artists';

export function FavoritesScreen() {
  const { t } = useI18n();
  const user = useAuthUser();
  const { navigate } = useRouter();
  const { playQueue } = usePlayer();
  const { fullPioneer } = useTheme();
  const [filter, setFilter] = useState<FavoriteFilter>('all');

  const query = useQuery({
    queryKey: ['user', user.id, 'favorites'],
    queryFn: api.favorites,
    staleTime: 30_000,
  });

  const tracks = query.data?.tracks ?? [];
  const albums = query.data?.albums ?? [];
  const artists = query.data?.artists ?? [];
  const total = tracks.length + albums.length + artists.length;

  const tabs: Array<{ id: FavoriteFilter; label: string; count: number }> = [
    { id: 'all', label: t('common.all'), count: total },
    { id: 'tracks', label: t('common.tracks'), count: tracks.length },
    { id: 'albums', label: t('common.albums'), count: albums.length },
    { id: 'artists', label: t('common.artists'), count: artists.length },
  ];

  const showTracks = filter === 'all' || filter === 'tracks';
  const showAlbums = filter === 'all' || filter === 'albums';
  const showArtists = filter === 'all' || filter === 'artists';

  if (fullPioneer && query.data) {
    return (
      <EntityView
        type={t('common.playlist')}
        title={t('pioneer.likedSongs')}
        artwork={<LikedArtwork />}
        tracks={tracks}
        subtitle={
          <>
            <b>{user.display_name || user.username}</b>
            <span>
              {` · ${t(tracks.length === 1 ? 'pioneer.trackCount.one' : 'pioneer.trackCount.other', {
                count: tracks.length,
              })}`}
            </span>
          </>
        }
      >
        {total === 0 ? (
          <EmptyBlock title={t('favorites.emptyTitle')} description={t('favorites.emptyDescription')} />
        ) : null}
        <TrackList tracks={tracks} showAlbum />
        {albums.length > 0 ? (
          <>
            <h2>{t('common.albums')}</h2>
            <AlbumGrid albums={albums} />
          </>
        ) : null}
        {artists.length > 0 ? (
          <>
            <h2>{t('common.artists')}</h2>
            <div className="p7-card-grid">
              {artists.map((artist) => (
                <ArtistCard key={artist.id} artist={artist} />
              ))}
            </div>
          </>
        ) : null}
      </EntityView>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={t('favorites.eyebrow')}
        title={t('favorites.title')}
        subtitle={t('favorites.subtitle')}
        actions={
          tracks.length > 0 ? (
            <button
              type="button"
              onClick={() => playQueue(tracks, 0)}
              className={secondaryButtonClass}
            >
              <Play className="size-4 fill-accent text-accent" />
              {t('favorites.playTracks')}
            </button>
          ) : undefined
        }
      />

      {query.isLoading ? <LoadingBlock label={t('home.favoritesLoading')} /> : null}

      {query.isError ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {query.data && total === 0 ? (
        <EmptyBlock
          title={t('favorites.emptyTitle')}
          description={t('favorites.emptyDescription')}
          icon={<Heart className="size-5" />}
          action={
            <button type="button" onClick={() => navigate('/library')} className={secondaryButtonClass}>
              <Library className="size-4 text-accent" />
              {t('common.browseLibrary')}
            </button>
          }
        />
      ) : null}

      {query.data && total > 0 ? (
        <div className="space-y-7">
          <div className="flex flex-wrap gap-1 rounded-2xl border border-border bg-surface p-1.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                aria-pressed={filter === tab.id}
                className={cn(
                  'inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                  filter === tab.id
                    ? 'bg-surface-3 text-text ring-1 ring-border-strong'
                    : 'text-muted hover:bg-surface-2 hover:text-text',
                )}
              >
                {tab.label}
                <span className="font-mono text-[10px] text-faint">{tab.count}</span>
              </button>
            ))}
          </div>

          {showTracks && tracks.length > 0 ? (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold tracking-tight">
                <Music2 className="size-4 text-accent" /> {t('common.tracks')}
              </h2>
              <TrackList tracks={tracks} showAlbum />
            </section>
          ) : null}

          {showAlbums && albums.length > 0 ? (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold tracking-tight">
                <Disc3 className="size-4 text-accent" /> {t('common.albums')}
              </h2>
              <AlbumGrid albums={albums} />
            </section>
          ) : null}

          {showArtists && artists.length > 0 ? (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold tracking-tight">
                <Mic2 className="size-4 text-accent" /> {t('common.artists')}
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {artists.map((artist) => (
                  <ArtistCard key={artist.id} artist={artist} />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
