import {
  clearSessionToken,
  loadSessionToken,
  saveSessionToken,
} from './native';
import {
  cacheGet,
  cacheSet,
  clearCachedSession,
  deleteOfflineMutation,
  enqueueOfflineMutation,
  listOfflineMutations,
  loadCachedConfig,
  loadCachedUser,
  reportConnectivity,
  saveCachedConfig,
  saveCachedUser,
} from './offline';

export interface HealthChecks {
  database: string;
  navidrome: string;
  lidarr: string;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  uptime_seconds: number;
  timestamp: number;
  checks: HealthChecks;
}

export interface PublicConfig {
  name: string;
  version: string;
  api_version: string;
  environment: string;
  phase: number;
  setup_required: boolean;
  registration_enabled: boolean;
  features: {
    auth: string;
    multi_user: boolean;
    pwa: boolean;
    tauri: boolean;
    library_backend: string;
    lyrics?: boolean;
    gapless?: boolean;
    equalizer?: boolean;
    media_session?: boolean;
    offline_cache?: boolean;
    tauri_embedded_spa?: boolean;
    mixes?: boolean;
    fts_search?: boolean;
    followed_artists?: boolean;
    pioneer_theme?: boolean;
    music_requests?: boolean;
    notifications?: boolean;
    offline_downloads?: boolean;
    staging_import?: boolean;
    navidrome_link?: boolean;
  };
}

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  data: unknown;
  read_at: number | null;
  created_at: number;
}

export interface NotificationsResponse {
  notifications: NotificationItem[];
  unread_count: number;
  total: number;
  limit: number;
  offset: number;
}

export interface ImportJob {
  id: string;
  user_id: string | null;
  filename: string;
  source_path: string;
  kind: string;
  size_bytes: number;
  state: 'queued' | 'processing' | 'completed' | 'failed' | string;
  error: string | null;
  dest_path: string | null;
  beets: boolean;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  updated_at: number;
}

export interface ImportConfigInfo {
  staging_dir: string;
  inbox_dir: string;
  music_dir: string | null;
  beets_configured: boolean;
  beets_config_configured: boolean;
  import_max_file_mb: number;
}

export interface ImportsResponse {
  jobs: ImportJob[];
  summary: Record<string, number>;
  config: ImportConfigInfo;
}

export interface User {
  id: string;
  username: string;
  display_name: string | null;
  role: 'admin' | 'member' | string;
  is_active: boolean;
  must_change_password: boolean;
  request_quota: number | null;
  created_at: number;
  updated_at: number;
  last_login_at: number | null;
}

export interface ReplayGain {
  track_gain: number | null;
  album_gain: number | null;
  track_peak: number | null;
  album_peak: number | null;
}

export interface Track {
  id: string;
  title: string;
  artist: string | null;
  artist_id: string | null;
  album: string | null;
  album_id: string | null;
  album_artist: string | null;
  track_number: number | null;
  disc_number: number | null;
  year: number | null;
  genre: string | null;
  duration: number | null;
  bit_rate: number | null;
  size: number | null;
  content_type: string | null;
  suffix: string | null;
  cover_art: string | null;
  artwork_url: string | null;
  play_count: number | null;
  replay_gain?: ReplayGain | null;
  music_brainz_id?: string | null;
}

export interface LyricWord {
  start: number;
  end: number;
  text: string;
}

export interface LyricLine {
  start: number | null;
  end: number | null;
  text: string;
  words?: LyricWord[] | null;
}

export interface LyricsPayload {
  source: 'navidrome' | 'lrclib' | 'none' | string;
  synced: boolean;
  lines: LyricLine[];
  plain: string | null;
}

export interface Album {
  id: string;
  name: string;
  artist: string | null;
  artist_id: string | null;
  cover_art: string | null;
  artwork_url: string | null;
  song_count: number | null;
  duration: number | null;
  year: number | null;
  genre: string | null;
  play_count: number | null;
  created: string | null;
  music_brainz_id?: string | null;
}

export interface Artist {
  id: string;
  name: string;
  cover_art: string | null;
  artwork_url: string | null;
  image_url: string | null;
  album_count: number | null;
  music_brainz_id?: string | null;
}

export interface Genre {
  value: string;
  song_count: number | null;
  album_count: number | null;
}

export interface HomeResponse {
  recently_played: Track[];
  recently_added: Album[];
  frequent: Album[];
}

export type { DownloadedTrack } from './offline';

export interface SearchItem {
  id: string;
  kind: 'artist' | 'album' | 'track';
  title: string;
  artist: string | null;
  year: number | null;
  artwork_url: string | null;
  available: boolean;
  request_state: unknown;
  action: string;
  album?: string | null;
  genre?: string | null;
  format?: string | null;
  duration?: number | null;
}

export interface SearchResponse {
  query: string;
  source?: 'fts5' | 'search3' | string;
  local: SearchItem[];
  remote: SearchItem[];
}

export interface Mix {
  id: string;
  kind: 'daily' | 'discover' | 'daylist' | 'radio' | string;
  title: string;
  description: string;
  for_date: string;
  track_ids: string[];
  tracks: Track[];
  created_at: number;
  meta: Record<string, unknown> | null;
}

export interface MixesResponse {
  date: string;
  mixes: Mix[];
}

export interface FollowedArtist {
  artist_id: string;
  artist_name: string;
  mbid: string | null;
  cover_art: string | null;
  followed_at: number;
}

export interface FollowedRelease {
  id: string;
  artist_id: string;
  artist_name: string;
  title: string;
  year: number | null;
  release_date: string | null;
  cover_art: string | null;
  artwork_url: string | null;
  album_id: string | null;
  mbid: string | null;
  source: 'library' | 'musicbrainz' | string;
  available: boolean;
  release_type: string | null;
  request_state?: RequestState | null;
}

export interface FollowReleasesResponse {
  followed_count: number;
  releases: FollowedRelease[];
  warnings?: string[];
}

export interface SearchIndexStatus {
  items: number;
  artists: number;
  albums: number;
  tracks: number;
  indexed: boolean;
  updated_at: number | null;
}

export interface FavoriteEntry {
  kind: 'track' | 'album' | 'artist' | string;
  id: string;
  created_at: number;
}

export interface FavoritesResponse {
  favorites: FavoriteEntry[];
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
}

export interface RatingEntry {
  kind: 'track' | 'album' | 'artist' | string;
  id: string;
  rating: number;
  updated_at: number;
}

export interface Playlist {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  created_at: number;
  updated_at: number;
  track_count: number;
}

export interface PlaylistDetail {
  playlist: Playlist;
  track_ids: string[];
  tracks: Track[];
  tracks_unavailable: boolean;
}

export interface HistoryEntry {
  id: number;
  track_id: string;
  album_id: string | null;
  artist_id: string | null;
  played_at: number;
  position_seconds: number | null;
  completed: boolean;
}

export interface AdminUser extends User {
  session_count: number;
}

export interface AdminSession {
  id: string;
  user_id: string;
  username: string;
  created_at: number;
  expires_at: number;
  last_seen_at: number;
  user_agent: string | null;
  ip: string | null;
}

export interface AuditEntry {
  id: number;
  actor_user_id: string | null;
  actor_username: string | null;
  action: string;
  target: string | null;
  details: unknown;
  ip: string | null;
  created_at: number;
}

export type RequestState =
  | 'pending_approval'
  | 'requested'
  | 'processing'
  | 'available'
  | 'failed'
  | 'rejected'
  | 'cancelled';

export type QuotaPeriod = 'active' | 'day' | 'week';

export interface RequestAccess {
  lidarr_configured: boolean;
  can_request: boolean;
  requires_approval: boolean;
  quota: { limit: number | null; used: number; period: QuotaPeriod };
  pending_approvals?: number;
}

export interface RemoteAlbum {
  mbid: string;
  title: string;
  artist: string;
  year: number | null;
  release_type: string | null;
  secondary_types: string[];
  artwork_url: string;
  available: boolean;
  album_id: string | null;
  request_state: RequestState | null;
}

export interface MusicRequest {
  id: string;
  mbid: string;
  title: string;
  artist: string | null;
  year: number | null;
  release_type: string | null;
  artwork_url: string;
  state: RequestState;
  progress: number | null;
  error_code: string | null;
  album_id: string | null;
  created_at: number;
  updated_at: number;
  error_detail?: string;
  requested_by?: string[];
}

export interface RequestSettings {
  admin_only: boolean;
  require_approval: boolean;
  quota_period: QuotaPeriod;
  quality_profile_id: number | null;
  metadata_profile_id: number | null;
  root_folder: string | null;
}

export interface RequestSettingsResponse {
  settings: RequestSettings;
  admin_only_forced: boolean;
}

export interface LidarrStatus {
  configured: boolean;
  ok: boolean;
  error?: string;
  version?: string;
  queue_count?: number;
  quality_profiles?: Array<{ id: number; name: string }>;
  metadata_profiles?: Array<{ id: number; name: string }>;
  root_folders?: Array<{ path: string; accessible: boolean; free_space: number | null }>;
}

export type AdminRequestAction = 'approve' | 'reject' | 'retry' | 'cancel';

export interface SystemInfo {
  status: string;
  version: string;
  uptime_seconds: number;
  timestamp: number;
  phase: number;
  checks: {
    database: string;
    navidrome: { status: string; configured: boolean; detail: string | null };
    lidarr: { status: string; configured: boolean; detail: string | null };
  };
  auth: {
    setup_required: boolean;
    registration_enabled: boolean;
    users_count: number;
    active_admins: number;
    active_sessions: number;
  };
  cache: { files: number; size_bytes: number };
  search?: SearchIndexStatus;
  config: Record<string, unknown>;
}

export interface CreateUserResponse {
  user: User;
  temporary_password?: string;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
  };
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

// For Tauri (Phase 2): the Bearer token is kept in memory and sent in the
// Authorization header. In the PWA, authentication uses the httpOnly cookie.
let bearerToken: string | null = null;

export function setBearerToken(token: string | null) {
  bearerToken = token;
}

/** Recharge le jeton Bearer depuis le trousseau OS (Tauri) au démarrage. */
export async function restoreBearerToken(): Promise<string | null> {
  if (!bearerToken) {
    const stored = await loadSessionToken();
    if (stored) bearerToken = stored;
  }
  return bearerToken;
}

let activeUserKey: string | null = null;

export function setActiveApiUser(userId: string | null): void {
  activeUserKey = userId;
}

export async function clearStoredSession(): Promise<void> {
  bearerToken = null;
  activeUserKey = null;
  await clearSessionToken();
  clearCachedSession();
}

/**
 * Précharge un flux audio dans le Cache Storage du service worker (PWA).
 * Sans effet en Tauri (pas de service worker) ni si la mise en cache échoue.
 */
export function prefetchMedia(path: string): void {
  const headers: Record<string, string> = {};
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
  void fetch(`${API_BASE}${path}`, { credentials: 'include', headers }).catch(() => {
    // Préchargement best-effort.
  });
}

export function mediaUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url)) return url;
  return `${API_BASE}${url}`;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
  return headers;
}

function isOfflineError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 0 || (error.status >= 500 && error.code === 'http_error'))
  );
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  queueable?: boolean;
  queuedResponse?: unknown;
  skipCache?: boolean;
}

/**
 * Requête JSON avec mode hors ligne :
 * - GET : met en cache par utilisateur et se rabat sur le cache si le Core est injoignable ;
 * - mutations `queueable` : mises en file dans IndexedDB puis rejouées au retour du réseau.
 */
async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const isGet = method === 'GET';
  const hasBody = options.body !== undefined;
  const canCache =
    isGet &&
    !options.skipCache &&
    activeUserKey !== null &&
    !path.startsWith('/api/auth') &&
    !path.startsWith('/api/health') &&
    !path.startsWith('/api/config');
  const shouldQueue = Boolean(options.queueable) && !isGet && activeUserKey !== null;

  const headers = authHeaders(
    hasBody ? { Accept: 'application/json', 'Content-Type': 'application/json' } : { Accept: 'application/json' },
  );
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers,
      body: hasBody ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    reportConnectivity(true);
    if (canCache) {
      const cached = await cacheGet(activeUserKey!, path);
      if (cached !== null) return cached as T;
    }
    if (shouldQueue) {
      await enqueueOfflineMutation(activeUserKey!, path, method, options.body);
      return (options.queuedResponse ?? { ok: true }) as T;
    }
    throw new ApiError(0, 'network_error', 'The server is unreachable');
  }

  if (response.status === 204) {
    reportConnectivity(false);
    return undefined as T;
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const envelope = payload as ApiErrorEnvelope | null;
  const hasEnvelope = Boolean(envelope?.error?.code);
  const unreachable = response.status >= 500 && !hasEnvelope;

  if (!response.ok) {
    if (response.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/me') {
      window.dispatchEvent(new CustomEvent('7mi:unauthorized'));
    }
    if (unreachable) {
      reportConnectivity(true);
      if (canCache) {
        const cached = await cacheGet(activeUserKey!, path);
        if (cached !== null) return cached as T;
      }
      if (shouldQueue) {
        await enqueueOfflineMutation(activeUserKey!, path, method, options.body);
        return (options.queuedResponse ?? { ok: true }) as T;
      }
    } else {
      reportConnectivity(false);
    }
    throw new ApiError(
      response.status,
      envelope?.error?.code ?? 'http_error',
      envelope?.error?.message ?? `HTTP error ${response.status}`,
    );
  }

  reportConnectivity(false);
  if (canCache) {
    void cacheSet(activeUserKey!, path, payload);
  }
  return payload as T;
}

/** Rejoue les mutations favorites / notes / scrobbles mises en file hors ligne. */
export async function flushQueuedMutations(): Promise<number> {
  const userId = activeUserKey;
  if (!userId || (typeof navigator !== 'undefined' && !navigator.onLine)) return 0;
  const mutations = await listOfflineMutations(userId);
  let flushed = 0;
  for (const mutation of mutations) {
    if (mutation.id === undefined) continue;
    const hasBody = mutation.body !== undefined && mutation.body !== null;
    let response: Response;
    try {
      response = await fetch(`${API_BASE}${mutation.path}`, {
        method: mutation.method,
        credentials: 'include',
        headers: authHeaders(
          hasBody
            ? { Accept: 'application/json', 'Content-Type': 'application/json' }
            : { Accept: 'application/json' },
        ),
        body: hasBody ? JSON.stringify(mutation.body) : undefined,
      });
    } catch {
      reportConnectivity(true);
      break;
    }
    if (response.status === 401) {
      window.dispatchEvent(new CustomEvent('7mi:unauthorized'));
      break;
    }
    if (response.ok || response.status === 204) {
      await deleteOfflineMutation(mutation.id);
      flushed += 1;
      reportConnectivity(false);
      continue;
    }
    if (
      response.status >= 400 &&
      response.status < 500 &&
      response.status !== 408 &&
      response.status !== 429
    ) {
      // Requête devenue invalide (session changée, ressource supprimée) : abandonnée.
      await deleteOfflineMutation(mutation.id);
      continue;
    }
    break;
  }
  if (flushed > 0) {
    window.dispatchEvent(new CustomEvent('7mi:mutations-flushed', { detail: { count: flushed } }));
  }
  return flushed;
}

/** Télécharge le flux original d'une piste (utilisé pour le cache hors ligne). */
export async function fetchTrackBlob(trackId: string): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api/stream/${encodeURIComponent(trackId)}`, {
      credentials: 'include',
      headers: authHeaders(),
    });
  } catch {
    reportConnectivity(true);
    throw new ApiError(0, 'network_error', 'The server is unreachable');
  }
  if (!response.ok) {
    let envelope: ApiErrorEnvelope | null = null;
    try {
      envelope = (await response.json()) as ApiErrorEnvelope;
    } catch {
      envelope = null;
    }
    throw new ApiError(
      response.status,
      envelope?.error?.code ?? 'http_error',
      envelope?.error?.message ?? `HTTP error ${response.status}`,
    );
  }
  reportConnectivity(false);
  return response.blob();
}

async function uploadFile<T>(path: string, file: File): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders({
        Accept: 'application/json',
        'Content-Type': file.type || 'application/octet-stream',
      }),
      body: file,
    });
  } catch {
    reportConnectivity(true);
    throw new ApiError(0, 'network_error', 'The server is unreachable');
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const envelope = payload as ApiErrorEnvelope | null;
    throw new ApiError(
      response.status,
      envelope?.error?.code ?? 'http_error',
      envelope?.error?.message ?? `HTTP error ${response.status}`,
    );
  }
  reportConnectivity(false);
  return payload as T;
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export interface LoginResponse {
  user: User;
  expires_at: number;
  token?: string;
}

export interface SetupPayload {
  setup_token: string;
  username: string;
  display_name?: string;
  password: string;
}

export interface PlaylistPatch {
  name?: string;
  description?: string | null;
  add_track_ids?: string[];
  remove_track_ids?: string[];
  track_ids?: string[];
  move?: { from: number; to: number };
}

export interface CreateUserPayload {
  username: string;
  display_name?: string;
  password?: string;
  role?: string;
  request_quota?: number | null;
  is_active?: boolean;
}

export interface UpdateUserPayload {
  display_name?: string;
  role?: string;
  is_active?: boolean;
  request_quota?: number | null;
}

export const api = {
  health: () => request<HealthResponse>('/api/health', { skipCache: true }),

  async config(): Promise<PublicConfig> {
    try {
      const config = await request<PublicConfig>('/api/config', { skipCache: true });
      saveCachedConfig(config);
      return config;
    } catch (error) {
      if (isOfflineError(error)) {
        const cached = loadCachedConfig();
        if (cached) {
          reportConnectivity(true);
          return cached;
        }
      }
      throw error;
    }
  },

  async setup(payload: SetupPayload): Promise<User> {
    return request<User>('/api/setup', { method: 'POST', body: payload });
  },

  async login(username: string, password: string): Promise<LoginResponse> {
    const response = await request<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: { username, password },
    });
    if (response.token) {
      setBearerToken(response.token);
      await saveSessionToken(response.token);
    }
    setActiveApiUser(response.user.id);
    saveCachedUser(response.user);
    return response;
  },

  async logout(): Promise<void> {
    try {
      await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } finally {
      await clearStoredSession();
    }
  },

  async me(): Promise<User> {
    try {
      const user = await request<User>('/api/auth/me', { skipCache: true });
      setActiveApiUser(user.id);
      saveCachedUser(user);
      return user;
    } catch (error) {
      if (isOfflineError(error)) {
        const cached = loadCachedUser();
        if (cached) {
          setActiveApiUser(cached.id);
          reportConnectivity(true);
          return cached;
        }
      }
      throw error;
    }
  },
  changePassword: (current_password: string, new_password: string) =>
    request<{ ok: boolean }>('/api/auth/password', {
      method: 'POST',
      body: { current_password, new_password },
    }),

  home: () => request<HomeResponse>('/api/home'),
  albums: (type = 'newest', size = 24, offset = 0) =>
    request<{ type: string; size: number; offset: number; albums: Album[] }>(
      `/api/albums${qs({ type, size, offset })}`,
    ),
  album: (id: string) =>
    request<{ album: Album; tracks: Track[] }>(`/api/albums/${encodeURIComponent(id)}`),
  artists: () => request<{ artists: Artist[] }>('/api/artists'),
  artist: (id: string) =>
    request<{ artist: Artist; albums: Album[] }>(`/api/artists/${encodeURIComponent(id)}`),
  song: (id: string) =>
    request<{ song: Track }>(`/api/songs/${encodeURIComponent(id)}`),
  search: (q: string) => request<SearchResponse>(`/api/search${qs({ q })}`),
  searchRemote: (q: string) =>
    request<{ query: string; albums: RemoteAlbum[]; access: RequestAccess }>(
      `/api/requests/search${qs({ q })}`,
    ),
  requests: () => request<{ requests: MusicRequest[]; access: RequestAccess }>('/api/requests'),
  createRequest: (mbid: string) =>
    request<{ request: MusicRequest; access: RequestAccess }>('/api/requests', {
      method: 'POST',
      body: { mbid },
    }),
  cancelRequest: (id: string) =>
    request<{ ok: boolean }>(`/api/requests/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  retryRequest: (id: string) =>
    request<{ ok: boolean }>(`/api/requests/${encodeURIComponent(id)}/retry`, { method: 'POST' }),
  adminRequests: (state = '') =>
    request<{ requests: MusicRequest[]; counts: Partial<Record<RequestState, number>> }>(
      `/api/admin/requests${qs({ state })}`,
    ),
  adminRequestAction: (id: string, action: AdminRequestAction) =>
    request<{ ok: boolean }>(`/api/admin/requests/${encodeURIComponent(id)}/${action}`, {
      method: 'POST',
    }),
  requestSettings: () => request<RequestSettingsResponse>('/api/admin/requests/settings'),
  putRequestSettings: (settings: RequestSettings) =>
    request<RequestSettingsResponse>('/api/admin/requests/settings', {
      method: 'PUT',
      body: settings,
    }),
  lidarrStatus: () => request<LidarrStatus>('/api/admin/requests/lidarr'),
  genres: () => request<{ genres: Genre[] }>('/api/genres'),
  scrobble: (payload: {
    track_id: string;
    album_id?: string;
    artist_id?: string;
    position_seconds?: number;
    submission?: boolean;
    completed?: boolean;
  }) =>
    request<{ ok: boolean; play_id: number | null }>('/api/scrobble', {
      method: 'POST',
      body: payload,
      queueable: payload.submission !== false,
      queuedResponse: { ok: true, play_id: null },
    }),
  history: (limit = 30, offset = 0) =>
    request<{ history: HistoryEntry[]; limit: number; offset: number; total: number }>(
      `/api/history${qs({ limit, offset })}`,
    ),
  mixes: () => request<MixesResponse>('/api/mixes'),
  refreshMixes: () => request<MixesResponse>('/api/mixes/refresh', { method: 'POST' }),
  mix: (id: string) => request<Mix>(`/api/mixes/${encodeURIComponent(id)}`),
  follows: () => request<{ followed: FollowedArtist[] }>('/api/follows'),
  toggleFollow: (payload: {
    artist_id: string;
    artist_name?: string;
    mbid?: string | null;
    following?: boolean;
  }) =>
    request<{ following: boolean; follow: FollowedArtist | null }>('/api/follows', {
      method: 'POST',
      body: payload,
    }),
  unfollow: (artistId: string) =>
    request<{ ok: boolean; following: boolean }>(
      `/api/follows/${encodeURIComponent(artistId)}`,
      { method: 'DELETE' },
    ),
  followReleases: (refresh = false) =>
    request<FollowReleasesResponse>(
      `/api/follows/releases${qs({ refresh: refresh ? 'true' : undefined })}`,
    ),
  lyrics: (id: string) =>
    request<{ lyrics: LyricsPayload }>(`/api/lyrics/${encodeURIComponent(id)}`),

  favorites: () => request<FavoritesResponse>('/api/favorites'),
  toggleFavorite: (kind: string, id: string, favorite?: boolean) =>
    request<{ favorited: boolean; kind: string; id: string }>('/api/favorites', {
      method: 'POST',
      body: { kind, id, favorite },
      queueable: favorite !== undefined,
      queuedResponse: { favorited: favorite ?? false, kind, id },
    }),

  ratings: () => request<{ ratings: RatingEntry[] }>('/api/ratings'),
  setRating: (kind: string, id: string, rating: number) =>
    request<{ kind: string; id: string; rating: number }>('/api/rating', {
      method: 'POST',
      body: { kind, id, rating },
      queueable: true,
      queuedResponse: { kind, id, rating },
    }),

  notifications: (params: { limit?: number; offset?: number; unread?: boolean } = {}) =>
    request<NotificationsResponse>(
      `/api/notifications${qs({
        limit: params.limit,
        offset: params.offset,
        unread: params.unread ? 'true' : undefined,
      })}`,
    ),
  markNotificationRead: (id: string) =>
    request<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    }),
  markAllNotificationsRead: () =>
    request<{ ok: boolean; updated: number }>('/api/notifications/read-all', {
      method: 'POST',
    }),
  deleteNotification: (id: string) =>
    request<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  clearNotifications: () =>
    request<{ ok: boolean; deleted: number }>('/api/notifications', { method: 'DELETE' }),

  playlists: () => request<{ playlists: Playlist[] }>('/api/playlists'),
  playlist: (id: string) =>
    request<PlaylistDetail>(`/api/playlists/${encodeURIComponent(id)}`),
  createPlaylist: (payload: { name: string; description?: string; track_ids?: string[] }) =>
    request<Playlist>('/api/playlists', { method: 'POST', body: payload }),
  updatePlaylist: (id: string, payload: PlaylistPatch) =>
    request<Playlist>(`/api/playlists/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    }),
  deletePlaylist: (id: string) =>
    request<{ ok: boolean }>(`/api/playlists/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  preferences: () => request<{ preferences: Record<string, unknown> }>('/api/preferences'),
  putPreference: (key: string, value: unknown) =>
    request<{ ok: boolean; key: string }>('/api/preferences', {
      method: 'PUT',
      body: { key, value },
    }),

  admin: {
    users: (params: { search?: string; role?: string; status?: string } = {}) =>
      request<{ users: AdminUser[] }>(`/api/admin/users${qs(params)}`),
    createUser: (payload: CreateUserPayload) =>
      request<CreateUserResponse>('/api/admin/users', { method: 'POST', body: payload }),
    updateUser: (id: string, payload: UpdateUserPayload) =>
      request<User>(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: payload,
      }),
    deleteUser: (id: string) =>
      request<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    resetPassword: (id: string, password?: string) =>
      request<{ temporary_password?: string }>(
        `/api/admin/users/${encodeURIComponent(id)}/reset-password`,
        { method: 'POST', body: password ? { password } : {} },
      ),
    revokeUserSessions: (id: string) =>
      request<{ revoked: number }>(
        `/api/admin/users/${encodeURIComponent(id)}/revoke-sessions`,
        { method: 'POST' },
      ),
    sessions: (userId?: string) =>
      request<{ sessions: AdminSession[] }>(`/api/admin/sessions${qs({ user_id: userId })}`),
    revokeSession: (id: string) =>
      request<{ ok: boolean }>(`/api/admin/sessions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    system: () => request<SystemInfo>('/api/admin/system'),
    clearCache: () =>
      request<{ removed_files: number; freed_bytes: number }>('/api/admin/cache/clear', {
        method: 'POST',
      }),
    scan: () =>
      request<{ ok: boolean; scan_status: { scanning: boolean; count: number | null } | null }>(
        '/api/admin/scan',
        { method: 'POST' },
      ),
    reindexSearch: () =>
      request<{ ok: boolean; stats: SearchIndexStatus }>('/api/admin/search/reindex', {
        method: 'POST',
      }),
    searchStatus: () => request<SearchIndexStatus>('/api/admin/search/status'),
    audit: (limit = 50, offset = 0) =>
      request<{ entries: AuditEntry[]; limit: number; offset: number }>(
        `/api/admin/audit${qs({ limit, offset })}`,
      ),
    imports: () => request<ImportsResponse>('/api/admin/imports'),
    uploadImport: (file: File) =>
      uploadFile<{ job: ImportJob }>(
        `/api/admin/imports/upload?filename=${encodeURIComponent(file.name)}`,
        file,
      ),
    scanImports: () =>
      request<{ ok: boolean; queued: number }>('/api/admin/imports/scan', { method: 'POST' }),
    retryImport: (id: string) =>
      request<{ ok: boolean; job: ImportJob }>(
        `/api/admin/imports/${encodeURIComponent(id)}/retry`,
        { method: 'POST' },
      ),
    deleteImport: (id: string) =>
      request<{ ok: boolean }>(`/api/admin/imports/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
  },
};
