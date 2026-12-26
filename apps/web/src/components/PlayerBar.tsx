import {
  Captions,
  Disc3,
  ListMusic,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import { mediaUrl } from '../lib/api';
import { cn, formatDuration } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { usePlayer, usePlayerProgress } from '../lib/player';
import { useRouter } from '../lib/router';
import { AddToPlaylistButton } from './AddToPlaylistButton';
import { FavoriteButton } from './FavoriteButton';
import { LyricsPanel } from './LyricsPanel';

function NowPlayingCover({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const src = mediaUrl(url);
  if (!src || failed) {
    return (
      <div className="grid size-12 shrink-0 place-items-center rounded-xl border border-border-strong bg-surface-2 text-faint md:size-14">
        <Disc3 className="size-5" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      onError={() => setFailed(true)}
      className="size-12 shrink-0 rounded-xl border border-border-strong object-cover md:size-14"
    />
  );
}

export function PlayerBar() {
  const { t } = useI18n();
  const {
    currentTrack,
    isPlaying,
    volume,
    queue,
    togglePlay,
    next,
    prev,
    seek,
    setVolume,
  } = usePlayer();
  const { currentTime, duration } = usePlayerProgress();
  const { navigate } = useRouter();
  const [mobileSeeking, setMobileSeeking] = useState<number | null>(null);
  const [lyricsOpen, setLyricsOpen] = useState(false);

  const totalDuration = duration > 0 ? duration : (currentTrack?.duration ?? 0);
  const displayedTime = mobileSeeking ?? currentTime;

  if (!currentTrack) {
    return (
      <footer className="pb-safe shrink-0 border-t border-border bg-surface/95">
        <div className="mx-auto flex h-[68px] max-w-[1600px] items-center gap-3 px-4 md:h-[84px] md:px-6">
          <div className="grid size-11 place-items-center rounded-xl border border-border bg-surface-2 text-faint">
            <Disc3 className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted">{t('player.noTrack')}</p>
            <p className="mt-0.5 truncate text-xs text-faint">
              {t('player.noTrackHint')}
            </p>
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="pb-safe shrink-0 border-t border-border bg-surface/95">
      <div className="mx-auto max-w-[1600px] px-3 py-2.5 md:px-6 md:py-3">
        <div className="flex items-center gap-3 md:gap-5">
          {/* Infos piste */}
          <div className="flex min-w-0 flex-1 items-center gap-3 md:w-64 md:flex-none">
            <NowPlayingCover url={currentTrack.artwork_url} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-text" title={currentTrack.title}>
                {currentTrack.title}
              </p>
              {currentTrack.artist_id ? (
                <button
                  type="button"
                  onClick={() => navigate(`/artists/${encodeURIComponent(currentTrack.artist_id ?? '')}`)}
                  className="mt-0.5 block max-w-full truncate text-xs text-muted transition-colors hover:text-accent"
                >
                  {currentTrack.artist ?? t('common.unknownArtist')}
                </button>
              ) : (
                <p className="mt-0.5 truncate text-xs text-muted">
                  {currentTrack.artist ?? t('common.unknownArtist')}
                </p>
              )}
            </div>
          </div>

          {/* Contrôles mobiles */}
          <div className="flex shrink-0 items-center gap-0.5 md:hidden">
            <button
              type="button"
              onClick={prev}
              aria-label={t('player.previous')}
              className="grid size-10 touch-manipulation place-items-center rounded-lg text-muted hover:text-text"
            >
              <SkipBack className="size-4 fill-current" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? t('player.pause') : t('player.play')}
              className="grid size-11 touch-manipulation place-items-center rounded-full bg-accent text-black shadow-lg shadow-accent/20"
            >
              {isPlaying ? (
                <Pause className="size-4 fill-current" />
              ) : (
                <Play className="ml-0.5 size-4 fill-current" />
              )}
            </button>
            <button
              type="button"
              onClick={next}
              aria-label={t('player.next')}
              className="grid size-10 touch-manipulation place-items-center rounded-lg text-muted hover:text-text"
            >
              <SkipForward className="size-4 fill-current" />
            </button>
            <button
              type="button"
              onClick={() => setLyricsOpen(true)}
              aria-label={t('player.lyrics')}
              title={t('player.lyrics')}
              className="grid size-10 touch-manipulation place-items-center rounded-lg text-muted hover:text-text"
            >
              <Captions className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/queue')}
              aria-label={t('player.queueAria', { count: queue.length })}
              className="relative grid size-10 touch-manipulation place-items-center rounded-lg text-muted hover:text-text"
            >
              <ListMusic className="size-4" />
              {queue.length > 0 ? (
                <span className="absolute top-0.5 right-0 rounded-full bg-surface-3 px-1 font-mono text-[9px] text-accent">
                  {queue.length}
                </span>
              ) : null}
            </button>
          </div>

          {/* Contrôles desktop */}
          <div className="hidden min-w-0 flex-1 flex-col items-center gap-1.5 md:flex">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={prev}
                aria-label={t('player.previous')}
                title={t('player.previous')}
                className="grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-surface-3 hover:text-text"
              >
                <SkipBack className="size-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? t('player.pause') : t('player.play')}
                title={isPlaying ? t('player.pause') : t('player.play')}
                className="grid size-10 place-items-center rounded-full bg-accent text-black shadow-lg shadow-accent/20 transition-transform hover:scale-105 active:scale-95"
              >
                {isPlaying ? (
                  <Pause className="size-4 fill-current" />
                ) : (
                  <Play className="ml-0.5 size-4 fill-current" />
                )}
              </button>
              <button
                type="button"
                onClick={next}
                aria-label={t('player.next')}
                title={t('player.next')}
                className="grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-surface-3 hover:text-text"
              >
                <SkipForward className="size-4 fill-current" />
              </button>
            </div>

            <div className="flex w-full max-w-xl items-center gap-2.5">
              <span className="w-10 text-right font-mono text-[10px] text-faint">
                {formatDuration(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(totalDuration, 0)}
                step={1}
                value={Math.min(currentTime, totalDuration || 0)}
                disabled={totalDuration <= 0}
                onChange={(event) => seek(Number(event.target.value))}
                aria-label={t('player.seekPosition')}
                className="range-accent h-1 min-w-0 flex-1 cursor-pointer disabled:cursor-default"
              />
              <span className="w-10 font-mono text-[10px] text-faint">
                {formatDuration(totalDuration)}
              </span>
            </div>
          </div>

          {/* Actions desktop */}
          <div className="hidden shrink-0 items-center justify-end gap-1 md:flex md:w-64 lg:w-72">
            <button
              type="button"
              onClick={() => setLyricsOpen(true)}
              aria-label={t('player.lyrics')}
              title={t('player.lyrics')}
              className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-text"
            >
              <Captions className="size-4" />
            </button>
            <FavoriteButton kind="track" id={currentTrack.id} />
            <AddToPlaylistButton trackId={currentTrack.id} />
            <button
              type="button"
              onClick={() => setVolume(volume === 0 ? 0.8 : 0)}
              aria-label={volume === 0 ? t('player.unmute') : t('player.mute')}
              title={volume === 0 ? t('player.unmute') : t('player.mute')}
              className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-text"
            >
              {volume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              aria-label={t('player.volume')}
              className="range-accent h-1 w-20 cursor-pointer lg:w-24"
            />
            <button
              type="button"
              onClick={() => navigate('/queue')}
              aria-label={t('player.queueAria', { count: queue.length })}
              title={t('player.queue')}
              className={cn(
                'relative ml-1 grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-text',
                queue.length > 0 && 'text-text',
              )}
            >
              <ListMusic className="size-4" />
              {queue.length > 0 ? (
                <span className="absolute -top-1 -right-1 rounded-full border border-border bg-surface-2 px-1 font-mono text-[9px] leading-4 text-accent">
                  {queue.length}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {/* Barre de progression mobile */}
        <div className="mt-2 flex items-center gap-2 md:hidden">
          <span className="w-9 text-right font-mono text-[10px] text-faint">
            {formatDuration(displayedTime)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(totalDuration, 0)}
            step={1}
            value={Math.min(displayedTime, totalDuration || 0)}
            disabled={totalDuration <= 0}
            onChange={(event) => setMobileSeeking(Number(event.target.value))}
            onPointerUp={(event) => {
              const value = Number((event.target as HTMLInputElement).value);
              seek(value);
              setMobileSeeking(null);
            }}
            onKeyUp={(event) => {
              const value = Number((event.target as HTMLInputElement).value);
              seek(value);
              setMobileSeeking(null);
            }}
            onBlur={() => setMobileSeeking(null)}
            aria-label={t('player.seekPosition')}
            className="range-accent h-1 min-w-0 flex-1 cursor-pointer disabled:cursor-default"
          />
          <span className="w-9 font-mono text-[10px] text-faint">
            {formatDuration(totalDuration)}
          </span>
        </div>
      </div>
      <LyricsPanel open={lyricsOpen} onClose={() => setLyricsOpen(false)} />
    </footer>
  );
}
