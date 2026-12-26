import { useQuery } from '@tanstack/react-query';
import { MicVocal } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';

import { api } from '../lib/api';
import type { LyricLine } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { cn, formatDuration } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { usePlayer, usePlayerProgress } from '../lib/player';
import { ErrorBlock, LoadingBlock } from './Feedback';
import { Modal } from './Modal';

export function activeLineIndex(lines: LyricLine[], time: number): number {
  let index = -1;
  for (let cursor = 0; cursor < lines.length; cursor += 1) {
    const start = lines[cursor].start;
    if (start === null) continue;
    if (start <= time + 0.15) index = cursor;
    else break;
  }
  return index;
}

export function LyricsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const user = useAuthUser();
  const { currentTrack, seek, isPlaying } = usePlayer();
  const { currentTime } = usePlayerProgress();
  const trackId = currentTrack?.id ?? null;

  const query = useQuery({
    queryKey: ['user', user.id, 'lyrics', trackId],
    queryFn: () => api.lyrics(trackId as string),
    enabled: open && Boolean(trackId),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const lyrics = query.data?.lyrics;
  const synced = Boolean(lyrics?.synced);
  const lines = useMemo(() => lyrics?.lines ?? [], [lyrics]);
  const activeIndex = synced ? activeLineIndex(lines, currentTime) : -1;
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const node = lineRefs.current[activeIndex];
    if (!node) return;
    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({
      block: 'center',
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  }, [open, activeIndex, trackId]);

  if (!currentTrack) return null;

  return (
    <Modal
      open={open}
      title={t('lyrics.title')}
      description={`${currentTrack.title} · ${currentTrack.artist ?? t('common.unknownArtist')}${
        currentTrack.album ? ` · ${currentTrack.album}` : ''
      }`}
      onClose={onClose}
      size="lg"
    >
      {query.isLoading ? <LoadingBlock label={t('lyrics.loading')} /> : null}

      {query.isError ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} compact />
      ) : null}

      {!query.isLoading && !query.isError && lyrics ? (
        lyrics.lines.length === 0 && !lyrics.plain ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border-strong bg-bg/40 px-4 py-12 text-center">
            <MicVocal className="size-6 text-faint" />
            <p className="text-sm font-medium text-text">{t('lyrics.emptyTitle')}</p>
            <p className="max-w-sm text-xs leading-relaxed text-muted">
              {t('lyrics.emptyText')}
            </p>
          </div>
        ) : (
          <div className="min-h-[45dvh]">
            <div className="mb-4 flex items-center gap-2 text-[11px] text-faint">
              <span className="rounded-full border border-border bg-surface-2 px-2 py-0.5 font-mono uppercase tracking-wider">
                {synced ? t('lyrics.synced') : t('lyrics.unsynced')}
              </span>
              {lyrics.source && lyrics.source !== 'none' ? (
                <span className="font-mono uppercase tracking-wider">{lyrics.source}</span>
              ) : null}
            </div>

            {lyrics.lines.length > 0 ? (
              <div className="space-y-1 pb-8">
                {lyrics.lines.map((line, index) => {
                  const isSynced = line.start !== null;
                  const isActive = synced && index === activeIndex;
                  const isPast = synced && activeIndex >= 0 && index < activeIndex;

                  if (!isSynced) {
                    return (
                      <p
                        key={`${index}-${line.text}`}
                        className="rounded-xl px-3 py-1.5 text-base leading-relaxed text-text/90 md:text-lg"
                      >
                        {line.text || '…'}
                      </p>
                    );
                  }

                  return (
                    <button
                      key={`${index}-${line.start}-${line.text}`}
                      ref={(node) => {
                        lineRefs.current[index] = node;
                      }}
                      type="button"
                      onClick={() => {
                        if (line.start !== null) seek(line.start);
                      }}
                      aria-current={isActive ? 'true' : undefined}
                      title={t('lyrics.seekToLine')}
                      className={cn(
                        'block w-full rounded-xl px-3 py-1.5 text-left outline-none transition-colors hover:bg-surface-2/70 focus-visible:ring-2 focus-visible:ring-accent/60',
                        isActive && 'bg-accent/[0.08]',
                      )}
                    >
                      <span
                        className={cn(
                          'block text-lg leading-relaxed transition-colors md:text-xl',
                          isActive
                            ? 'font-semibold text-accent'
                            : isPast
                              ? 'text-faint'
                              : 'text-text/85',
                        )}
                      >
                        {line.text || '…'}
                      </span>
                      <span className="mt-0.5 block font-mono text-[10px] text-faint">
                        {formatDuration(Math.floor(line.start ?? 0))}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <pre className="whitespace-pre-wrap pb-8 font-sans text-base leading-relaxed text-text/90">
                {lyrics.plain}
              </pre>
            )}
          </div>
        )
      ) : null}

      {open && currentTrack ? (
        <p className="sticky bottom-0 -mx-5 border-t border-border bg-surface/95 px-5 py-2 text-[11px] text-faint">
          {isPlaying ? t('lyrics.playingHint') : t('lyrics.pausedHint')}
        </p>
      ) : null}
    </Modal>
  );
}
