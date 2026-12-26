import { Download, HardDrive, Loader2, Play } from 'lucide-react';

import { formatBytes } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useOffline } from '../lib/offline-context';
import { usePlayer } from '../lib/player';
import { EmptyBlock, LoadingBlock } from './Feedback';
import { Notice } from './Form';
import { TrackList } from './TrackList';

export function DownloadsTab() {
  const { t } = useI18n();
  const { playQueue } = usePlayer();
  const {
    downloads,
    downloadsLoading,
    downloadingIds,
    totalDownloadBytes,
    downloadError,
    removeDownload,
  } = useOffline();
  const tracks = downloads.map((item) => item.track);

  if (downloadsLoading) {
    return <LoadingBlock label={t('downloads.loading')} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-accent/20 bg-accent/10 text-accent">
            <HardDrive className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-text">{t('downloads.heading')}</p>
            <p className="mt-0.5 text-xs text-muted">
              {t('downloads.storage', {
                count: downloads.length,
                size: formatBytes(totalDownloadBytes),
              })}
              {downloadingIds.size > 0
                ? ` · ${t('downloads.inProgress', { count: downloadingIds.size })}`
                : ''}
            </p>
          </div>
        </div>
        {tracks.length > 0 ? (
          <button
            type="button"
            onClick={() => playQueue(tracks, 0)}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-black transition-colors hover:bg-[#d6c2ff]"
          >
            <Play className="size-4 fill-current" />
            {t('downloads.play')}
          </button>
        ) : null}
      </div>

      {downloadError ? (
        <Notice variant="error">{t('downloads.error', { message: downloadError })}</Notice>
      ) : null}

      <p className="text-xs leading-relaxed text-muted">{t('downloads.description')}</p>

      {tracks.length === 0 ? (
        <EmptyBlock
          title={t('downloads.emptyTitle')}
          description={t('downloads.emptyDescription')}
          icon={<Download className="size-5" />}
          action={
            downloadingIds.size > 0 ? (
              <span className="inline-flex items-center gap-2 text-xs text-muted">
                <Loader2 className="size-3.5 animate-spin text-accent" />
                {t('downloads.inProgress', { count: downloadingIds.size })}
              </span>
            ) : undefined
          }
        />
      ) : (
        <TrackList
          tracks={tracks}
          showAlbum
          onRemove={(track) => {
            void removeDownload(track.id);
          }}
        />
      )}
    </div>
  );
}
