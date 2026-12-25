import { Disc3 } from 'lucide-react';
import { useState } from 'react';

import { mediaUrl } from '../lib/api';
import type { Album } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useRouter } from '../lib/router';

export function AlbumCard({ album }: { album: Album }) {
  const { t } = useI18n();
  const { navigate } = useRouter();
  const [imageFailed, setImageFailed] = useState(false);
  const artwork = mediaUrl(album.artwork_url);

  return (
    <button
      type="button"
      onClick={() => navigate(`/albums/${encodeURIComponent(album.id)}`)}
      className="group min-w-0 rounded-2xl border border-border bg-surface p-3 text-left transition-colors hover:border-border-strong hover:bg-surface-2"
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-border bg-surface-2">
        {artwork && !imageFailed ? (
          <img
            src={artwork}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImageFailed(true)}
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="grid size-full place-items-center bg-gradient-to-br from-surface-2 to-surface-3 text-faint">
            <Disc3 className="size-10" strokeWidth={1.4} />
          </div>
        )}
      </div>
      <p className="mt-3 truncate text-sm font-medium text-text" title={album.name}>
        {album.name}
      </p>
      <p className="mt-0.5 truncate text-xs text-muted" title={album.artist ?? undefined}>
        {album.artist ?? t('common.unknownArtist')}
      </p>
      <p className="mt-1 font-mono text-[10px] text-faint">
        {[
          album.year,
          album.song_count
            ? t(
                album.song_count === 1 ? 'albumCard.trackCount.other' : 'albumCard.trackCount.one',
                { count: album.song_count },
              )
            : null,
        ]
          .filter(Boolean)
          .join(' · ') || t('albumCard.album')}
      </p>
    </button>
  );
}

export function AlbumGrid({ albums }: { albums: Album[] }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {albums.map((album) => (
        <AlbumCard key={album.id} album={album} />
      ))}
    </div>
  );
}
