import '@fontsource/vt323/400.css';
import '@fontsource/share-tech-mono/400.css';
import '@fontsource/iceland/400.css';
import '@fontsource/silkscreen/400.css';
import '@fontsource/barlow-condensed/400-italic.css';
import '../vendor/user.css';
import './bridge.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../../../../lib/api';
import { useAuthUser } from '../../../../lib/auth';
import { usePlayer, usePlayerProgress } from '../../../../lib/player';
import { usePreferences } from '../../../../lib/preferences';
import { useRouter } from '../../../../lib/router';
import {
  PREF_ENGINE,
  readEngineSnapshot,
  seedEngineSettings,
  settingsFromSnapshot,
} from '../engine/settings';
import { installSpicetify, startEngine } from '../engine/spicetify';
import type { HostState } from '../engine/spicetify';
import { PREF_PIONEER } from '../theme';
import { useTheme } from '../ThemeProvider';

let host: ReturnType<typeof installSpicetify> | null = null;
let hostState: HostState | null = null;

function getHostState(): HostState {
  if (!hostState) throw new Error('PioneerVFD host is not ready');
  return hostState;
}

/** Relie le moteur PioneerVFD à 7MI, et rend ses fenêtres et ses notifications. */
export function PioneerEngine() {
  const user = useAuthUser();
  const queryClient = useQueryClient();
  const { pathname, navigate } = useRouter();
  const { preferences, isLoading, setPreference } = usePreferences();
  const { settings } = useTheme();
  const player = usePlayer();
  const { currentTime, duration } = usePlayerProgress();
  const trackId = player.currentTrack?.id ?? null;

  const [modal, setModal] = useState<{ title: string; content: HTMLElement } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const favoritesKey = ['user', user.id, 'favorites'];
  const favoritesQuery = useQuery({
    queryKey: favoritesKey,
    queryFn: api.favorites,
    staleTime: 30_000,
  });
  const likedMutation = useMutation({
    mutationFn: ({ id, liked }: { id: string; liked: boolean }) =>
      api.toggleFavorite('track', id, liked),
    onSettled: () => queryClient.invalidateQueries({ queryKey: favoritesKey }),
  });
  const pendingLike = likedMutation.isPending ? likedMutation.variables : null;
  const liked =
    pendingLike && pendingLike.id === trackId
      ? pendingLike.liked
      : (favoritesQuery.data?.favorites.some(
          (entry) => entry.kind === 'track' && entry.id === trackId,
        ) ?? false);

  // Le moteur lit cet objet hors de React, à son propre rythme.
  hostState = {
    track: player.currentTrack,
    queue: player.queue,
    currentIndex: player.currentIndex,
    isPlaying: player.isPlaying,
    currentTime,
    duration,
    volume: player.volume,
    shuffle: player.shuffle,
    repeat: player.repeat,
    liked,
    favorites: favoritesQuery.data,
    username: user.username,
    togglePlay: player.togglePlay,
    next: player.next,
    prev: player.prev,
    seek: player.seek,
    setVolume: player.setVolume,
    toggleShuffle: player.toggleShuffle,
    setRepeat: player.setRepeat,
    toggleLiked: () => {
      if (trackId) likedMutation.mutate({ id: trackId, liked: !liked });
    },
    playQueue: player.playQueue,
    createAudioTap: player.createAudioTap,
    navigate,
    notify: setNotice,
    showModal: setModal,
  };

  const bootRef = useRef({ preferences, settings });
  bootRef.current = { preferences, settings };
  useEffect(() => {
    if (isLoading) return;
    host ??= installSpicetify(getHostState);
    seedEngineSettings(bootRef.current.preferences[PREF_ENGINE], bootRef.current.settings);
    startEngine().catch((error: unknown) => {
      console.error('PioneerVFD engine failed to load', error);
    });
  }, [isLoading]);

  useEffect(() => {
    host?.emit('songchange');
  }, [trackId, player.currentIndex]);
  useEffect(() => {
    host?.emit('onplaypause');
  }, [player.isPlaying]);
  useEffect(() => {
    host?.routeChanged();
  }, [pathname]);

  // Les menus de la façade écrivent dans localStorage : on recopie après chaque geste.
  const saveRef = useRef(setPreference);
  saveRef.current = setPreference;
  useEffect(() => {
    if (isLoading) return;
    let saved = JSON.stringify(readEngineSnapshot());
    let timer = 0;
    const onGesture = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const snapshot = readEngineSnapshot();
        const next = JSON.stringify(snapshot);
        if (next === saved) return;
        saved = next;
        saveRef.current(PREF_ENGINE, snapshot);
        saveRef.current(PREF_PIONEER, {
          ...bootRef.current.settings,
          ...settingsFromSnapshot(snapshot),
        });
      }, 600);
    };
    document.addEventListener('click', onGesture, true);
    document.addEventListener('keydown', onGesture, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', onGesture, true);
      document.removeEventListener('keydown', onGesture, true);
    };
  }, [isLoading]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const mountModalContent = useCallback(
    (node: HTMLDivElement | null) => {
      if (node && modal) node.replaceChildren(modal.content);
    },
    [modal],
  );

  return (
    <>
      {modal ? (
        <div className="GenericModal__overlay" onClick={() => setModal(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={modal.title}
            onClick={(event) => event.stopPropagation()}
          >
            <div>
              <h2>{modal.title}</h2>
              <div ref={mountModalContent} />
            </div>
          </div>
        </div>
      ) : null}
      {notice ? (
        <div className="notistack-Snackbar" role="status">
          <span>{notice}</span>
        </div>
      ) : null}
    </>
  );
}
