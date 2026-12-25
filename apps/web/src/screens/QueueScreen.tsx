import { Disc3, ListEnd, Pause, Play, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { EmptyBlock, PageHeader } from '../components/Feedback';
import { secondaryButtonClass } from '../components/Form';
import { mediaUrl } from '../lib/api';
import { cn, formatDuration } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import { useRouter } from '../lib/router';

function QueueCover({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const src = mediaUrl(url);
  if (!src || failed) {
    return (
      <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-surface-2 text-faint">
        <Disc3 className="size-4" />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="size-10 shrink-0 rounded-lg border border-border object-cover"
    />
  );
}

export function QueueScreen() {
  const { t } = useI18n();
  const { navigate } = useRouter();
  const {
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    togglePlay,
    jumpTo,
    removeFromQueue,
    clearQueue,
  } = usePlayer();

  return (
    <div>
      <PageHeader
        eyebrow={t('queue.eyebrow')}
        title={t('queue.title')}
        subtitle={t('queue.subtitle')}
        actions={
          queue.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(t('queue.clearConfirm'))) {
                  clearQueue();
                }
              }}
              className={secondaryButtonClass}
            >
              <Trash2 className="size-4" />
              {t('queue.clear')}
            </button>
          ) : undefined
        }
      />

      {queue.length === 0 ? (
        <EmptyBlock
          title={t('queue.emptyTitle')}
          description={t('queue.emptyDescription')}
          icon={<ListEnd className="size-5" />}
          action={
            <button type="button" onClick={() => navigate('/library')} className={secondaryButtonClass}>
              {t('common.browseLibrary')}
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {currentTrack ? (
            <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-accent/25 bg-accent/[0.06] p-4">
              <QueueCover url={currentTrack.artwork_url} />
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
                  {t('queue.nowPlaying')}
                </p>
                <p className="mt-0.5 truncate text-sm font-medium text-text">{currentTrack.title}</p>
                <p className="truncate text-xs text-muted">
                  {currentTrack.artist ?? t('common.unknownArtist')}
                  {currentTrack.album ? ` · ${currentTrack.album}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? t('player.pause') : t('player.play')}
                className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-black shadow-lg shadow-accent/20"
              >
                {isPlaying ? (
                  <Pause className="size-4 fill-current" />
                ) : (
                  <Play className="ml-0.5 size-4 fill-current" />
                )}
              </button>
            </div>
          ) : null}

          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            {queue.map((track, index) => {
              const isCurrent = index === currentIndex;
              return (
                <div
                  key={`${track.id}-${index}`}
                  className={cn(
                    'flex items-center gap-2 border-b border-border/70 px-2 py-2 last:border-b-0 sm:gap-3 sm:px-3',
                    isCurrent && 'bg-accent/[0.06]',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => jumpTo(index)}
                    aria-label={t('trackList.playAria', { title: track.title })}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1 py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <span className="w-6 shrink-0 text-center font-mono text-[11px] text-faint">
                      {isCurrent ? <span className="text-accent">▶</span> : index + 1}
                    </span>
                    <QueueCover url={track.artwork_url} />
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
                        {track.album ? ` · ${track.album}` : ''}
                      </span>
                    </span>
                  </button>
                  <span className="hidden w-11 shrink-0 text-right font-mono text-[11px] text-faint sm:block">
                    {formatDuration(track.duration)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeFromQueue(index)}
                    aria-label={t('queue.removeAria', { title: track.title })}
                    title={t('queue.remove')}
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
