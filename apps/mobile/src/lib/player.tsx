import {
  createAudioPlaylist,
  requestNotificationPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import type { AudioPlaylist, AudioPlaylistStatus } from 'expo-audio';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Platform } from 'react-native';

import { api, artworkUrl, mediaTicket, streamUrl } from './api';
import type { Quality } from './api';
import { readLocal, writeLocal } from './storage';
import type { Track } from './types';

export type Repeat = 'off' | 'all' | 'one';

interface Player {
  queue: Track[];
  index: number;
  track: Track | null;
  playing: boolean;
  buffering: boolean;
  error: string | null;
  repeat: Repeat;
  shuffle: boolean;
  volume: number;
  quality: Quality;
  playQueue: (tracks: Track[], start?: number, shuffled?: boolean) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  jumpTo: (index: number) => void;
  seek: (seconds: number) => void;
  add: (track: Track, position: 'next' | 'last') => void;
  removeAt: (index: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setVolume: (value: number) => void;
  setQuality: (value: Quality) => void;
  clear: () => void;
}

interface Progress {
  position: number;
  duration: number;
}

interface SavedQueue extends Progress {
  queue: Track[];
  index: number;
}

const PlayerContext = createContext<Player | null>(null);
const ProgressContext = createContext<Progress>({ position: 0, duration: 0 });

const LOOPS = { off: 'none', all: 'all', one: 'single' } as const;
const REPEATS: Repeat[] = ['off', 'all', 'one'];
const RECOVERY_DELAY_MS = 30_000;
const SAVE_EVERY_SECONDS = 15;

function shuffled(tracks: Track[]): Track[] {
  const result = [...tracks];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [queue, setQueueState] = useState<Track[]>([]);
  const [index, setIndexState] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repeat, setRepeat] = useState<Repeat>('off');
  const [shuffle, setShuffle] = useState(false);
  const [volume, setVolumeState] = useState(1);
  const [quality, setQualityState] = useState<Quality>('original');
  const [progress, setProgressState] = useState<Progress>({ position: 0, duration: 0 });

  // Le lecteur natif rappelle hors du rendu React : ces références portent l'état à jour.
  const native = useRef<AudioPlaylist | null>(null);
  const live = useRef({
    queue: [] as Track[],
    index: 0,
    progress: { position: 0, duration: 0 } as Progress,
    repeat: 'off' as Repeat,
    shuffle: false,
    volume: 1,
    quality: 'original' as Quality,
    ticket: '',
    loadId: 0,
    /** Morceau attendu après un chargement : les états plus anciens sont ignorés. */
    expected: null as number | null,
    finished: false,
    recoveredAt: 0,
    savedAt: 0,
    announced: '',
    scrobbled: false,
    /** Ordre d'origine, pour quitter la lecture aléatoire. */
    order: [] as Track[],
  }).current;

  const setQueue = useCallback(
    (tracks: Track[], position: number) => {
      live.queue = tracks;
      live.index = position;
      setQueueState(tracks);
      setIndexState(position);
    },
    [live],
  );

  const setProgress = useCallback(
    (value: Progress) => {
      live.progress = value;
      setProgressState(value);
    },
    [live],
  );

  const save = useCallback(() => {
    live.savedAt = live.progress.position;
    writeLocal(
      'queue',
      live.queue.length > 0
        ? ({ queue: live.queue, index: live.index, ...live.progress } satisfies SavedQueue)
        : null,
    );
  }, [live]);

  const source = useCallback(
    (track: Track) => ({ uri: streamUrl(track, live.quality, live.ticket), name: track.title }),
    [live],
  );

  const release = useCallback(() => {
    const playlist = native.current;
    native.current = null;
    if (!playlist) return;
    playlist.pause();
    playlist.clearLockScreenControls();
    playlist.destroy();
  }, []);

  /** Confie la file au lecteur natif : il enchaîne seul, écran éteint compris. */
  const load = useCallback(
    async (position: number, freshTicket = false): Promise<void> => {
      live.loadId += 1;
      const loadId = live.loadId;
      setError(null);
      setBuffering(true);
      try {
        live.ticket = await mediaTicket(freshTicket);
        if (loadId !== live.loadId || live.queue.length === 0) return;
        release();
        const playlist = createAudioPlaylist({
          sources: live.queue.map(source),
          updateInterval: 500,
          loop: LOOPS[live.repeat],
        });
        native.current = playlist;
        live.expected = live.index;
        live.finished = false;
        playlist.volume = live.volume;
        playlist.addListener('playlistStatusUpdate', (status) => onStatus.current(playlist, status));
        if (live.index > 0) playlist.skipTo(live.index);
        if (position > 1) await playlist.seekTo(position);
        if (native.current !== playlist) return;
        const track = live.queue[live.index];
        playlist.setActiveForLockScreen(true, metadata(track, live.ticket), {
          showNextTrack: true,
          showPreviousTrack: true,
          showSeekForward: false,
          showSeekBackward: false,
        });
        playlist.play();
      } catch (cause) {
        if (loadId !== live.loadId) return;
        setBuffering(false);
        setPlaying(false);
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    },
    [live, release, source],
  );

  const onStatus = useRef<(playlist: AudioPlaylist, status: AudioPlaylistStatus) => void>(
    () => undefined,
  );
  onStatus.current = (playlist, status) => {
    if (playlist !== native.current) return;

    const failure = (status as { error?: { message?: string } | null }).error;
    if (failure) {
      const position = live.progress.position;
      release();
      // Un ticket expiré ou une coupure se règle en général avec un nouveau chargement.
      if (Date.now() - live.recoveredAt > RECOVERY_DELAY_MS) {
        live.recoveredAt = Date.now();
        void load(position, true);
        return;
      }
      setPlaying(false);
      setBuffering(false);
      setError(failure.message ?? 'playback');
      return;
    }

    if (live.expected !== null) {
      if (status.currentIndex !== live.expected) return;
      live.expected = null;
    }
    const track = live.queue[status.currentIndex];
    if (!track) return;

    const changed = status.currentIndex !== live.index;
    if (changed) setQueue(live.queue, status.currentIndex);
    setPlaying(status.playing);
    // Un morceau qui avance n'est plus en chargement, même si le lecteur tarde à le dire.
    setBuffering(status.isBuffering && status.currentTime <= live.progress.position);
    if (status.didJustFinish && status.currentIndex === live.queue.length - 1) {
      live.finished = live.repeat === 'off';
    }

    const known = Number.isFinite(status.duration) && status.duration > 0;
    const length = known ? status.duration : (track.duration ?? 0);
    const restarted = status.currentTime < 2 && live.progress.position > 10;
    setProgress({ position: status.currentTime, duration: length });
    if (changed || restarted) live.scrobbled = false;
    if (changed || Math.abs(status.currentTime - live.savedAt) > SAVE_EVERY_SECONDS) save();

    if (!status.playing) return;
    const occurrence = `${status.currentIndex}:${track.id}`;
    if (live.announced !== occurrence) {
      live.announced = occurrence;
      live.scrobbled = false;
      api.scrobble(track, false).catch(() => undefined);
    }
    if (!live.scrobbled && length > 0 && status.currentTime >= Math.min(length / 2, 240)) {
      live.scrobbled = true;
      api.scrobble(track, true, status.currentTime).catch(() => undefined);
    }
  };

  const track = queue[index] ?? null;

  useEffect(() => {
    if (track) native.current?.updateLockScreenMetadata(metadata(track, live.ticket));
  }, [track, live]);

  useEffect(() => {
    // `doNotMix` est nécessaire aux commandes de l'écran verrouillé.
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    }).catch(() => undefined);
    void Promise.all([
      readLocal<SavedQueue>('queue'),
      readLocal<{ volume: number; quality: Quality; repeat: Repeat }>('player'),
    ]).then(([saved, settings]) => {
      if (settings) {
        live.volume = settings.volume;
        live.quality = settings.quality;
        live.repeat = settings.repeat;
        setVolumeState(settings.volume);
        setQualityState(settings.quality);
        setRepeat(settings.repeat);
      }
      // La file revient en pause ; le lecteur natif n'est créé qu'à la lecture.
      if (saved?.queue.length && live.queue.length === 0) {
        live.order = saved.queue;
        setQueue(saved.queue, saved.index);
        setProgress({ position: saved.position, duration: saved.duration });
      }
    });
    return release;
  }, [live, release, setProgress, setQueue]);

  useEffect(() => {
    const timer = setTimeout(() => writeLocal('player', { volume, quality, repeat }), 600);
    return () => clearTimeout(timer);
  }, [volume, quality, repeat]);

  const start = useCallback(
    (position: number) => {
      void askNotificationsOnce();
      void load(position);
    },
    [load],
  );

  const playQueue = useCallback(
    (tracks: Track[], first = 0, withShuffle = live.shuffle) => {
      if (tracks.length === 0) return;
      live.order = tracks;
      live.shuffle = withShuffle;
      setShuffle(withShuffle);
      const rest = tracks.filter((_, position) => position !== first);
      setQueue(withShuffle ? [tracks[first], ...shuffled(rest)] : tracks, withShuffle ? 0 : first);
      setProgress({ position: 0, duration: tracks[first].duration ?? 0 });
      live.announced = '';
      save();
      start(0);
    },
    [live, save, setProgress, setQueue, start],
  );

  const toggle = useCallback(() => {
    const playlist = native.current;
    if (live.queue.length === 0) return;
    if (!playlist) {
      start(live.progress.position);
    } else if (playlist.playing) {
      playlist.pause();
      setPlaying(false);
      save();
    } else {
      if (live.finished) {
        live.finished = false;
        playlist.skipTo(0);
      }
      playlist.play();
      setPlaying(true);
    }
  }, [live, save, start]);

  const jumpTo = useCallback(
    (position: number) => {
      if (!live.queue[position]) return;
      setQueue(live.queue, position);
      setProgress({ position: 0, duration: live.queue[position].duration ?? 0 });
      save();
      live.finished = false;
      const playlist = native.current;
      if (playlist) {
        live.expected = position;
        playlist.skipTo(position);
        playlist.play();
      } else {
        start(0);
      }
    },
    [live, save, setProgress, setQueue, start],
  );

  const next = useCallback(() => {
    const last = live.index >= live.queue.length - 1;
    if (!last) jumpTo(live.index + 1);
    else if (live.repeat === 'all') jumpTo(0);
  }, [jumpTo, live]);

  const seek = useCallback(
    (seconds: number) => {
      const position = Math.max(0, seconds);
      setProgress({ ...live.progress, position });
      live.finished = false;
      void native.current?.seekTo(position).catch(() => undefined);
    },
    [live, setProgress],
  );

  const previous = useCallback(() => {
    // Comme sur un autoradio : le début du morceau d'abord, le précédent ensuite.
    if (live.progress.position > 4 || live.index === 0) seek(0);
    else jumpTo(live.index - 1);
  }, [jumpTo, live, seek]);

  const add = useCallback(
    (item: Track, where: 'next' | 'last') => {
      if (live.queue.length === 0) {
        playQueue([item]);
        return;
      }
      const position = where === 'next' ? live.index + 1 : live.queue.length;
      const tracks = [...live.queue];
      tracks.splice(position, 0, item);
      live.order = [...live.order, item];
      setQueue(tracks, live.index);
      native.current?.insert(source(item), position);
      save();
    },
    [live, playQueue, save, setQueue, source],
  );

  const removeAt = useCallback(
    (position: number) => {
      if (position === live.index || !live.queue[position]) return;
      const removed = live.queue[position];
      const tracks = live.queue.filter((_, item) => item !== position);
      const occurrence = live.order.indexOf(removed);
      live.order = live.order.filter((_, item) => item !== occurrence);
      const current = position < live.index ? live.index - 1 : live.index;
      setQueue(tracks, current);
      if (native.current) {
        live.expected = current;
        native.current.remove(position);
      }
      save();
    },
    [live, save, setQueue],
  );

  const toggleShuffle = useCallback(() => {
    const enabled = !live.shuffle;
    live.shuffle = enabled;
    setShuffle(enabled);
    const upcoming = live.queue.slice(live.index + 1);
    const ordered = enabled
      ? shuffled(upcoming)
      : [...upcoming].sort((a, b) => live.order.indexOf(a) - live.order.indexOf(b));
    // Seule la suite change : le morceau en cours n'est pas interrompu.
    const playlist = native.current;
    if (playlist) {
      for (let item = live.queue.length - 1; item > live.index; item -= 1) playlist.remove(item);
      for (const item of ordered) playlist.add(source(item));
    }
    setQueue([...live.queue.slice(0, live.index + 1), ...ordered], live.index);
    save();
  }, [live, save, setQueue, source]);

  const cycleRepeat = useCallback(() => {
    const value = REPEATS[(REPEATS.indexOf(live.repeat) + 1) % REPEATS.length];
    live.repeat = value;
    setRepeat(value);
    if (native.current) native.current.loop = LOOPS[value];
  }, [live]);

  const setVolume = useCallback(
    (value: number) => {
      const bounded = Math.min(1, Math.max(0, value));
      live.volume = bounded;
      setVolumeState(bounded);
      if (native.current) native.current.volume = bounded;
    },
    [live],
  );

  const setQuality = useCallback(
    (value: Quality) => {
      live.quality = value;
      setQualityState(value);
    },
    [live],
  );

  const clear = useCallback(() => {
    live.loadId += 1;
    release();
    live.order = [];
    setQueue([], 0);
    setProgress({ position: 0, duration: 0 });
    setPlaying(false);
    setBuffering(false);
    setError(null);
    save();
  }, [live, release, save, setProgress, setQueue]);

  const value = useMemo<Player>(
    () => ({
      queue,
      index,
      track,
      playing,
      buffering,
      error,
      repeat,
      shuffle,
      volume,
      quality,
      playQueue,
      toggle,
      next,
      previous,
      jumpTo,
      seek,
      add,
      removeAt,
      toggleShuffle,
      cycleRepeat,
      setVolume,
      setQuality,
      clear,
    }),
    [
      queue, index, track, playing, buffering, error, repeat, shuffle, volume, quality, playQueue,
      toggle, next, previous, jumpTo, seek, add, removeAt, toggleShuffle, cycleRepeat, setVolume,
      setQuality, clear,
    ],
  );

  return (
    <PlayerContext.Provider value={value}>
      <ProgressContext.Provider value={progress}>{children}</ProgressContext.Provider>
    </PlayerContext.Provider>
  );
}

function metadata(track: Track, ticket: string) {
  return {
    title: track.title,
    artist: track.artist ?? undefined,
    albumTitle: track.album ?? undefined,
    artworkUrl: artworkUrl(track, ticket),
  };
}

let asked = false;

/** Android 13 et plus : sans cet accord, pas de commandes dans les notifications. */
async function askNotificationsOnce(): Promise<void> {
  if (asked || Platform.OS !== 'android') return;
  asked = true;
  await requestNotificationPermissionsAsync().catch(() => undefined);
}

export function usePlayer(): Player {
  const value = useContext(PlayerContext);
  if (!value) throw new Error('PlayerProvider missing');
  return value;
}

export function useProgress(): Progress {
  return useContext(ProgressContext);
}
