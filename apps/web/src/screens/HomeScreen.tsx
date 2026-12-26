import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Disc3, Heart, Library, Play, Radio, Search, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';

import { AlbumGrid } from '../components/AlbumCard';
import { ArtistCard } from '../components/ArtistCard';
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../components/Feedback';
import { secondaryButtonClass } from '../components/Form';
import { TrackList } from '../components/TrackList';
import { RequestControl } from '../components/RequestControl';
import { useTheme } from '../features/theme/pioneer/ThemeProvider';
import { PioneerHome } from '../features/theme/pioneer/shell/PioneerHome';
import { api, mediaUrl } from '../lib/api';
import type { FollowedRelease, Mix } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import { useRouter } from '../lib/router';

function greetingKey(hour: number) {
  if (hour < 6) return 'home.greeting.night' as const;
  if (hour < 12) return 'home.greeting.morning' as const;
  if (hour < 18) return 'home.greeting.afternoon' as const;
  return 'home.greeting.evening' as const;
}

function SectionHeader({
  eyebrow,
  title,
  action,
}: {
  eyebrow?: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow ? (
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">{eyebrow}</p>
        ) : null}
        <h2 className="mt-0.5 text-lg font-semibold tracking-tight text-text md:text-xl">{title}</h2>
      </div>
      {action}
    </div>
  );
}

function MixCard({ mix, index }: { mix: Mix; index: number }) {
  const { t } = useI18n();
  const { playQueue } = usePlayer();
  const playable = mix.tracks.length > 0;
  const palettes = [
    'from-accent/25 via-surface to-surface',
    'from-cyan/20 via-surface to-surface',
    'from-[#ffb33c]/20 via-surface to-surface',
    'from-[#ff6fb5]/20 via-surface to-surface',
  ];
  return (
    <button
      type="button"
      disabled={!playable}
      onClick={() => playable && playQueue(mix.tracks)}
      className={`group relative min-w-0 overflow-hidden rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent/50 disabled:cursor-default disabled:opacity-60 ${palettes[index % palettes.length]} bg-gradient-to-br`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-bg/50 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
          {mix.kind === 'daily' ? <Disc3 className="size-3" /> : <Sparkles className="size-3" />}
          {t(`home.mixKind.${mix.kind}` as 'home.mixKind.daily')}
        </span>
        <span className="grid size-9 place-items-center rounded-full bg-accent text-black opacity-90 transition-transform group-hover:scale-105">
          <Play className="ml-0.5 size-4 fill-current" />
        </span>
      </div>
      <p className="mt-8 line-clamp-2 text-base font-semibold tracking-tight text-text" title={mix.title}>
        {mix.title}
      </p>
      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">{mix.description}</p>
      <p className="mt-3 font-mono text-[10px] text-faint">
        {t(
          mix.tracks.length === 1 ? 'home.mixTrackCount.one' : 'home.mixTrackCount.other',
          { count: mix.tracks.length },
        )}
      </p>
    </button>
  );
}

function FollowedReleaseCard({ release }: { release: FollowedRelease }) {
  const { t } = useI18n();
  const { navigate } = useRouter();
  const content = (
    <>
      <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-surface-2 text-faint">
        <Radio className="size-4 [grid-area:1/1]" />
        {release.artwork_url ? (
          <img
            src={mediaUrl(release.artwork_url)}
            alt=""
            loading="lazy"
            decoding="async"
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
            className="z-10 size-full object-cover [grid-area:1/1]"
          />
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-text">{release.title}</span>
        <span className="mt-0.5 block truncate text-xs text-muted">
          {release.artist_name}
          {release.year ? ` · ${release.year}` : ''}
          {release.release_type ? ` · ${release.release_type}` : ''}
        </span>
      </span>
      {release.available || !release.mbid ? (
        <span
          className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider ${
            release.available
              ? 'border-success/30 bg-success/10 text-success'
              : 'border-border bg-surface-2 text-faint'
          }`}
        >
          {release.available ? t('home.releaseAvailable') : t('home.releaseMissing')}
        </span>
      ) : (
        <RequestControl
          mbid={release.mbid}
          title={release.title}
          albumId={null}
          state={release.request_state ?? null}
        />
      )}
    </>
  );
  if (release.available && release.album_id) {
    return (
      <button
        type="button"
        onClick={() => navigate(`/albums/${encodeURIComponent(release.album_id ?? '')}`)}
        className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface/70 p-2.5 text-left transition-colors hover:border-accent/50 hover:bg-surface-2"
      >
        {content}
      </button>
    );
  }
  return <div className="flex items-center gap-3 rounded-xl border border-border bg-surface/70 p-2.5">{content}</div>;
}

export function HomeScreen() {
  const { locale, t } = useI18n();
  const user = useAuthUser();
  const { navigate } = useRouter();
  const { fullPioneer } = useTheme();
  const displayName = user.display_name || user.username;

  const homeQuery = useQuery({
    queryKey: ['user', user.id, 'home'],
    queryFn: api.home,
    staleTime: 30_000,
  });

  const favoritesQuery = useQuery({
    queryKey: ['user', user.id, 'favorites'],
    queryFn: api.favorites,
    staleTime: 30_000,
  });

  const mixesQuery = useQuery({
    queryKey: ['user', user.id, 'mixes'],
    queryFn: api.mixes,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const releasesQuery = useQuery({
    queryKey: ['user', user.id, 'followReleases'],
    queryFn: () => api.followReleases(false),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const playlistsQuery = useQuery({
    queryKey: ['user', user.id, 'playlists'],
    queryFn: api.playlists,
    staleTime: 30_000,
    enabled: fullPioneer,
  });

  const favorites = favoritesQuery.data;
  const hasFavorites = Boolean(
    favorites &&
      (favorites.tracks.length > 0 || favorites.albums.length > 0 || favorites.artists.length > 0),
  );

  const dateLabel = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  if (fullPioneer) {
    return (
      <PioneerHome
        displayName={displayName}
        home={homeQuery.data}
        mixes={(mixesQuery.data?.mixes ?? []).filter((mix) => mix.tracks.length > 0)}
        releases={releasesQuery.data?.releases ?? []}
        playlists={playlistsQuery.data?.playlists ?? []}
      >
        {homeQuery.isLoading ? <LoadingBlock label={t('home.loadingHome')} /> : null}
        {homeQuery.isError ? (
          <ErrorBlock error={homeQuery.error} onRetry={() => void homeQuery.refetch()} />
        ) : null}
      </PioneerHome>
    );
  }

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-3xl border border-border bg-surface p-6 md:p-8">
        <div className="bg-grid pointer-events-none absolute inset-y-0 right-0 hidden w-1/2 opacity-40 md:block" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
              {dateLabel}
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-text md:text-4xl">
              {t(greetingKey(new Date().getHours()))}, <span className="text-accent">{displayName}</span>.
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
              {t('home.intro')}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={() => navigate('/library')} className={secondaryButtonClass}>
                <Library className="size-4 text-accent" />
                {t('home.exploreLibrary')}
              </button>
              <button type="button" onClick={() => navigate('/search')} className={secondaryButtonClass}>
                <Search className="size-4 text-accent" />
                {t('home.search')}
              </button>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-border bg-bg/70 p-4">
            <div className="grid size-12 place-items-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
              <Sparkles className="size-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-text">{t('home.phaseMvp')}</p>
              <p className="mt-0.5 text-xs text-faint">
                {favorites
                  ? t(
                      favorites.tracks.length + favorites.albums.length + favorites.artists.length === 1
                        ? 'home.favoritesCount.other'
                        : 'home.favoritesCount.one',
                      {
                        count:
                          favorites.tracks.length +
                          favorites.albums.length +
                          favorites.artists.length,
                      },
                    )
                  : t('home.favoritesLoading')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {mixesQuery.isLoading ? <LoadingBlock label={t('home.mixesLoading')} /> : null}

      {mixesQuery.data && mixesQuery.data.mixes.length > 0 ? (
        <section>
          <SectionHeader eyebrow={t('home.forYou')} title={t('home.mixes')} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {mixesQuery.data.mixes.slice(0, 10).map((mix, index) => (
              <MixCard key={mix.id} mix={mix} index={index} />
            ))}
          </div>
        </section>
      ) : null}

      {releasesQuery.data && releasesQuery.data.followed_count > 0 ? (
        <section>
          <SectionHeader eyebrow={t('home.following')} title={t('home.followedReleases')} />
          {releasesQuery.data.releases.length > 0 ? (
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {releasesQuery.data.releases.slice(0, 12).map((release) => (
                <FollowedReleaseCard key={release.id} release={release} />
              ))}
            </div>
          ) : (
            <EmptyBlock title={t('home.noFollowedReleasesTitle')} description={t('home.noFollowedReleasesDescription')} />
          )}
        </section>
      ) : null}

      {homeQuery.isLoading ? <LoadingBlock label={t('home.loadingHome')} /> : null}

      {homeQuery.isError ? (
        <ErrorBlock error={homeQuery.error} onRetry={() => void homeQuery.refetch()} />
      ) : null}

      {homeQuery.data?.recently_played.length ? (
        <section>
          <SectionHeader
            eyebrow={t('home.resume')}
            title={t('home.recentlyPlayed')}
            action={
              <button
                type="button"
                onClick={() => navigate('/favorites')}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-accent"
              >
                {t('home.yourFavorites')} <ArrowRight className="size-3.5" />
              </button>
            }
          />
          <TrackList tracks={homeQuery.data.recently_played.slice(0, 5)} showAlbum />
        </section>
      ) : null}

      {homeQuery.data ? (
        <>
          <section>
            <SectionHeader
              eyebrow={t('home.library')}
              title={t('home.newReleases')}
              action={
                <button
                  type="button"
                  onClick={() => navigate('/library')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-accent"
                >
                  {t('home.viewAll')} <ArrowRight className="size-3.5" />
                </button>
              }
            />
            {homeQuery.data.recently_added.length > 0 ? (
              <AlbumGrid albums={homeQuery.data.recently_added.slice(0, 10)} />
            ) : (
              <EmptyBlock
                title={t('home.noAlbumsTitle')}
                description={t('home.noAlbumsDescription')}
                icon={<Play className="size-5" />}
              />
            )}
          </section>

          {homeQuery.data.frequent.length > 0 ? (
            <section>
              <SectionHeader eyebrow={t('home.yourClassics')} title={t('home.playedOften')} />
              <AlbumGrid albums={homeQuery.data.frequent.slice(0, 10)} />
            </section>
          ) : null}
        </>
      ) : null}

      <section>
        <SectionHeader
          eyebrow={t('home.yourCollection')}
          title={t('home.favorites')}
          action={
            hasFavorites ? (
              <button
                type="button"
                onClick={() => navigate('/favorites')}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-accent"
              >
                {t('home.allFavorites')} <ArrowRight className="size-3.5" />
              </button>
            ) : undefined
          }
        />
        {favoritesQuery.isLoading ? (
          <LoadingBlock label={t('home.favoritesLoading')} />
        ) : favoritesQuery.isError ? (
          <ErrorBlock
            error={favoritesQuery.error}
            onRetry={() => void favoritesQuery.refetch()}
            compact
          />
        ) : hasFavorites && favorites ? (
          <div className="space-y-5">
            {favorites.tracks.length > 0 ? (
              <TrackList tracks={favorites.tracks.slice(0, 4)} showAlbum />
            ) : null}
            {favorites.albums.length > 0 ? (
              <AlbumGrid albums={favorites.albums.slice(0, 5)} />
            ) : null}
            {favorites.tracks.length === 0 && favorites.albums.length === 0 && favorites.artists.length > 0 ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                {favorites.artists.slice(0, 5).map((artist) => (
                  <ArtistCard key={artist.id} artist={artist} />
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <EmptyBlock
            title={t('home.noFavoritesTitle')}
            description={t('home.noFavoritesDescription')}
            icon={<Heart className="size-5" />}
            action={
              <button type="button" onClick={() => navigate('/library')} className={secondaryButtonClass}>
                <Library className="size-4 text-accent" />
                {t('common.browseLibrary')}
              </button>
            }
          />
        )}
      </section>
    </div>
  );
}
