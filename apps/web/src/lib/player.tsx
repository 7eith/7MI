import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { api, mediaUrl, prefetchMedia } from './api';
import type { Track } from './api';
import { useAuthUser } from './auth';
import { isTauri } from './native';
import { getDownloadedObjectUrl } from './offline';
import { PLAYER_CLEAR_EVENT } from './logout';
import {
  EQ_FREQUENCIES,
  readCrossfade,
  readEqBands,
  readEqEnabled,
  readPlaybackQuality,
  readReplayGainMode,
  readScrobbleEnabled,
  usePreferences,
} from './preferences';
import type { PlaybackQuality, ReplayGainMode } from './preferences';

export type RepeatMode = 'off' | 'all' | 'one';

interface PlayerValue {
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  isPlaying: boolean;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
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
  toggleShuffle: () => void;
  setRepeat: (mode: RepeatMode) => void;
  /** Copie du signal avant le volume maître, pour un analyseur externe ; null si indisponible. */
  createAudioTap: () => MediaStream | null;
  /** Nœud d'analyse Web Audio pour les visualiseurs (PULSE), null si indisponible. */
  getAnalyser: () => AnalyserNode | null;
}

interface PlayerProgressValue {
  currentTime: number;
  duration: number;
}

const PlayerContext = createContext<PlayerValue | null>(null);
const PlayerProgressContext = createContext<PlayerProgressValue | null>(null);

const GAPLESS_HANDOFF_SECONDS = 0.12;
const PREFETCH_AHEAD = 3;

interface DeckNodes {
  source: MediaElementAudioSourceNode;
  replayGain: GainNode;
  fade: GainNode;
}

interface AudioEngine {
  ctx: AudioContext;
  decks: [DeckNodes, DeckNodes];
  eq: BiquadFilterNode[];
  master: GainNode;
  analyser: AnalyserNode;
}

function streamPath(track: Track, quality: PlaybackQuality): string {
  const base = `/api/stream/${encodeURIComponent(track.id)}`;
  if (quality === 'original') return base;
  return `${base}?maxBitRate=${quality}`;
}

function trackKey(track: Track, quality: PlaybackQuality): string {
  return `${track.id}|${quality}`;
}

function unloadDeck(element: HTMLAudioElement | null) {
  if (!element) return;
  element.pause();
  delete element.dataset.trackKey;
  element.removeAttribute('src');
  element.load();
}

function rampGain(engine: AudioEngine, deckIndex: 0 | 1, target: number, seconds: number) {
  const param = engine.decks[deckIndex].fade.gain;
  const now = engine.ctx.currentTime;
  param.cancelScheduledValues(now);
  const current = param.value;
  if (seconds > 0) {
    param.setValueAtTime(current, now);
    param.linearRampToValueAtTime(target, now + seconds);
  } else {
    param.setValueAtTime(target, now);
  }
}

function applyReplayGainToDeck(
  engine: AudioEngine,
  deckIndex: 0 | 1,
  track: Track,
  mode: ReplayGainMode,
) {
  let gain = 1;
  const meta = track.replay_gain;
  if (mode !== 'off' && meta) {
    const db = mode === 'album' ? (meta.album_gain ?? meta.track_gain) : (meta.track_gain ?? meta.album_gain);
    const peak =
      mode === 'album' ? (meta.album_peak ?? meta.track_peak) : (meta.track_peak ?? meta.album_peak);
    if (typeof db === 'number' && Number.isFinite(db)) {
      gain = 10 ** (db / 20);
      // Évite l'écrêtage lorsque le pic connu dépasserait 0 dBFS.
      if (typeof peak === 'number' && peak > 0 && gain * peak > 1) {
        gain = 1 / peak;
      }
      gain = Math.max(0.05, Math.min(4, gain));
    }
  }
  const param = engine.decks[deckIndex].replayGain.gain;
  param.cancelScheduledValues(engine.ctx.currentTime);
  param.setTargetAtTime(gain, engine.ctx.currentTime, 0.03);
}

function shuffled<T>(items: T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest('button, a, input, textarea, select, [contenteditable="true"]'),
  );
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const deck0Ref = useRef<HTMLAudioElement | null>(null);
  const deck1Ref = useRef<HTMLAudioElement | null>(null);
  const engineRef = useRef<AudioEngine | null>(null);

  const activeDeckRef = useRef<0 | 1>(0);
  const transitioningRef = useRef(false);
  const transitionTimerRef = useRef<number | null>(null);
  const transitionTargetRef = useRef<number | null>(null);
  const handoffAdvanceRef = useRef<{ trackId: string; time: number } | null>(null);
  const scrobbledTrackRef = useRef<string | null>(null);
  const nowPlayingRef = useRef<string | null>(null);

  const user = useAuthUser();
  const { preferences } = usePreferences();
  const quality = readPlaybackQuality(preferences);
  const scrobbleEnabled = readScrobbleEnabled(preferences);
  const crossfade = readCrossfade(preferences);
  const replayGainMode = readReplayGainMode(preferences);
  const eqEnabled = readEqEnabled(preferences);
  const eqBands = readEqBands(preferences);
  const eqBandsKey = eqBands.join(',');

  const [queue, setQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeatState] = useState<RepeatMode>('off');
  // Ordre d'origine de la file, pour le retrouver quand le mode aléatoire est coupé.
  const orderedQueueRef = useRef<Track[]>([]);
  const audioTapRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  const currentTrack = currentIndex >= 0 ? (queue[currentIndex] ?? null) : null;

  // Refs « latest value » pour les événements audio, timers et Media Session.
  const queueRef = useRef(queue);
  const currentIndexRef = useRef(currentIndex);
  const currentTrackRef = useRef(currentTrack);
  const isPlayingRef = useRef(isPlaying);
  const currentTimeRef = useRef(currentTime);
  const durationRef = useRef(duration);
  const volumeRef = useRef(volume);
  const shuffleRef = useRef(shuffle);
  const repeatRef = useRef(repeat);
  const qualityRef = useRef(quality);
  const scrobbleEnabledRef = useRef(scrobbleEnabled);
  const crossfadeRef = useRef(crossfade);
  const replayGainModeRef = useRef(replayGainMode);
  const eqEnabledRef = useRef(eqEnabled);
  const eqBandsRef = useRef(eqBands);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);
  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);
  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);
  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);
  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);
  useEffect(() => {
    shuffleRef.current = shuffle;
  }, [shuffle]);
  useEffect(() => {
    repeatRef.current = repeat;
  }, [repeat]);
  useEffect(() => {
    qualityRef.current = quality;
  }, [quality]);
  useEffect(() => {
    scrobbleEnabledRef.current = scrobbleEnabled;
  }, [scrobbleEnabled]);
  useEffect(() => {
    crossfadeRef.current = crossfade;
  }, [crossfade]);
  useEffect(() => {
    replayGainModeRef.current = replayGainMode;
  }, [replayGainMode]);
  useEffect(() => {
    eqEnabledRef.current = eqEnabled;
  }, [eqEnabled]);
  useEffect(() => {
    eqBandsRef.current = eqBands;
  }, [eqBands]);

  const deckElements = useCallback(
    (): [HTMLAudioElement | null, HTMLAudioElement | null] => [deck0Ref.current, deck1Ref.current],
    [],
  );

  const ensureEngine = useCallback((): AudioEngine | null => {
    if (engineRef.current) return engineRef.current;
    const el0 = deck0Ref.current;
    const el1 = deck1Ref.current;
    const AudioCtor: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!el0 || !el1 || !AudioCtor) return null;

    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioCtor();
      const master = ctx.createGain();
      master.gain.value = volumeRef.current;

      const filters: BiquadFilterNode[] = [];
      for (const frequency of EQ_FREQUENCIES) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'peaking';
        filter.frequency.value = frequency;
        filter.Q.value = 1;
        filter.gain.value = 0;
        if (filters.length > 0) {
          filters[filters.length - 1].connect(filter);
        }
        filters.push(filter);
      }
      filters[filters.length - 1].connect(master);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      master.connect(analyser);
      analyser.connect(ctx.destination);

      const buildDeck = (element: HTMLAudioElement): DeckNodes => {
        const source = ctx!.createMediaElementSource(element);
        const replayGain = ctx!.createGain();
        const fade = ctx!.createGain();
        source.connect(replayGain);
        replayGain.connect(fade);
        fade.connect(filters[0]);
        element.volume = 1;
        return { source, replayGain, fade };
      };

      const engine: AudioEngine = {
        ctx,
        decks: [buildDeck(el0), buildDeck(el1)],
        eq: filters,
        master,
        analyser,
      };
      engineRef.current = engine;
      return engine;
    } catch (error) {
      console.warn('Web Audio unavailable; falling back to basic playback', error);
      if (ctx) {
        void ctx.close().catch(() => undefined);
      }
      engineRef.current = null;
      return null;
    }
  }, []);

  // Initialise le graphe Web Audio une seule fois (StrictMode compris).
  useEffect(() => {
    const engine = ensureEngine();
    if (!engine) return;
    engine.master.gain.value = volumeRef.current;
  }, [ensureEngine]);

  // Volume maître.
  useEffect(() => {
    const engine = engineRef.current ?? ensureEngine();
    if (engine) {
      const now = engine.ctx.currentTime;
      engine.master.gain.cancelScheduledValues(now);
      engine.master.gain.setTargetAtTime(volume, now, 0.02);
      for (const element of deckElements()) {
        if (element) element.volume = 1;
      }
    } else {
      for (const element of deckElements()) {
        if (element) element.volume = volume;
      }
    }
  }, [volume, ensureEngine, deckElements]);

  // Égaliseur 10 bandes.
  useEffect(() => {
    const engine = engineRef.current ?? ensureEngine();
    if (!engine) return;
    const bands = eqEnabledRef.current ? eqBandsRef.current : EQ_FREQUENCIES.map(() => 0);
    const now = engine.ctx.currentTime;
    engine.eq.forEach((filter, index) => {
      filter.gain.cancelScheduledValues(now);
      filter.gain.setTargetAtTime(bands[index] ?? 0, now, 0.02);
    });
  }, [eqEnabled, eqBandsKey, ensureEngine]);

  // ReplayGain sur la piste active.
  useEffect(() => {
    const engine = engineRef.current ?? ensureEngine();
    if (!engine || !currentTrackRef.current) return;
    applyReplayGainToDeck(engine, activeDeckRef.current, currentTrackRef.current, replayGainMode);
  }, [currentTrack?.id, currentIndex, replayGainMode, ensureEngine]);

  const stopTransition = useCallback(() => {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    transitioningRef.current = false;
    transitionTargetRef.current = null;
  }, []);

  const resetDecksForManualStart = useCallback(() => {
    stopTransition();
    const engine = engineRef.current;
    const els = deckElements();
    for (let index = 0; index < els.length; index += 1) {
      const element = els[index];
      if (!element) continue;
      element.pause();
      if (element.dataset.trackKey) {
        try {
          element.currentTime = 0;
        } catch {
          // Élément sans source chargée.
        }
      }
      if (engine) rampGain(engine, index as 0 | 1, 1, 0);
    }
  }, [deckElements, stopTransition]);

  const advanceTo = useCallback(
    (index: number) => {
      const q = queueRef.current;
      if (index < 0 || index >= q.length) return;
      stopTransition();
      const els = deckElements();
      const nextIndex = (index % 2) as 0 | 1;
      const expectedKey = trackKey(q[index], qualityRef.current);
      const nextDeck = els[nextIndex];
      const hasExpected = Boolean(nextDeck && nextDeck.dataset.trackKey === expectedKey);

      let resumeAt = 0;
      if (nextDeck && hasExpected) {
        if (nextDeck.paused) {
          try {
            nextDeck.currentTime = 0;
          } catch {
            // ignorer
          }
          if (engineRef.current) rampGain(engineRef.current, nextIndex, 1, 0);
          void engineRef.current?.ctx.resume();
          void nextDeck.play().catch(() => undefined);
        } else {
          // Handoff gapless/crossfade déjà en cours : la piste suivante a avancé.
          resumeAt = nextDeck.currentTime;
          if (engineRef.current) rampGain(engineRef.current, nextIndex, 1, 0);
        }
      }

      // Met en pause et réinitialise toute autre deck (ancienne piste ou piste non chargée).
      for (let deckIndex = 0; deckIndex < els.length; deckIndex += 1) {
        if (deckIndex === nextIndex && hasExpected) continue;
        const element = els[deckIndex];
        if (!element) continue;
        element.pause();
        if (element.dataset.trackKey) {
          try {
            element.currentTime = 0;
          } catch {
            // ignorer
          }
        }
        if (engineRef.current) rampGain(engineRef.current, deckIndex as 0 | 1, 1, 0);
      }

      handoffAdvanceRef.current = { trackId: q[index].id, time: resumeAt };
      setCurrentIndex(index);
      setCurrentTime(resumeAt);
      currentTimeRef.current = resumeAt;
      setDuration(q[index].duration ?? 0);
      durationRef.current = q[index].duration ?? 0;
      setIsPlaying(true);
    },
    [deckElements, stopTransition],
  );

  const startHandoff = useCallback(
    (fromIndex: number, fadeSeconds: number) => {
      if (transitioningRef.current) return;
      const q = queueRef.current;
      const nextIndex = fromIndex + 1;
      const nextTrack = q[nextIndex];
      if (!nextTrack) return;
      const els = deckElements();
      const activeIndex = activeDeckRef.current;
      const nextDeckIndex = (nextIndex % 2) as 0 | 1;
      const oldDeck = els[activeIndex];
      const nextDeck = els[nextDeckIndex];
      if (!oldDeck || !nextDeck) return;
      if (nextDeck.dataset.trackKey !== trackKey(nextTrack, qualityRef.current)) return;
      if (nextDeck.readyState < 2) return;

      const engine = engineRef.current ?? ensureEngine();
      const fade = Math.max(0.05, fadeSeconds);
      if (engine) {
        applyReplayGainToDeck(engine, nextDeckIndex, nextTrack, replayGainModeRef.current);
        rampGain(engine, activeIndex, 0, fade);
        rampGain(engine, nextDeckIndex, 0, 0);
        rampGain(engine, nextDeckIndex, 1, fade);
      }
      try {
        nextDeck.currentTime = 0;
      } catch {
        // ignorer
      }
      void engine?.ctx.resume();
      void nextDeck.play().catch(() => {
        stopTransition();
        if (engine) {
          rampGain(engine, activeIndex, 1, 0);
          rampGain(engine, nextDeckIndex, 1, 0);
        }
      });

      transitioningRef.current = true;
      transitionTargetRef.current = nextIndex;
      transitionTimerRef.current = window.setTimeout(() => {
        const target = transitionTargetRef.current;
        if (target !== null) advanceTo(target);
      }, fade * 1000);
    },
    [advanceTo, deckElements, ensureEngine, stopTransition],
  );

  const handleDeckEnded = useCallback(
    (deckIndex: 0 | 1) => {
      if (deckIndex !== activeDeckRef.current) return;
      const index = currentIndexRef.current;
      if (transitioningRef.current) {
        advanceTo(transitionTargetRef.current ?? index + 1);
        return;
      }
      const queueLength = queueRef.current.length;
      if (repeatRef.current === 'one' || (repeatRef.current === 'all' && queueLength === 1)) {
        const active = deckIndex === 0 ? deck0Ref.current : deck1Ref.current;
        if (!active) return;
        active.currentTime = 0;
        setCurrentTime(0);
        currentTimeRef.current = 0;
        scrobbledTrackRef.current = null;
        void active.play().catch(() => setIsPlaying(false));
        return;
      }
      if (repeatRef.current === 'all' && index + 1 >= queueLength) {
        advanceTo(0);
        return;
      }
      if (index + 1 < queueRef.current.length) {
        advanceTo(index + 1);
        return;
      }
      const element = deckIndex === 0 ? deck0Ref.current : deck1Ref.current;
      if (element) {
        element.pause();
        try {
          element.currentTime = 0;
        } catch {
          // ignorer
        }
      }
      setCurrentTime(0);
      currentTimeRef.current = 0;
      setIsPlaying(false);
    },
    [advanceTo],
  );

  const handleTimeUpdate = useCallback(
    (deckIndex: 0 | 1) => {
      if (deckIndex !== activeDeckRef.current) return;
      const element = deckIndex === 0 ? deck0Ref.current : deck1Ref.current;
      if (!element) return;
      const time = element.currentTime;
      setCurrentTime(time);
      currentTimeRef.current = time;

      const track = currentTrackRef.current;
      if (!track) return;

      // Scrobbling à 50 % / 4 min.
      if (scrobbleEnabledRef.current && scrobbledTrackRef.current !== track.id) {
        const knownDuration =
          Number.isFinite(element.duration) && element.duration > 0
            ? element.duration
            : (track.duration ?? 0);
        if (knownDuration > 0) {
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
        }
      }

      // Handoff gapless / crossfade vers la piste préchargée.
      if (transitioningRef.current || repeatRef.current === 'one') return;
      const q = queueRef.current;
      const index = currentIndexRef.current;
      if (index + 1 >= q.length) return;
      const knownDuration =
        Number.isFinite(element.duration) && element.duration > 0
          ? element.duration
          : (track.duration ?? 0);
      if (knownDuration <= 0) return;
      const remaining = knownDuration - time;
      if (remaining <= 0.01) return;
      const configured = crossfadeRef.current;
      const windowSeconds = configured > 0 ? configured : GAPLESS_HANDOFF_SECONDS;
      if (remaining <= windowSeconds) {
        startHandoff(index, Math.min(windowSeconds, Math.max(0.05, remaining)));
      }
    },
    [startHandoff],
  );

  const handleLoadedMetadata = useCallback((deckIndex: 0 | 1) => {
    if (deckIndex !== activeDeckRef.current) return;
    const element = deckIndex === 0 ? deck0Ref.current : deck1Ref.current;
    if (!element) return;
    if (Number.isFinite(element.duration) && element.duration > 0) {
      setDuration(element.duration);
      durationRef.current = element.duration;
    } else if (currentTrackRef.current?.duration) {
      setDuration(currentTrackRef.current.duration);
      durationRef.current = currentTrackRef.current.duration;
    }
  }, []);

  // Reset de l'état de scrobble et du temps à chaque changement de piste
  // (en conservant le temps courant lors d'un crossfade déjà avancé).
  useEffect(() => {
    scrobbledTrackRef.current = null;
    nowPlayingRef.current = null;
    const handoff = handoffAdvanceRef.current;
    handoffAdvanceRef.current = null;
    const initialTime =
      handoff && currentTrack && handoff.trackId === currentTrack.id ? handoff.time : 0;
    setCurrentTime(initialTime);
    currentTimeRef.current = initialTime;
    if (currentTrack) {
      setDuration(currentTrack.duration ?? 0);
      durationRef.current = currentTrack.duration ?? 0;
    } else {
      setDuration(0);
      durationRef.current = 0;
    }
  }, [currentTrack?.id]);

  // Chargement de la piste active (locale si téléchargée), préchargement de la suivante.
  useEffect(() => {
    const els = deckElements();
    if (!els[0] || !els[1]) return;
    const engine = engineRef.current ?? ensureEngine();
    let cancelled = false;

    if (!currentTrack) {
      activeDeckRef.current = 0;
      unloadDeck(els[0]);
      unloadDeck(els[1]);
      if (engine) {
        rampGain(engine, 0, 1, 0);
        rampGain(engine, 1, 1, 0);
      }
      return;
    }

    const activeIndex = (((currentIndex % 2) + 2) % 2) as 0 | 1;
    const inactiveIndex = (1 - activeIndex) as 0 | 1;
    activeDeckRef.current = activeIndex;
    const active = els[activeIndex]!;
    const inactive = els[inactiveIndex]!;
    const track = currentTrack;
    const nextTrack = queue[currentIndex + 1];

    const loadActive = async () => {
      const key = trackKey(track, quality);
      if (active.dataset.trackKey !== key) {
        const localUrl = await getDownloadedObjectUrl(user.id, track.id);
        if (cancelled) return;
        active.dataset.trackKey = key;
        active.src = localUrl ?? mediaUrl(streamPath(track, quality)) ?? '';
        active.load();
        try {
          active.currentTime = 0;
        } catch {
          // ignorer
        }
      }
      if (cancelled) return;
      if (engine) {
        rampGain(engine, activeIndex, 1, 0);
        applyReplayGainToDeck(engine, activeIndex, track, replayGainModeRef.current);
      }
      if (isPlaying) {
        void engine?.ctx.resume();
        void active.play().catch((error: unknown) => {
          if (!(error instanceof DOMException && error.name === 'AbortError')) {
            setIsPlaying(false);
          }
        });
      } else {
        active.pause();
      }
    };
    void loadActive();

    const loadNext = async () => {
      if (!nextTrack) {
        unloadDeck(inactive);
        return;
      }
      const nextKey = trackKey(nextTrack, quality);
      if (inactive.dataset.trackKey === nextKey) {
        if (engine) {
          applyReplayGainToDeck(engine, inactiveIndex, nextTrack, replayGainModeRef.current);
        }
        return;
      }
      const localUrl = await getDownloadedObjectUrl(user.id, nextTrack.id);
      if (cancelled) return;
      inactive.pause();
      inactive.dataset.trackKey = nextKey;
      inactive.src = localUrl ?? mediaUrl(streamPath(nextTrack, quality)) ?? '';
      inactive.preload = 'auto';
      inactive.load();
      if (engine) {
        applyReplayGainToDeck(engine, inactiveIndex, nextTrack, replayGainModeRef.current);
      }
    };
    void loadNext();

    // Précharge les 2-3 pistes suivantes dans le Cache Storage du service worker (PWA).
    if (isPlaying && !isTauri && 'serviceWorker' in navigator) {
      for (let offset = 1; offset <= PREFETCH_AHEAD; offset += 1) {
        const upcoming = queue[currentIndex + offset];
        if (upcoming) prefetchMedia(streamPath(upcoming, quality));
      }
    }

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, currentIndex, isPlaying, quality, queue, deckElements, ensureEngine, user.id]);

  // Annonce « now playing » à Navidrome (submission=false).
  useEffect(() => {
    if (!currentTrack || !isPlaying) return;
    if (nowPlayingRef.current === currentTrack.id) return;
    nowPlayingRef.current = currentTrack.id;
    void api
      .scrobble({
        track_id: currentTrack.id,
        album_id: currentTrack.album_id ?? undefined,
        artist_id: currentTrack.artist_id ?? undefined,
        submission: false,
      })
      .catch(() => {
        // Notification best-effort.
      });
  }, [currentTrack, isPlaying]);

  /** Installe une nouvelle file ; en mode aléatoire, la piste choisie passe en tête. */
  const startQueue = useCallback((tracks: Track[], index: number): Track => {
    const track = tracks[index];
    orderedQueueRef.current = [...tracks];
    if (shuffleRef.current) {
      const rest = tracks.filter((_, itemIndex) => itemIndex !== index);
      setQueue([track, ...shuffled(rest)]);
      setCurrentIndex(0);
    } else {
      setQueue([...tracks]);
      setCurrentIndex(index);
    }
    return track;
  }, []);

  const playTrack = useCallback(
    (track: Track, contextQueue?: Track[]) => {
      const nextQueue = contextQueue && contextQueue.length > 0 ? [...contextQueue] : [track];
      let index = nextQueue.findIndex((item) => item.id === track.id);
      if (index === -1) {
        nextQueue.push(track);
        index = nextQueue.length - 1;
      }

      if (
        currentTrackRef.current?.id === track.id &&
        currentIndexRef.current === index &&
        queueRef.current.length === nextQueue.length
      ) {
        const activeIndex = activeDeckRef.current;
        const element = activeIndex === 0 ? deck0Ref.current : deck1Ref.current;
        if (element) {
          try {
            element.currentTime = 0;
          } catch {
            // ignorer
          }
        }
        handoffAdvanceRef.current = null;
        setCurrentTime(0);
        currentTimeRef.current = 0;
        scrobbledTrackRef.current = null;
        nowPlayingRef.current = null;
        void engineRef.current?.ctx.resume();
        setIsPlaying(true);
        void element?.play().catch(() => undefined);
        return;
      }

      resetDecksForManualStart();
      handoffAdvanceRef.current = null;
      startQueue(nextQueue, index);
      setCurrentTime(0);
      currentTimeRef.current = 0;
      setDuration(track.duration ?? 0);
      durationRef.current = track.duration ?? 0;
      scrobbledTrackRef.current = null;
      nowPlayingRef.current = null;
      void engineRef.current?.ctx.resume();
      setIsPlaying(true);
    },
    [resetDecksForManualStart, startQueue],
  );

  const playQueue = useCallback(
    (tracks: Track[], startIndex = 0) => {
      if (tracks.length === 0) return;
      const index = Math.max(0, Math.min(startIndex, tracks.length - 1));
      resetDecksForManualStart();
      handoffAdvanceRef.current = null;
      startQueue(tracks, index);
      setCurrentTime(0);
      currentTimeRef.current = 0;
      setDuration(tracks[index].duration ?? 0);
      durationRef.current = tracks[index].duration ?? 0;
      scrobbledTrackRef.current = null;
      nowPlayingRef.current = null;
      void engineRef.current?.ctx.resume();
      setIsPlaying(true);
    },
    [resetDecksForManualStart, startQueue],
  );

  const toggleShuffle = useCallback(() => {
    const enabled = !shuffleRef.current;
    shuffleRef.current = enabled;
    setShuffle(enabled);
    // La piste en cours garde son index : sa parité désigne la platine active.
    const index = currentIndexRef.current;
    const played = queueRef.current.slice(0, index + 1);
    const upcoming = queueRef.current.slice(index + 1);
    if (enabled) {
      orderedQueueRef.current = [...queueRef.current];
      setQueue([...played, ...shuffled(upcoming)]);
      return;
    }
    const rank = new Map(orderedQueueRef.current.map((track, position) => [track, position]));
    const position = (track: Track) => rank.get(track) ?? Number.MAX_SAFE_INTEGER;
    const current = queueRef.current[index];
    const pivot = current ? position(current) : -1;
    const ordered = [...upcoming].sort((left, right) => position(left) - position(right));
    setQueue([
      ...played,
      ...ordered.filter((track) => position(track) > pivot),
      ...ordered.filter((track) => position(track) <= pivot),
    ]);
  }, []);

  const setRepeat = useCallback((mode: RepeatMode) => {
    repeatRef.current = mode;
    setRepeatState(mode);
  }, []);

  const addToQueue = useCallback((track: Track) => {
    setQueue((previous) => {
      if (previous.some((item) => item.id === track.id)) {
        return previous;
      }
      if (previous.length === 0) {
        setCurrentIndex(0);
        setDuration(track.duration ?? 0);
        durationRef.current = track.duration ?? 0;
      }
      return [...previous, track];
    });
  }, []);

  const removeFromQueue = useCallback(
    (index: number) => {
      const currentQueue = queueRef.current;
      if (index < 0 || index >= currentQueue.length) return;
      const nextQueue = currentQueue.filter((_, itemIndex) => itemIndex !== index);
      if (index === currentIndexRef.current) {
        if (nextQueue.length === 0) {
          resetDecksForManualStart();
          handoffAdvanceRef.current = null;
          setQueue([]);
          setCurrentIndex(-1);
          setIsPlaying(false);
          setCurrentTime(0);
          setDuration(0);
          return;
        }
        const nextIndex = Math.min(index, nextQueue.length - 1);
        resetDecksForManualStart();
        handoffAdvanceRef.current = null;
        setQueue(nextQueue);
        setCurrentIndex(nextIndex);
        setCurrentTime(0);
        setDuration(nextQueue[nextIndex].duration ?? 0);
        setIsPlaying(true);
      } else {
        setQueue(nextQueue);
        if (index < currentIndexRef.current) {
          setCurrentIndex(currentIndexRef.current - 1);
        }
      }
    },
    [resetDecksForManualStart],
  );

  const clearQueue = useCallback(() => {
    resetDecksForManualStart();
    handoffAdvanceRef.current = null;
    setQueue([]);
    setCurrentIndex(-1);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    scrobbledTrackRef.current = null;
    nowPlayingRef.current = null;
  }, [resetDecksForManualStart]);

  // Le logout émet cet événement pour vider la file même hors du contexte lecteur.
  useEffect(() => {
    const handleClear = () => clearQueue();
    window.addEventListener(PLAYER_CLEAR_EVENT, handleClear);
    return () => window.removeEventListener(PLAYER_CLEAR_EVENT, handleClear);
  }, [clearQueue]);

  const togglePlay = useCallback(() => {
    if (!currentTrackRef.current) {
      return;
    }
    const nextPlaying = !isPlayingRef.current;
    if (nextPlaying) {
      void engineRef.current?.ctx.resume();
    }
    setIsPlaying(nextPlaying);
  }, []);

  const next = useCallback(() => {
    const q = queueRef.current;
    if (q.length === 0) return;
    const index = currentIndexRef.current;
    if (index + 1 < q.length) {
      advanceTo(index + 1);
      return;
    }
    if (repeatRef.current === 'all' && q.length > 1) {
      advanceTo(0);
      return;
    }
    stopTransition();
    const activeIndex = activeDeckRef.current;
    const element = activeIndex === 0 ? deck0Ref.current : deck1Ref.current;
    if (element) {
      element.pause();
      try {
        element.currentTime = 0;
      } catch {
        // ignorer
      }
    }
    setCurrentTime(0);
    currentTimeRef.current = 0;
    setIsPlaying(false);
  }, [advanceTo, stopTransition]);

  const seek = useCallback(
    (seconds: number) => {
      if (transitioningRef.current) {
        stopTransition();
        const els = deckElements();
        const activeIndex = activeDeckRef.current;
        const otherIndex = (1 - activeIndex) as 0 | 1;
        const other = els[otherIndex];
        if (other) {
          other.pause();
          if (other.dataset.trackKey) {
            try {
              other.currentTime = 0;
            } catch {
              // ignorer
            }
          }
        }
        const engine = engineRef.current;
        if (engine) {
          rampGain(engine, otherIndex, 1, 0);
          rampGain(engine, activeIndex, 1, 0);
        }
      }
      const activeIndex = activeDeckRef.current;
      const element = activeIndex === 0 ? deck0Ref.current : deck1Ref.current;
      const max = durationRef.current > 0 ? durationRef.current : seconds;
      const clamped = Math.max(0, Math.min(seconds, max));
      if (element && element.dataset.trackKey) {
        try {
          element.currentTime = clamped;
        } catch {
          // ignorer
        }
      }
      setCurrentTime(clamped);
      currentTimeRef.current = clamped;
    },
    [deckElements, stopTransition],
  );

  const prev = useCallback(() => {
    const q = queueRef.current;
    if (q.length === 0) return;
    if (currentTimeRef.current > 3) {
      seek(0);
      return;
    }
    const index = currentIndexRef.current;
    if (index > 0) {
      advanceTo(index - 1);
    } else {
      seek(0);
    }
  }, [advanceTo, seek]);

  const jumpTo = useCallback(
    (index: number) => {
      if (index < 0 || index >= queueRef.current.length) return;
      advanceTo(index);
    },
    [advanceTo],
  );

  const setVolume = useCallback((value: number) => {
    setVolumeState(Math.max(0, Math.min(1, value)));
  }, []);

  const getAnalyser = useCallback(
    () => engineRef.current?.analyser ?? null,
    [],
  );

  const createAudioTap = useCallback((): MediaStream | null => {
    const engine = engineRef.current;
    if (!engine) return null;
    const output = engine.eq[engine.eq.length - 1];
    if (audioTapRef.current) output.disconnect(audioTapRef.current);
    const tap = engine.ctx.createMediaStreamDestination();
    output.connect(tap);
    audioTapRef.current = tap;
    return tap.stream;
  }, []);

  // Media Session API : métadonnées, état, position et actions système.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    if (!currentTrack || typeof MediaMetadata === 'undefined') {
      session.metadata = null;
      return;
    }
    const artworkUrl = mediaUrl(currentTrack.artwork_url);
    session.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist ?? '',
      album: currentTrack.album ?? '',
      artwork: artworkUrl
        ? [{ src: artworkUrl, sizes: '300x300', type: 'image/jpeg' }]
        : [],
    });
  }, [currentTrack]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = !currentTrack
      ? 'none'
      : isPlaying
        ? 'playing'
        : 'paused';
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    const knownDuration = duration > 0 ? duration : (currentTrack.duration ?? 0);
    if (knownDuration <= 0 || !Number.isFinite(knownDuration)) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: knownDuration,
        playbackRate: 1,
        position: Math.min(Math.max(0, currentTime), knownDuration),
      });
    } catch {
      // Position ignorée si non supportée.
    }
  }, [currentTrack, currentTime, duration]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    const setHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Action non supportée par la plateforme.
      }
    };
    setHandler('play', () => {
      if (!currentTrackRef.current) return;
      void engineRef.current?.ctx.resume();
      setIsPlaying(true);
    });
    setHandler('pause', () => setIsPlaying(false));
    setHandler('stop', () => {
      setIsPlaying(false);
      seek(0);
    });
    setHandler('previoustrack', () => prev());
    setHandler('nexttrack', () => next());
    setHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') seek(details.seekTime);
    });
    setHandler('seekbackward', (details) => {
      seek(currentTimeRef.current - (details.seekOffset ?? 10));
    });
    setHandler('seekforward', (details) => {
      seek(currentTimeRef.current + (details.seekOffset ?? 10));
    });
    return () => {
      for (const action of [
        'play',
        'pause',
        'stop',
        'previoustrack',
        'nexttrack',
        'seekto',
        'seekbackward',
        'seekforward',
      ] as MediaSessionAction[]) {
        setHandler(action, null);
      }
    };
  }, [next, prev, seek]);

  // Raccourcis clavier globaux : Espace = lecture/pause, ←/→ = ±5 s.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (isEditableTarget(event.target)) return;
      if (event.code === 'Space') {
        event.preventDefault();
        togglePlay();
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        seek(currentTimeRef.current - 5);
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        seek(currentTimeRef.current + 5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [seek, togglePlay]);

  const value = useMemo<PlayerValue>(
    () => ({
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      volume,
      shuffle,
      repeat,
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
      toggleShuffle,
      setRepeat,
      createAudioTap,
      getAnalyser,
    }),
    [
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      volume,
      shuffle,
      repeat,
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
      toggleShuffle,
      setRepeat,
      createAudioTap,
      getAnalyser,
    ],
  );

  const progress = useMemo<PlayerProgressValue>(
    () => ({ currentTime, duration }),
    [currentTime, duration],
  );

  return (
    <PlayerContext.Provider value={value}>
      <PlayerProgressContext.Provider value={progress}>
        {children}
      </PlayerProgressContext.Provider>
      <audio
        ref={deck0Ref}
        crossOrigin="anonymous"
        preload="auto"
        onTimeUpdate={() => handleTimeUpdate(0)}
        onLoadedMetadata={() => handleLoadedMetadata(0)}
        onEnded={() => handleDeckEnded(0)}
      />
      <audio
        ref={deck1Ref}
        crossOrigin="anonymous"
        preload="auto"
        onTimeUpdate={() => handleTimeUpdate(1)}
        onLoadedMetadata={() => handleLoadedMetadata(1)}
        onEnded={() => handleDeckEnded(1)}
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

/** Position de lecture isolée : seuls les composants abonnés se re-rendent à chaque tick. */
export function usePlayerProgress(): PlayerProgressValue {
  const context = useContext(PlayerProgressContext);
  if (!context) {
    throw new Error('usePlayerProgress must be used within PlayerProvider');
  }
  return context;
}
