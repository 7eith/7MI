import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { ErrorBlock } from '../components/Feedback';
import { activeLineIndex } from '../components/LyricsPanel';
import { api } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { cn } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { usePlayer, usePlayerProgress } from '../lib/player';

/**
 * Paroles en pleine page, avec les classes lyrics-* de Spotify que le thème
 * Pioneer habille. Sans paroles, la page reste vide : le moteur y pose son
 * propre écran « NO LYRICS ».
 */
export function LyricsScreen() {
  const { t } = useI18n();
  const user = useAuthUser();
  const { currentTrack, seek } = usePlayer();
  const { currentTime } = usePlayerProgress();
  const trackId = currentTrack?.id ?? null;
  const activeRef = useRef<HTMLButtonElement | null>(null);

  const query = useQuery({
    queryKey: ['user', user.id, 'lyrics', trackId],
    queryFn: () => api.lyrics(trackId as string),
    enabled: trackId !== null,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const lyrics = query.data?.lyrics;
  const lines = lyrics?.lines ?? [];
  const plain = lines.length === 0 ? (lyrics?.plain?.split(/\r?\n/) ?? []) : [];
  const active = lyrics?.synced ? activeLineIndex(lines, currentTime) : -1;

  useEffect(() => {
    activeRef.current?.scrollIntoView({
      block: 'center',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [active, trackId]);

  if (query.isError) {
    return <ErrorBlock error={query.error} onRetry={() => void query.refetch()} compact />;
  }

  return (
    <div className="lyrics-lyrics-container">
      <div className="lyrics-lyrics-contentContainer">
        <div className="lyrics-lyrics-contentWrapper">
          {lines.map((line, index) => (
            <button
              key={`${index}-${line.start}`}
              ref={index === active ? activeRef : undefined}
              type="button"
              disabled={line.start === null}
              title={line.start === null ? undefined : t('lyrics.seekToLine')}
              aria-current={index === active ? 'true' : undefined}
              onClick={() => line.start !== null && seek(line.start)}
              className={cn(
                'lyrics-lyricsContent-lyric',
                index === active && 'lyrics-lyricsContent-active',
                index < active && 'lyrics-lyricsContent-previous',
                active >= 0 && index > active && 'lyrics-lyricsContent-upcoming',
              )}
            >
              <span className="lyrics-lyricsContent-text">{line.text || '♪'}</span>
            </button>
          ))}
          {plain.map((text, index) => (
            <p key={index} className="lyrics-lyricsContent-lyric">
              <span className="lyrics-lyricsContent-text">{text || '♪'}</span>
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
