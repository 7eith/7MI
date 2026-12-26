import { useMutation } from '@tanstack/react-query';
import { CloudDownload, Loader2, Play } from 'lucide-react';

import { api } from '../lib/api';
import type { RequestState } from '../lib/api';
import { cn } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { MessageKey } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import { useRequestAlbum, useRequestErrorText, useRequests } from '../lib/requests';

const STATE_TONES: Record<RequestState, string> = {
  pending_approval: 'border-accent/30 bg-accent/10 text-accent',
  requested: 'border-cyan/25 bg-cyan/8 text-cyan',
  processing: 'border-cyan/25 bg-cyan/8 text-cyan',
  available: 'border-success/30 bg-success/10 text-success',
  failed: 'border-danger/30 bg-danger/10 text-danger',
  rejected: 'border-border bg-surface-2 text-muted',
  cancelled: 'border-border bg-surface-2 text-muted',
};

export function RequestBadge({ state, progress }: { state: RequestState; progress?: number | null }) {
  const { t } = useI18n();
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium',
        STATE_TONES[state],
      )}
    >
      {t(`requests.state.${state}` as MessageKey)}
      {state === 'processing' && progress != null ? ` ${progress} %` : ''}
    </span>
  );
}

const actionClass =
  'inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border-strong bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-text transition-colors hover:border-accent/50 hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-50';

export function ListenButton({ albumId, title }: { albumId: string; title: string }) {
  const { t } = useI18n();
  const { playQueue } = usePlayer();
  const errorText = useRequestErrorText();
  const listen = useMutation({
    mutationFn: () => api.album(albumId),
    onSuccess: ({ tracks }) => playQueue(tracks, 0),
  });
  return (
    <button
      type="button"
      className={actionClass}
      disabled={listen.isPending}
      aria-label={t('requests.listenAria', { title })}
      title={listen.isError ? errorText(listen.error) : undefined}
      onClick={() => listen.mutate()}
    >
      {listen.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
      {t('requests.listen')}
    </button>
  );
}

/** Écouter, demander, ou l'état de la demande déjà faite. */
export function RequestControl({
  mbid,
  title,
  albumId,
  state,
}: {
  mbid: string;
  title: string;
  albumId: string | null;
  state: RequestState | null;
}) {
  const { t } = useI18n();
  const errorText = useRequestErrorText();
  const { data } = useRequests();
  const create = useRequestAlbum();

  const mine = data?.requests.find((request) => request.mbid === mbid);
  const listenId = albumId ?? mine?.album_id;
  if (listenId) return <ListenButton albumId={listenId} title={title} />;

  const known = mine?.state ?? create.data?.request.state ?? state;
  if (known && known !== 'rejected' && known !== 'cancelled') {
    // La demande d'un autre compte peut être rejointe : on est alors suivi aussi.
    const joinable = !mine && !create.data && known !== 'available' && data?.access.can_request;
    if (!joinable) return <RequestBadge state={known} progress={mine?.progress} />;
  }
  if (!data?.access.can_request) return null;

  return (
    <span className="inline-flex shrink-0 flex-col items-end gap-1">
      <button
        type="button"
        className={actionClass}
        disabled={create.isPending}
        aria-label={t('requests.requestAria', { title })}
        onClick={() => create.mutate(mbid)}
      >
        {create.isPending ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <CloudDownload className="size-3.5" />
        )}
        {t('requests.request')}
      </button>
      {create.isError ? (
        <span role="alert" className="max-w-48 text-right text-[11px] text-danger">
          {errorText(create.error)}
        </span>
      ) : null}
    </span>
  );
}
