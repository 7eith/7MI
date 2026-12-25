import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Heart, Library, Play, Search, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';

import { AlbumGrid } from '../components/AlbumCard';
import { ArtistCard } from '../components/ArtistCard';
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../components/Feedback';
import { secondaryButtonClass } from '../components/Form';
import { TrackList } from '../components/TrackList';
import { api } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { useI18n } from '../lib/i18n';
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

export function HomeScreen() {
  const { locale, t } = useI18n();
  const user = useAuthUser();
  const { navigate } = useRouter();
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
