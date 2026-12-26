import { Loader2, RefreshCw, WifiOff } from 'lucide-react';

import { cn } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useOffline } from '../lib/offline-context';

export function OfflineBanner() {
  const { t } = useI18n();
  const { online, pendingMutations, syncing, syncNow } = useOffline();

  if (online && pendingMutations === 0 && !syncing) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-cyan/20 bg-cyan/10 px-3 py-2 text-xs text-cyan md:px-8"
    >
      {online ? (
        <Loader2 className={cn('size-3.5 shrink-0', syncing && 'animate-spin')} />
      ) : (
        <WifiOff className="size-3.5 shrink-0" />
      )}
      <span className="font-medium">
        {online
          ? syncing
            ? t('offline.syncing')
            : t('offline.onlinePending')
          : t('offline.offline')}
      </span>
      {pendingMutations > 0 ? (
        <span>
          {t(pendingMutations === 1 ? 'offline.pending.one' : 'offline.pending.other', {
            count: pendingMutations,
          })}
        </span>
      ) : null}
      {online && pendingMutations > 0 ? (
        <button
          type="button"
          onClick={() => void syncNow()}
          disabled={syncing}
          className="ml-auto inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-cyan/30 bg-cyan/10 px-2.5 py-1 font-medium text-cyan transition-colors hover:bg-cyan/20 disabled:opacity-50"
        >
          <RefreshCw className={cn('size-3', syncing && 'animate-spin')} />
          {t('offline.syncNow')}
        </button>
      ) : null}
    </div>
  );
}
