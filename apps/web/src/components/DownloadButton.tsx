import { CircleCheck, Download, Loader2 } from 'lucide-react';

import type { Track } from '../lib/api';
import { cn } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useOffline } from '../lib/offline-context';

export function DownloadButton({ track, className }: { track: Track; className?: string }) {
  const { t } = useI18n();
  const { downloadIds, downloadingIds, downloadTrack, removeDownload } = useOffline();
  const downloaded = downloadIds.has(track.id);
  const downloading = downloadingIds.has(track.id);
  const label = downloading
    ? t('downloads.downloading')
    : downloaded
      ? t('downloads.downloaded')
      : t('downloads.download');

  return (
    <button
      type="button"
      disabled={downloading}
      aria-label={label}
      aria-pressed={downloaded}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        if (downloaded) {
          void removeDownload(track.id);
        } else {
          void downloadTrack(track);
        }
      }}
      className={cn(
        'grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-text disabled:opacity-50',
        downloaded && 'text-success',
        className,
      )}
    >
      {downloading ? (
        <Loader2 className="size-4 animate-spin" />
      ) : downloaded ? (
        <CircleCheck className="size-4" />
      ) : (
        <Download className="size-4" />
      )}
    </button>
  );
}
