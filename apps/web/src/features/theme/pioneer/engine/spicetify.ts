import { api, mediaUrl } from '../../../../lib/api';
import type { FavoritesResponse, LyricsPayload, Track } from '../../../../lib/api';
import type { RepeatMode } from '../../../../lib/player';
import { fromSpotifyPath, fromUri, toSpotifyPath, toUri } from './paths';

/** Dernier état connu de 7MI, relu par le moteur à chaque échantillonnage. */
export interface HostState {
  track: Track | null;
  queue: Track[];
  currentIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  liked: boolean;
  favorites: FavoritesResponse | undefined;
  username: string;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleShuffle: () => void;
  setRepeat: (mode: RepeatMode) => void;
  toggleLiked: () => void;
  playQueue: (tracks: Track[], startIndex?: number) => void;
  createAudioTap: () => MediaStream | null;
  navigate: (to: string) => void;
  notify: (message: string) => void;
  showModal: (modal: { title: string; content: HTMLElement } | null) => void;
}

type PlayerEvent = 'songchange' | 'onplaypause';

const REPEAT_MODES: RepeatMode[] = ['off', 'all', 'one'];
const LYRICS_URL = /lyrics\/v2\/track\/([^?]+)/;

function toMetadata(track: Track): Record<string, string> {
  const image = mediaUrl(track.artwork_url) ?? '';
  return {
    title: track.title,
    artist_name: track.artist ?? '',
    album_title: track.album ?? '',
    image_url: image,
    image_large_url: image,
    image_xlarge_url: image,
  };
}

function toItem(track: Track, durationSeconds: number) {
  return {
    uri: toUri('track', track.id),
    name: track.title,
    duration: { milliseconds: Math.round(durationSeconds * 1000) },
    artists: [
      {
        name: track.artist ?? '',
        uri: track.artist_id ? toUri('artist', track.artist_id) : '',
      },
    ],
    album: {
      name: track.album ?? '',
      uri: track.album_id ? toUri('album', track.album_id) : '',
    },
    images: track.artwork_url ? [{ url: mediaUrl(track.artwork_url) ?? '' }] : [],
    metadata: toMetadata(track),
  };
}

function contextUri(queue: Track[], track: Track): string {
  const albumId = track.album_id;
  if (albumId && queue.length > 1 && queue.every((item) => item.album_id === albumId)) {
    return toUri('album', albumId);
  }
  return toUri('track', track.id);
}

function toLyricsResponse(lyrics: LyricsPayload) {
  const plain = lyrics.plain?.split(/\r?\n/) ?? [];
  const lines = lyrics.lines.length > 0
    ? lyrics.lines.map((line) => ({
        startTimeMs: String(Math.round((line.start ?? 0) * 1000)),
        words: line.text,
      }))
    : plain.map((words) => ({ startTimeMs: '0', words }));
  return { lyrics: { syncType: lyrics.synced ? 'LINE_SYNCED' : 'UNSYNCED', lines } };
}

async function resolveContext(state: HostState, uri: string): Promise<Track[]> {
  if (uri.includes(':collection')) return state.favorites?.tracks ?? [];
  const { kind, id } = fromUri(uri);
  if (kind === 'playlist') return (await api.playlist(id)).tracks;
  if (kind === 'album') return (await api.album(id)).tracks;
  if (kind === 'track') return [(await api.song(id)).song];
  throw new Error(`Unsupported context: ${uri}`);
}

/**
 * Installe `window.Spicetify`, la seule API que le moteur PioneerVFD connaît,
 * branchée sur le lecteur, la bibliothèque et le routeur de 7MI.
 */
export function installSpicetify(getState: () => HostState) {
  const playerEvents = new EventTarget();
  const routeListeners = new Set<(location: { pathname: string }) => void>();
  const location = () => ({ pathname: toSpotifyPath(window.location.pathname) });

  const play = async (uri: string, skipTo?: { uri?: string; index?: number }) => {
    const tracks = await resolveContext(getState(), uri);
    if (tracks.length === 0) throw new Error('Empty context');
    const wanted = skipTo?.uri ? fromUri(skipTo.uri).id : null;
    const index = wanted ? tracks.findIndex((track) => track.id === wanted) : (skipTo?.index ?? 0);
    getState().playQueue(tracks, Math.max(0, index));
  };

  const push = (path: string) => {
    const state = getState();
    const trackMatch = path.match(/^\/track\/(.+)$/);
    if (trackMatch) {
      const albumId = state.track?.album_id;
      state.navigate(albumId ? `/albums/${encodeURIComponent(albumId)}` : '/queue');
      return;
    }
    state.navigate(fromSpotifyPath(path));
  };

  const spicetify = {
    Player: {
      get data() {
        const { track, queue, currentIndex, duration, shuffle, repeat, isPlaying } = getState();
        if (!track) return null;
        return {
          item: toItem(track, duration || track.duration || 0),
          nextItems: queue.slice(currentIndex + 1).map((item) => toItem(item, item.duration ?? 0)),
          context: { uri: contextUri(queue, track) },
          duration: Math.round((duration || track.duration || 0) * 1000),
          shuffle,
          repeat: REPEAT_MODES.indexOf(repeat),
          isPaused: !isPlaying,
        };
      },
      isPlaying: () => getState().isPlaying,
      togglePlay: () => getState().togglePlay(),
      play: () => {
        if (!getState().isPlaying) getState().togglePlay();
      },
      pause: () => {
        if (getState().isPlaying) getState().togglePlay();
      },
      next: () => getState().next(),
      back: () => getState().prev(),
      seek: (milliseconds: number) => getState().seek(milliseconds / 1000),
      getProgress: () => getState().currentTime * 1000,
      getDuration: () => {
        const { duration, track } = getState();
        return (duration || track?.duration || 0) * 1000;
      },
      getVolume: () => getState().volume,
      setVolume: (volume: number) => getState().setVolume(volume),
      getShuffle: () => getState().shuffle,
      toggleShuffle: () => getState().toggleShuffle(),
      getRepeat: () => REPEAT_MODES.indexOf(getState().repeat),
      toggleRepeat: () => {
        const { repeat, setRepeat } = getState();
        setRepeat(REPEAT_MODES[(REPEAT_MODES.indexOf(repeat) + 1) % REPEAT_MODES.length]);
      },
      getHeart: () => getState().liked,
      toggleHeart: () => getState().toggleLiked(),
      playUri: (uri: string) => play(uri),
      addEventListener: (type: PlayerEvent, listener: EventListener) =>
        playerEvents.addEventListener(type, listener),
      removeEventListener: (type: PlayerEvent, listener: EventListener) =>
        playerEvents.removeEventListener(type, listener),
    },
    Queue: {
      get nextTracks() {
        const { queue, currentIndex } = getState();
        return queue.slice(currentIndex + 1).map((track) => ({
          uri: toUri('track', track.id),
          metadata: toMetadata(track),
        }));
      },
    },
    Platform: {
      History: {
        get location() {
          return location();
        },
        push,
        goBack: () => window.history.back(),
        listen: (listener: (location: { pathname: string }) => void) => {
          routeListeners.add(listener);
          return () => routeListeners.delete(listener);
        },
      },
      RootlistAPI: {
        getContents: async () => ({
          items: (await api.playlists()).playlists.map((playlist) => ({
            uri: toUri('playlist', playlist.id),
            name: playlist.name,
          })),
        }),
      },
      LibraryAPI: {
        getTracks: async () => ({
          items: (getState().favorites ?? (await api.favorites())).tracks.map((track) =>
            toItem(track, track.duration ?? 0),
          ),
        }),
      },
      PlaylistAPI: {
        getContents: async (uri: string) => ({
          items: (await api.playlist(fromUri(uri).id)).tracks.map((track) =>
            toItem(track, track.duration ?? 0),
          ),
        }),
      },
      UserAPI: { getUser: async () => ({ username: getState().username }) },
      PlayerAPI: {
        play: (
          context: { uri: string },
          _origin: unknown,
          options?: { skipTo?: { uri?: string; index?: number } },
        ) => play(context.uri, options?.skipTo),
      },
    },
    CosmosAsync: {
      get: async (url: string) => {
        const match = url.match(LYRICS_URL);
        if (!match) throw new Error('Resolver not found');
        return toLyricsResponse((await api.lyrics(decodeURIComponent(match[1]))).lyrics);
      },
    },
    PopupModal: {
      display: ({ title, content }: { title: string; content: HTMLElement }) =>
        getState().showModal({ title, content }),
      hide: () => getState().showModal(null),
    },
    showNotification: (message: string) => getState().notify(message),
  };

  Object.assign(window, {
    Spicetify: spicetify,
    __PVFD_HOST__: {
      requestPulseStream: async () => {
        const stream = getState().createAudioTap();
        if (!stream) throw new Error('Web Audio unavailable');
        return stream;
      },
    },
  });

  return {
    emit: (type: PlayerEvent) => playerEvents.dispatchEvent(new Event(type)),
    routeChanged: () => routeListeners.forEach((listener) => listener(location())),
  };
}

let engineStarted = false;

export function isEngineStarted(): boolean {
  return engineStarted;
}

/** Le moteur n'a pas d'arrêt propre : il démarre une fois, et quitter le thème recharge la page. */
export async function startEngine(): Promise<void> {
  if (engineStarted) return;
  engineStarted = true;
  await import('../vendor/pioneerVFD.js');
}
