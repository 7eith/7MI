/** Réponses de l'API 7MI Core utilisées par l'app (voir apps/web/src/lib/api.ts). */

export interface User {
  id: string;
  username: string;
  display_name: string | null;
  role: string;
  must_change_password: boolean;
}

export interface Track {
  id: string;
  title: string;
  artist: string | null;
  artist_id: string | null;
  album: string | null;
  album_id: string | null;
  duration: number | null;
  bit_rate: number | null;
  suffix: string | null;
  artwork_url: string | null;
}

export interface Album {
  id: string;
  name: string;
  artist: string | null;
  artist_id: string | null;
  artwork_url: string | null;
  song_count: number | null;
  duration: number | null;
  year: number | null;
}

export interface Artist {
  id: string;
  name: string;
  artwork_url: string | null;
  album_count: number | null;
}

export interface Home {
  recently_played: Track[];
  recently_added: Album[];
  frequent: Album[];
}

export interface Mix {
  id: string;
  title: string;
  tracks: Track[];
}

export interface Playlist {
  id: string;
  name: string;
  track_count: number;
}

export interface Favorites {
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
}

export interface SearchItem {
  id: string;
  kind: 'artist' | 'album' | 'track';
  title: string;
  artist: string | null;
  year: number | null;
  artwork_url: string | null;
  album?: string | null;
  format?: string | null;
  duration?: number | null;
}

export type RequestState =
  | 'pending_approval'
  | 'requested'
  | 'processing'
  | 'available'
  | 'failed'
  | 'rejected'
  | 'cancelled';

export interface RequestAccess {
  lidarr_configured: boolean;
  can_request: boolean;
  requires_approval: boolean;
  quota: { limit: number | null; used: number };
}

export interface RemoteAlbum {
  mbid: string;
  title: string;
  artist: string;
  year: number | null;
  release_type: string | null;
  artwork_url: string;
  available: boolean;
  request_state: RequestState | null;
}

export interface MusicRequest {
  id: string;
  mbid: string;
  title: string;
  artist: string | null;
  year: number | null;
  artwork_url: string;
  state: RequestState;
  progress: number | null;
  error_code: string | null;
  album_id: string | null;
}

export interface LyricLine {
  start: number | null;
  text: string;
}

export interface Lyrics {
  synced: boolean;
  lines: LyricLine[];
  plain: string | null;
}
