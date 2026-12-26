import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Disc3, Play, Shuffle } from 'lucide-react';
import { useEffect, useState } from 'react';

import { EmptyBlock, ErrorBlock, LoadingBlock } from '../components/Feedback';
import { FavoriteButton } from '../components/FavoriteButton';
import { ghostButtonClass, secondaryButtonClass } from '../components/Form';
import { RatingStars } from '../components/RatingStars';
import { TrackList } from '../components/TrackList';
import { useTheme } from '../features/theme/pioneer/ThemeProvider';
import { Artwork } from '../features/theme/pioneer/shell/Artwork';
import { EntityView } from '../features/theme/pioneer/shell/EntityView';
import { api, mediaUrl } from '../lib/api';
import type { Album } from '../lib/api';
import { formatDuration } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import { useRouter } from '../lib/router';

function AlbumArtwork({ album }: { album: Album }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [album.artwork_url]);
  const src = mediaUrl(album.artwork_url);

  return (
    <div className="relative aspect-square w-44 shrink-0 overflow-hidden rounded-3xl border border-border-strong bg-surface-2 shadow-2xl sm:w-56">
      {src && !failed ? (
        <img
          src={src}
          alt={t('album.artworkAlt', { name: album.name })}
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <div className="grid size-full place-items-center bg-gradient-to-br from-surface-2 to-surface-3 text-faint">
          <Disc3 className="size-16" strokeWidth={1.2} />
        </div>
      )}
    </div>
  );
}

export function AlbumScreen({ id }: { id: string }) {
  const { t } = useI18n();
  const { back, navigate } = useRouter();
  const { playQueue } = usePlayer();
  const { fullPioneer } = useTheme();

  const query = useQuery({
    queryKey: ['library', 'album', id],
    queryFn: () => api.album(id),
    staleTime: 60_000,
  });

  const album = query.data?.album;
  const tracks = query.data?.tracks ?? [];

  const playAll = () => {
    if (tracks.length > 0) playQueue(tracks, 0);
  };

  const shuffle = () => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const target = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
    }
    playQueue(shuffled, 0);
  };

  const totalDuration = tracks.reduce((sum, track) => sum + (track.duration ?? 0), 0);
  const firstTrack = tracks[0];
  const quality =
    firstTrack && (firstTrack.suffix || firstTrack.bit_rate)
      ? [firstTrack.suffix?.toUpperCase(), firstTrack.bit_rate ? `${firstTrack.bit_rate} kbps` : null]
          .filter(Boolean)
          .join(' · ')
      : null;

  if (fullPioneer && album) {
    const trackCount = album.song_count ?? tracks.length;
    return (
      <EntityView
        type={t('album.eyebrow')}
        title={album.name}
        artwork={<Artwork url={album.artwork_url} />}
        tracks={tracks}
        favorite={{ kind: 'album', id: album.id }}
        subtitle={
          <>
            <Artwork url={album.artwork_url} />
            {album.artist_id ? (
              <button
                type="button"
                onClick={() => navigate(`/artists/${encodeURIComponent(album.artist_id ?? '')}`)}
              >
                {album.artist ?? t('common.unknownArtist')}
              </button>
            ) : (
              <b>{album.artist ?? t('common.unknownArtist')}</b>
            )}
            <span>
              {[
                album.year,
                t(trackCount === 1 ? 'pioneer.trackCount.one' : 'pioneer.trackCount.other', {
                  count: trackCount,
                }),
                totalDuration > 0 ? formatDuration(totalDuration) : null,
                quality,
              ]
                .filter(Boolean)
                .map((part) => ` · ${part}`)
                .join('')}
            </span>
          </>
        }
      >
        {tracks.length > 0 ? (
          <TrackList tracks={tracks} />
        ) : (
          <EmptyBlock title={t('album.noTracksTitle')} description={t('album.noTracksDescription')} />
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

      {query.isLoading ? <LoadingBlock label={t('album.loading')} /> : null}

      {query.isError ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {album ? (
        <div className="space-y-8">
          <section className="flex flex-col gap-6 sm:flex-row sm:items-end">
            <AlbumArtwork album={album} />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">{t('album.eyebrow')}</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-text md:text-4xl">
                {album.name}
              </h1>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                {album.artist_id ? (
                  <button
                    type="button"
                    onClick={() => navigate(`/artists/${encodeURIComponent(album.artist_id ?? '')}`)}
                    className="font-medium text-text transition-colors hover:text-accent"
                  >
                    {album.artist ?? t('common.unknownArtist')}
                  </button>
                ) : (
                  <span className="font-medium text-text">{album.artist ?? t('common.unknownArtist')}</span>
                )}
                {album.year ? <span className="text-faint">· {album.year}</span> : null}
                <span className="text-faint">
                  ·{' '}
                  {t(
                    (album.song_count ?? tracks.length) === 1
                      ? 'album.trackCount.other'
                      : 'album.trackCount.one',
                    { count: album.song_count ?? tracks.length },
                  )}
                </span>
                {totalDuration > 0 ? (
                  <span className="text-faint">· {formatDuration(totalDuration)}</span>
                ) : null}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-faint">
                {album.genre ? (
                  <span className="rounded-lg border border-border bg-surface px-2 py-1 font-mono text-[10px]">
                    {album.genre}
                  </span>
                ) : null}
                {quality ? (
                  <span className="rounded-lg border border-border bg-surface px-2 py-1 font-mono text-[10px]">
                    {quality}
                  </span>
                ) : null}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={playAll}
                  disabled={tracks.length === 0}
                  className={secondaryButtonClass}
                >
                  <Play className="size-4 fill-accent text-accent" />
                  {t('album.playAlbum')}
                </button>
                <button
                  type="button"
                  onClick={shuffle}
                  disabled={tracks.length < 2}
                  className={secondaryButtonClass}
                >
                  <Shuffle className="size-4 text-accent" />
                  {t('album.shuffle')}
                </button>
                <div className="rounded-xl border border-border bg-surface p-1">
                  <FavoriteButton kind="album" id={album.id} />
                </div>
                <div className="rounded-xl border border-border bg-surface px-2 py-1">
                  <RatingStars kind="album" id={album.id} />
                </div>
              </div>
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold tracking-tight">{t('album.tracks')}</h2>
            {tracks.length > 0 ? (
              <TrackList tracks={tracks} showAlbum={false} />
            ) : (
              <EmptyBlock
                title={t('album.noTracksTitle')}
                description={t('album.noTracksDescription')}
              />
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
