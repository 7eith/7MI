/**
 * Le moteur PioneerVFD raisonne en routes et en URI Spotify. Ces fonctions
 * traduisent dans les deux sens, sans que le reste de 7MI n'en sache rien.
 */
export function toSpotifyPath(pathname: string): string {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (clean === '' || clean === '/') return '/';
  if (clean === '/favorites') return '/collection/tracks';
  if (clean === '/library' || clean === '/playlists') return '/collection';
  return clean
    .replace(/^\/albums\//, '/album/')
    .replace(/^\/artists\//, '/artist/')
    .replace(/^\/playlists\//, '/playlist/');
}

export function fromSpotifyPath(path: string): string {
  if (path === '/collection/tracks') return '/favorites';
  if (path === '/collection') return '/library';
  return path
    .replace(/^\/album\//, '/albums/')
    .replace(/^\/artist\//, '/artists/')
    .replace(/^\/playlist\//, '/playlists/');
}

export type UriKind = 'track' | 'album' | 'artist' | 'playlist';

export function toUri(kind: UriKind, id: string): string {
  return `spotify:${kind}:${encodeURIComponent(id)}`;
}

export function fromUri(uri: string): { kind: string; id: string } {
  const parts = uri.split(':');
  let id = parts[parts.length - 1] ?? '';
  try {
    id = decodeURIComponent(id);
  } catch {
    // Identifiant déjà décodé.
  }
  return { kind: parts[1] ?? '', id };
}
