import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { api, mediaUrl } from './api';
import type { Track } from './api';
import { PLAYER_CLEAR_EVENT } from './logout';
import { readPlaybackQuality, readScrobbleEnabled, usePreferences } from './preferences';
import type { PlaybackQuality } from './preferences';

interface PlayerValue {
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  playTrack: (track: Track, contextQueue?: Track[]) => void;
  playQueue: (tracks: Track[], startIndex?: number) => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  jumpTo: (index: number) => void;
}

const PlayerContext = createContext<PlayerValue | null>(null);

function streamPath(track: Track, quality: PlaybackQuality): string {
  const base = `/api/stream/${encodeURIComponent(track.id)}`;
  if (quality === 'original') return base;
  return `${base}?maxBitRate=${quality}`;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const scrobbledTrackRef = useRef<string | null>(null);
  const { preferences } = usePreferences();
  const quality = readPlaybackQuality(preferences);
  const scrobbleEnabled = readScrobbleEnabled(preferences);

  const [queue, setQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);

  const currentTrack = currentIndex >= 0 ? (queue[currentIndex] ?? null) : null;

  // Reset de l'état de scrobble et du temps à chaque changement de piste.
  useEffect(() => {
    scrobbledTrackRef.current = null;
    setCurrentTime(0);
    if (currentTrack) {
      setDuration(currentTrack.duration ?? 0);
    }
  }, [currentTrack?.id]);

  // Lecture / pause et changement de source.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!currentTrack) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      return;
    }
    if (isPlaying) {
      void audio.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      audio.pause();
    }
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.volume = volume;
    }
  }, [volume]);

  const seek = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      const max = duration > 0 ? duration : seconds;
      const clamped = Math.max(0, Math.min(seconds, max));
      if (audio) {
        audio.currentTime = clamped;
      }
      setCurrentTime(clamped);
    },
    [duration],
  );

  const playTrack = useCallback(
    (track: Track, contextQueue?: Track[]) => {
      const nextQueue =
        contextQueue && contextQueue.length > 0 ? [...contextQueue] : [track];
      let index = nextQueue.findIndex((item) => item.id === track.id);
      if (index === -1) {
        nextQueue.push(track);
        index = nextQueue.length - 1;
      }

      if (
        currentTrack?.id === track.id &&
        currentIndex === index &&
        queue.length === nextQueue.length
      ) {
        const audio = audioRef.current;
        if (audio) audio.currentTime = 0;
        setCurrentTime(0);
        setIsPlaying(true);
        return;
      }

      setQueue(nextQueue);
      setCurrentIndex(index);
      setCurrentTime(0);
      setDuration(track.duration ?? 0);
      setIsPlaying(true);
    },
    [currentIndex, currentTrack?.id, queue.length],
  );

  const playQueue = useCallback((tracks: Track[], startIndex = 0) => {
    if (tracks.length === 0) return;
    const index = Math.max(0, Math.min(startIndex, tracks.length - 1));
    setQueue([...tracks]);
    setCurrentIndex(index);
    setCurrentTime(0);
    setDuration(tracks[index].duration ?? 0);
    setIsPlaying(true);
  }, []);

  const addToQueue = useCallback((track: Track) => {
    setQueue((previous) => {
      if (previous.some((item) => item.id === track.id)) {
        return previous;
      }
      if (previous.length === 0) {
        setCurrentIndex(0);
        setDuration(track.duration ?? 0);
      }
      return [...previous, track];
    });
  }, []);

  const removeFromQueue = useCallback(
    (index: number) => {
      if (index < 0 || index >= queue.length) return;
      const nextQueue = queue.filter((_, itemIndex) => itemIndex !== index);
      if (index === currentIndex) {
        if (nextQueue.length === 0) {
          setQueue([]);
          setCurrentIndex(-1);
          setIsPlaying(false);
          setCurrentTime(0);
          setDuration(0);
          return;
        }
        const nextIndex = Math.min(index, nextQueue.length - 1);
        setQueue(nextQueue);
        setCurrentIndex(nextIndex);
        setCurrentTime(0);
        setDuration(nextQueue[nextIndex].duration ?? 0);
      } else {
        setQueue(nextQueue);
        if (index < currentIndex) {
          setCurrentIndex(currentIndex - 1);
        }
      }
    },
    [currentIndex, queue],
  );

  const clearQueue = useCallback(() => {
    setQueue([]);
    setCurrentIndex(-1);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    scrobbledTrackRef.current = null;
  }, []);

  // Le logout émet cet événement pour vider la file même hors du contexte lecteur.
  useEffect(() => {
    const handleClear = () => clearQueue();
    window.addEventListener(PLAYER_CLEAR_EVENT, handleClear);
    return () => window.removeEventListener(PLAYER_CLEAR_EVENT, handleClear);
  }, [clearQueue]);

  const togglePlay = useCallback(() => {
    if (!currentTrack) return;
    setIsPlaying((value) => !value);
  }, [currentTrack]);

  const next = useCallback(() => {
    if (queue.length === 0) return;
    if (currentIndex + 1 < queue.length) {
      const nextIndex = currentIndex + 1;
      setCurrentIndex(nextIndex);
      setCurrentTime(0);
      setDuration(queue[nextIndex].duration ?? 0);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      setCurrentTime(0);
    }
  }, [currentIndex, queue]);

  const prev = useCallback(() => {
    if (queue.length === 0) return;
    if (currentTime > 3) {
      seek(0);
      return;
    }
    if (currentIndex > 0) {
      const prevIndex = currentIndex - 1;
      setCurrentIndex(prevIndex);
      setCurrentTime(0);
      setDuration(queue[prevIndex].duration ?? 0);
      setIsPlaying(true);
    } else {
      seek(0);
    }
  }, [currentIndex, currentTime, queue, seek]);

  const jumpTo = useCallback(
    (index: number) => {
      if (index < 0 || index >= queue.length) return;
      setCurrentIndex(index);
      setCurrentTime(0);
      setDuration(queue[index].duration ?? 0);
      setIsPlaying(true);
    },
    [queue],
  );

  const setVolume = useCallback((value: number) => {
    setVolumeState(Math.max(0, Math.min(1, value)));
  }, []);

  const handleTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const time = audio.currentTime;
    setCurrentTime(time);

    const track = currentTrack;
    if (!track || scrobbledTrackRef.current === track.id || !scrobbleEnabled) return;
    const knownDuration =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : (track.duration ?? 0);
    if (knownDuration <= 0) return;
    const threshold = Math.min(knownDuration * 0.5, 240);
    if (time >= threshold) {
      scrobbledTrackRef.current = track.id;
      void api
        .scrobble({
          track_id: track.id,
          album_id: track.album_id ?? undefined,
          artist_id: track.artist_id ?? undefined,
          position_seconds: Math.floor(time),
          submission: true,
        })
        .catch(() => {
          // Scrobble best-effort : ne jamais interrompre la lecture.
        });
    }
  };

  const handleLoadedMetadata = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration);
    } else if (currentTrack?.duration) {
      setDuration(currentTrack.duration);
    }
  };

  const handleEnded = () => {
    if (currentIndex + 1 < queue.length) {
      const nextIndex = currentIndex + 1;
      setCurrentIndex(nextIndex);
      setCurrentTime(0);
      setDuration(queue[nextIndex].duration ?? 0);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
      setCurrentTime(0);
    }
  };

  const value = useMemo<PlayerValue>(
    () => ({
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      currentTime,
      duration,
      volume,
      playTrack,
      playQueue,
      addToQueue,
      removeFromQueue,
      clearQueue,
      togglePlay,
      next,
      prev,
      seek,
      setVolume,
      jumpTo,
    }),
    [
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      currentTime,
      duration,
      volume,
      playTrack,
      playQueue,
      addToQueue,
      removeFromQueue,
      clearQueue,
      togglePlay,
      next,
      prev,
      seek,
      setVolume,
      jumpTo,
    ],
  );

  const streamSrc = currentTrack
    ? mediaUrl(streamPath(currentTrack, quality))
    : undefined;

  return (
    <PlayerContext.Provider value={value}>
      {children}
      <audio
        ref={audioRef}
        src={streamSrc}
        crossOrigin="anonymous"
        preload="metadata"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />
    </PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerValue {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer must be used within PlayerProvider');
  }
  return context;
}
