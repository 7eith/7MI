import { Mic2 } from 'lucide-react';
import { useState } from 'react';

import { mediaUrl } from '../lib/api';
import type { Artist } from '../lib/api';
import { initials } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useRouter } from '../lib/router';

export function ArtistCard({ artist }: { artist: Artist }) {
  const { t } = useI18n();
  const { navigate } = useRouter();
  const [imageFailed, setImageFailed] = useState(false);
  const image = mediaUrl(artist.image_url ?? artist.artwork_url);

  return (
    <button
      type="button"
      onClick={() => navigate(`/artists/${encodeURIComponent(artist.id)}`)}
      className="group flex min-w-0 flex-col items-center rounded-2xl border border-border bg-surface p-4 text-center transition-colors hover:border-border-strong hover:bg-surface-2"
    >
      <div className="relative size-24 overflow-hidden rounded-full border border-border bg-surface-2">
        {image && !imageFailed ? (
          <img
            src={image}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImageFailed(true)}
            className="size-full object-cover"
          />
        ) : artist.name ? (
          <div className="grid size-full place-items-center bg-gradient-to-br from-surface-2 to-surface-3 font-mono text-xl font-semibold text-accent">
            {initials(artist.name)}
          </div>
        ) : (
          <div className="grid size-full place-items-center text-faint">
            <Mic2 className="size-8" />
          </div>
        )}
      </div>
      <p className="mt-3 w-full truncate text-sm font-medium text-text" title={artist.name}>
        {artist.name}
      </p>
      <p className="mt-0.5 font-mono text-[10px] text-faint">
        {t(
          (artist.album_count ?? 0) === 1 ? 'artistCard.albumCount.other' : 'artistCard.albumCount.one',
          { count: artist.album_count ?? 0 },
        )}
      </p>
    </button>
  );
}
