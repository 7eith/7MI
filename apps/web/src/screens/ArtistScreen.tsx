import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Disc3, Mic2, UserCheck, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';

import { AlbumGrid } from '../components/AlbumCard';
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../components/Feedback';
import { FavoriteButton } from '../components/FavoriteButton';
import { ghostButtonClass } from '../components/Form';
import { RatingStars } from '../components/RatingStars';
import { useTheme } from '../features/theme/pioneer/ThemeProvider';
import { Artwork } from '../features/theme/pioneer/shell/Artwork';
import { EntityView } from '../features/theme/pioneer/shell/EntityView';
import { api, mediaUrl } from '../lib/api';
import type { Artist } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { initials } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useRouter } from '../lib/router';

function ArtistPortrait({ artist }: { artist: Artist }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [artist.artwork_url, artist.image_url]);
  const src = mediaUrl(artist.artwork_url ?? artist.image_url);

  return (
    <div className="relative size-36 shrink-0 overflow-hidden rounded-full border border-border-strong bg-surface-2 shadow-2xl sm:size-44">
      {src && !failed ? (
        <img
          src={src}
          alt={t('artist.portraitAlt', { name: artist.name })}
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <div className="grid size-full place-items-center bg-gradient-to-br from-surface-2 to-surface-3 font-mono text-4xl font-semibold text-accent">
          {artist.name ? initials(artist.name) : <Mic2 className="size-12 text-faint" />}
        </div>
      )}
    </div>
  );
}

export function ArtistScreen({ id }: { id: string }) {
  const { t } = useI18n();
  const { back } = useRouter();
  const { fullPioneer } = useTheme();
  const user = useAuthUser();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['library', 'artist', id],
    queryFn: () => api.artist(id),
    staleTime: 60_000,
  });
  const followsQuery = useQuery({
    queryKey: ['user', user.id, 'follows'],
    queryFn: api.follows,
    staleTime: 60_000,
    retry: false,
  });

  const artist = query.data?.artist;
  const albums = query.data?.albums ?? [];
  const following = Boolean(
    followsQuery.data?.followed.some((entry) => entry.artist_id === id),
  );
  const followMutation = useMutation({
    mutationFn: () =>
      api.toggleFollow({
        artist_id: id,
        artist_name: artist?.name,
        mbid: artist?.music_brainz_id ?? null,
        following: !following,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['user', user.id, 'follows'] });
      void queryClient.invalidateQueries({ queryKey: ['user', user.id, 'followReleases'] });
    },
  });

  if (fullPioneer && artist) {
    const albumCount = artist.album_count ?? albums.length;
    return (
      <EntityView
        type={t('artist.eyebrow')}
        title={artist.name}
        artwork={<Artwork url={artist.artwork_url ?? artist.image_url} />}
        tracks={[]}
        favorite={{ kind: 'artist', id: artist.id }}
        subtitle={
          <span>
            {t(albumCount === 1 ? 'pioneer.albumCount.one' : 'pioneer.albumCount.other', {
              count: albumCount,
            })}
          </span>
        }
        actions={
          <button
            type="button"
            className="p7-outline"
            aria-pressed={following}
            disabled={followMutation.isPending}
            onClick={() => followMutation.mutate()}
          >
            {following ? t('artist.following') : t('artist.follow')}
          </button>
        }
      >
        <h2>{t('artist.discography')}</h2>
        {albums.length > 0 ? (
          <AlbumGrid albums={albums} />
        ) : (
          <EmptyBlock title={t('artist.noAlbumsTitle')} description={t('artist.noAlbumsDescription')} />
        )}
      </EntityView>
    );
  }

  return (
    <div>
      <button type="button" onClick={back} className={`${ghostButtonClass} -ml-2 mb-5`}>
        <ArrowLeft className="size-4" />
        {t('common.back')}
      </button>

      {query.isLoading ? <LoadingBlock label={t('artist.loading')} /> : null}

      {query.isError ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {artist ? (
        <div className="space-y-8">
          <section className="flex flex-col items-start gap-6 sm:flex-row sm:items-end">
            <ArtistPortrait artist={artist} />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">{t('artist.eyebrow')}</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-text md:text-4xl">
                {artist.name}
              </h1>
              <p className="mt-2 text-sm text-muted">
                {t(
                  (artist.album_count ?? albums.length) === 1
                    ? 'artist.albumCountLibrary.other'
                    : 'artist.albumCountLibrary.one',
                  { count: artist.album_count ?? albums.length },
                )}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <div className="rounded-xl border border-border bg-surface p-1">
                  <FavoriteButton kind="artist" id={artist.id} />
                </div>
                <div className="rounded-xl border border-border bg-surface px-2 py-1">
                  <RatingStars kind="artist" id={artist.id} />
                </div>
                <button
                  type="button"
                  onClick={() => followMutation.mutate()}
                  disabled={followMutation.isPending}
                  aria-pressed={following}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition-colors disabled:opacity-50 ${
                    following
                      ? 'border-accent/50 bg-accent/15 text-accent'
                      : 'border-border bg-surface text-text hover:border-border-strong hover:bg-surface-2'
                  }`}
                >
                  {following ? (
                    <UserCheck className="size-4" />
                  ) : (
                    <UserPlus className="size-4" />
                  )}
                  {following ? t('artist.following') : t('artist.follow')}
                </button>
                {followMutation.isError ? (
                  <span className="text-xs text-danger">{t('artist.followError')}</span>
                ) : null}
              </div>
            </div>
          </section>

          <section>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold tracking-tight">
              <Disc3 className="size-4 text-accent" />
              {t('artist.discography')}
            </h2>
            {albums.length > 0 ? (
              <AlbumGrid albums={albums} />
            ) : (
              <EmptyBlock
                title={t('artist.noAlbumsTitle')}
                description={t('artist.noAlbumsDescription')}
              />
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
