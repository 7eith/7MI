import { Disc3 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { mediaUrl } from '../../../../lib/api';

/** Pochette carrée, avec un disque en repli quand l'image manque. */
export function Artwork({ url, className }: { url: string | null | undefined; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const src = mediaUrl(url);
  return (
    <span className={`p7-art ${className ?? ''}`}>
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className="main-image-image"
          onError={() => setFailed(true)}
        />
      ) : (
        <Disc3 aria-hidden="true" />
      )}
    </span>
  );
}

export function LikedArtwork({ className }: { className?: string }) {
  return (
    <span className={`p7-art p7-art-liked ${className ?? ''}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
      </svg>
    </span>
  );
}

export function PlayButton({
  label,
  playing = false,
  disabled = false,
  onClick,
}: {
  label: string;
  playing?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <div className="main-playButton-PlayButton">
      <button
        type="button"
        data-encore-id="buttonPrimary"
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={(event) => {
          event.stopPropagation();
          onClick();
        }}
      >
        <span className="e-101040-button-primary__inner">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            {playing ? (
              <path d="M2.7 1a.7.7 0 0 0-.7.7v12.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V1.700a.7.7 0 0 0-.7-.7zm8 0a.7.7 0 0 0-.7.7v12.600a.7.7 0 0 0 .7.7h2.600a.7.7 0 0 0 .7-.7V1.700a.7.7 0 0 0-.7-.7z" />
            ) : (
              <path d="M3 1.713a.7.7 0 0 1 1.050-.607l10.890 6.288a.7.7 0 0 1 0 1.212L4.050 14.894A.7.7 0 0 1 3 14.288z" />
            )}
          </svg>
        </span>
      </button>
    </div>
  );
}
