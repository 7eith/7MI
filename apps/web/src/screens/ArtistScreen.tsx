import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Disc3, Mic2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { AlbumGrid } from '../components/AlbumCard';
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../components/Feedback';
import { FavoriteButton } from '../components/FavoriteButton';
import { ghostButtonClass } from '../components/Form';
import { RatingStars } from '../components/RatingStars';
import { api, mediaUrl } from '../lib/api';
import type { Artist } from '../lib/api';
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
  const query = useQuery({
    queryKey: ['library', 'artist', id],
    queryFn: () => api.artist(id),
    staleTime: 60_000,
  });

  const artist = query.data?.artist;
  const albums = query.data?.albums ?? [];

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
