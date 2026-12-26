import { Disc3 } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { mediaUrl } from '../lib/api';

/** Ligne d'album utilisée par la recherche distante et les listes de demandes. */
export function RequestRow({
  title,
  details,
  artworkUrl,
  note,
  children,
}: {
  title: string;
  details: Array<string | number | null>;
  artworkUrl: string;
  note?: ReactNode;
  children?: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface/70 p-2.5">
      <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-surface-2 text-faint">
        {failed ? (
          <Disc3 className="size-5" />
        ) : (
          <img
            src={mediaUrl(artworkUrl)}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
            className="size-full object-cover"
          />
        )}
      </span>
      <span className="min-w-40 flex-1">
        <span className="block truncate text-sm font-medium text-text" title={title}>
          {title}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted">
          {details.filter(Boolean).join(' · ')}
        </span>
        {note ? <span className="mt-1 block text-xs text-muted">{note}</span> : null}
      </span>
      <span className="ml-auto flex flex-wrap items-center justify-end gap-2">{children}</span>
    </li>
  );
}
