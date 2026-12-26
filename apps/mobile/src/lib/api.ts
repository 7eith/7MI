import type { Session } from './storage';
import type {
  Album,
  Artist,
  Favorites,
  Home,
  Lyrics,
  Mix,
  MusicRequest,
  Playlist,
  RemoteAlbum,
  RequestAccess,
  SearchItem,
  Track,
  User,
} from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 20_000;

let session: Session | null = null;
let onUnauthorized: () => void = () => undefined;

export function setApiSession(value: Session | null): void {
  session = value;
  ticket = null;
}

export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

/** « musique.maison.fr » → « https://musique.maison.fr » ; une adresse locale reste en http. */
export function normalizeServer(input: string): string {
  const value = input.trim().replace(/\/+$/, '').replace(/\/api$/, '');
  if (/^https?:\/\//i.test(value)) return value;
  const host = value.split(/[:/]/)[0];
  const local =
    host === 'localhost' ||
    host.endsWith('.local') ||
    !host.includes('.') ||
    /^(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(host);
  return `${local ? 'http' : 'https'}://${value}`;
}

async function send<T>(
  server: string,
  path: string,
  options: { method?: string; body?: unknown; token?: string; headers?: Record<string, string> } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  let payload: unknown = null;
  try {
    response = await fetch(`${server}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    payload = await response.json().catch(() => null);
  } catch {
    throw new ApiError(0, 'unreachable', 'Server unreachable');
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(
      response.status,
      error?.code ?? 'http_error',
      error?.message ?? `HTTP ${response.status}`,
    );
  }
  return payload as T;
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const current = session;
  if (!current) throw new ApiError(401, 'unauthorized', 'Not signed in');
  try {
    return await send<T>(current.server, path, { method, body, token: current.token });
  } catch (error) {
    // Une réponse tardive de l'ancien compte ne doit pas déconnecter le nouveau.
    if (error instanceof ApiError && error.status === 401 && session === current) onUnauthorized();
    throw error;
  }
}

/** Vérifie que l'adresse est bien un serveur 7MI, puis ouvre une session. */
export async function signIn(
  address: string,
  username: string,
  password: string,
): Promise<{ session: Session; user: User }> {
  const server = normalizeServer(address);
  const config = await send<{ api_version?: string } | null>(server, '/api/config').catch((error) => {
    if (error instanceof ApiError && error.status === 0) throw error;
    return null;
  });
  if (!config?.api_version) throw new ApiError(0, 'not_7mi', 'Not a 7MI server');
  const result = await send<{ user: User; token?: string }>(server, '/api/auth/login', {
    method: 'POST',
    body: { username: username.trim(), password },
    headers: { 'X-7MI-Client': 'native' },
  });
  if (!result.token) throw new ApiError(0, 'server_outdated', 'Server too old for the mobile app');
  return { session: { server, token: result.token }, user: result.user };
}

// ── Médias ──────────────────────────────────────────────────────────────────

/** Pochettes affichées dans l'app : l'en-tête garde une adresse stable, donc un cache utile. */
export function imageSource(url: string | null | undefined) {
  if (!url || !session) return null;
  return {
    uri: `${session.server}${url}`,
    headers: { Authorization: `Bearer ${session.token}` },
  };
}

let ticket: { value: string; expires_at: number } | null = null;

/**
 * Le lecteur Android et la notification n'envoient pas d'en-tête : ils utilisent un ticket
 * placé dans l'adresse, limité à l'audio et aux pochettes.
 */
export async function mediaTicket(fresh = false): Promise<string> {
  const remaining = ticket ? ticket.expires_at - Date.now() / 1000 : 0;
  if (fresh || !ticket || remaining < 12 * 3600) {
    const result = await request<{ ticket: string; expires_at: number }>(
      '/api/auth/media-ticket',
      'POST',
    );
    ticket = { value: result.ticket, expires_at: result.expires_at };
  }
  return ticket.value;
}

export type Quality = 'original' | '320' | '192' | '128';

export function streamUrl(track: Track, quality: Quality, mediaTicketValue: string): string {
  const rate = quality === 'original' ? '' : `&maxBitRate=${quality}`;
  return `${session?.server}/api/stream/${encodeURIComponent(track.id)}?ticket=${mediaTicketValue}${rate}`;
}

export function artworkUrl(track: Track, mediaTicketValue: string): string | undefined {
  if (!track.artwork_url || !session) return undefined;
  const joiner = track.artwork_url.includes('?') ? '&' : '?';
  return `${session.server}${track.artwork_url}${joiner}ticket=${mediaTicketValue}`;
}

// ── Routes ──────────────────────────────────────────────────────────────────

const id = encodeURIComponent;

export const api = {
  me: () => request<User>('/api/auth/me'),
  logout: () => request('/api/auth/logout', 'POST'),
  changePassword: (current_password: string, new_password: string) =>
    request('/api/auth/password', 'POST', { current_password, new_password }),

  home: () => request<Home>('/api/home'),
  mixes: () => request<{ mixes: Mix[] }>('/api/mixes'),
  albums: (type: string, size: number, offset: number) =>
    request<{ albums: Album[] }>(`/api/albums?type=${type}&size=${size}&offset=${offset}`),
  album: (key: string) => request<{ album: Album; tracks: Track[] }>(`/api/albums/${id(key)}`),
  artists: () => request<{ artists: Artist[] }>('/api/artists'),
  artist: (key: string) => request<{ artist: Artist; albums: Album[] }>(`/api/artists/${id(key)}`),
  playlists: () => request<{ playlists: Playlist[] }>('/api/playlists'),
  playlist: (key: string) =>
    request<{ playlist: Playlist; tracks: Track[] }>(`/api/playlists/${id(key)}`),
  lyrics: (key: string) => request<{ lyrics: Lyrics }>(`/api/lyrics/${id(key)}`),

  favorites: () => request<Favorites>('/api/favorites'),
  setFavorite: (kind: string, key: string, favorite: boolean) =>
    request('/api/favorites', 'POST', { kind, id: key, favorite }),
  scrobble: (track: Track, submission: boolean, position = 0) =>
    request('/api/scrobble', 'POST', {
      track_id: track.id,
      album_id: track.album_id ?? undefined,
      artist_id: track.artist_id ?? undefined,
      position_seconds: Math.floor(position),
      submission,
    }),

  search: (q: string) => request<{ local: SearchItem[] }>(`/api/search?q=${id(q)}`),
  searchRemote: (q: string) =>
    request<{ albums: RemoteAlbum[]; access: RequestAccess }>(`/api/requests/search?q=${id(q)}`),
  requests: () => request<{ requests: MusicRequest[]; access: RequestAccess }>('/api/requests'),
  createRequest: (mbid: string) =>
    request<{ request: MusicRequest }>('/api/requests', 'POST', { mbid }),
  cancelRequest: (key: string) => request(`/api/requests/${id(key)}`, 'DELETE'),
  retryRequest: (key: string) => request(`/api/requests/${id(key)}/retry`, 'POST'),

  preferences: () => request<{ preferences: Record<string, unknown> }>('/api/preferences'),
  putPreference: (key: string, value: unknown) =>
    request('/api/preferences', 'PUT', { key, value }),
};
