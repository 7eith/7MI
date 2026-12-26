import { ArrowDown, ArrowUp, Disc3, Play, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useTheme } from '../features/theme/pioneer/ThemeProvider';
import { PioneerTrackList } from '../features/theme/pioneer/shell/PioneerTrackList';
import { mediaUrl } from '../lib/api';
import type { Track } from '../lib/api';
import { cn, formatDuration } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import { AddToPlaylistButton } from './AddToPlaylistButton';
import { DownloadButton } from './DownloadButton';
import { FavoriteButton } from './FavoriteButton';
import { RatingStars } from './RatingStars';

function TrackCover({ url, title }: { url: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const src = mediaUrl(url);

  if (!src || failed) {
    return (
      <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-surface-2 text-faint">
        <Disc3 className="size-4" />
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      title={title}
      className="size-9 shrink-0 rounded-lg border border-border object-cover"
    />
  );
}

function NowPlayingBars({ playing }: { playing: boolean }) {
  return (
    <span className="flex h-3.5 items-end gap-[2px]" aria-hidden="true">
      {[0, 1, 2].map((bar) => (
        <span
          key={bar}
          className={cn(
            'w-[3px] rounded-full bg-accent',
            playing ? 'eq-bar-animated' : 'opacity-70',
          )}
          style={{
            height: `${[55, 100, 70][bar]}%`,
            animationDelay: `${bar * 0.16}s`,
          }}
        />
      ))}
    </span>
  );
}

export interface TrackListProps {
  tracks: Track[];
  showAlbum?: boolean;
  showArtwork?: boolean;
  showRating?: boolean;
  busy?: boolean;
  onRemove?: (track: Track, index: number) => void;
  onMove?: (track: Track, index: number, direction: -1 | 1) => void;
}

export function TrackList(props: TrackListProps) {
  const { fullPioneer } = useTheme();
  return fullPioneer ? <PioneerTrackList {...props} /> : <StudioTrackList {...props} />;
}

function StudioTrackList({
  tracks,
  showAlbum = false,
  showArtwork = true,
  showRating = true,
  busy = false,
  onRemove,
  onMove,
}: TrackListProps) {
  const { t } = useI18n();
  const { playQueue, currentTrack, isPlaying } = usePlayer();

  if (tracks.length === 0) return null;

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface">
      {tracks.map((track, index) => {
        const isCurrent = currentTrack?.id === track.id;
        return (
          <div
            key={`${track.id}-${index}`}
            className={cn(
              'group/row cv-row flex items-center gap-2 border-b border-border/70 px-2 py-1.5 last:border-b-0 sm:gap-3 sm:px-3',
              isCurrent && 'bg-accent/[0.06]',
            )}
          >
            <button
              type="button"
              onClick={() => playQueue(tracks, index)}
              aria-label={t('trackList.playAria', { title: track.title })}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1 py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:gap-3"
            >
              <span className="relative grid w-6 shrink-0 place-items-center font-mono text-[11px] text-faint">
                {isCurrent ? (
                  <NowPlayingBars playing={isPlaying} />
                ) : (
                  <>
                    <span className="transition-opacity group-hover/row:opacity-0">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <Play className="absolute hidden size-3.5 fill-accent text-accent group-hover/row:block" />
                  </>
                )}
              </span>

              {showArtwork ? <TrackCover url={track.artwork_url} title={track.title} /> : null}

              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    'block truncate text-sm font-medium',
                    isCurrent ? 'text-accent' : 'text-text',
                  )}
                >
                  {track.title}
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted">
                  {track.artist ?? t('common.unknownArtist')}
                </span>
              </span>
            </button>

            {showAlbum ? (
              <span className="hidden w-40 shrink-0 truncate text-xs text-muted xl:block">
                {track.album ?? '—'}
              </span>
            ) : null}

            {showRating ? (
              <span className="hidden shrink-0 lg:flex">
                <RatingStars kind="track" id={track.id} />
              </span>
            ) : null}

            <span className="flex shrink-0 items-center gap-0.5">
              <DownloadButton track={track} className="hidden sm:grid" />
              <FavoriteButton kind="track" id={track.id} />
              <span className="hidden sm:block">
                <AddToPlaylistButton trackId={track.id} />
              </span>
              {onMove ? (
                <>
                  <button
                    type="button"
                    disabled={busy || index === 0}
                    aria-label={t('trackList.moveUpAria')}
                    title={t('trackList.moveUp')}
                    onClick={() => onMove(track, index, -1)}
                    className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-text disabled:opacity-30"
                  >
                    <ArrowUp className="size-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={t('trackList.moveDownAria')}
                    title={t('trackList.moveDown')}
                    onClick={() => onMove(track, index, 1)}
                    className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-text disabled:opacity-30"
                  >
                    <ArrowDown className="size-4" />
                  </button>
                </>
              ) : null}
              {onRemove ? (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={t('trackList.removeAria', { title: track.title })}
                  title={t('trackList.remove')}
                  onClick={() => onRemove(track, index)}
                  className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-40"
                >
                  <Trash2 className="size-4" />
                </button>
              ) : null}
            </span>

            <span className="hidden w-11 shrink-0 text-right font-mono text-[11px] text-faint sm:block">
              {formatDuration(track.duration)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
