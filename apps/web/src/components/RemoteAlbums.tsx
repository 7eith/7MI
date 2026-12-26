import { useQuery } from '@tanstack/react-query';
import { Loader2, RefreshCw } from 'lucide-react';

import { api } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { useRequestErrorText } from '../lib/requests';
import { Notice, ghostButtonClass } from './Form';
import { RequestControl } from './RequestControl';
import { RequestRow } from './RequestRow';

export function RemoteAlbums({ query }: { query: string }) {
  const { t } = useI18n();
  const user = useAuthUser();
  const errorText = useRequestErrorText();
  const remote = useQuery({
    queryKey: ['remoteSearch', user.id, query],
    queryFn: () => api.searchRemote(query),
    staleTime: 60_000,
    retry: false,
  });
  // Les albums présents sont déjà listés plus haut, avec la bibliothèque.
  const albums = remote.data?.albums.filter((album) => !album.available) ?? [];
  const access = remote.data?.access;

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold tracking-tight">{t('search.remoteTitle')}</h2>
      <p className="mt-0.5 mb-3 text-xs text-muted">
        {t('search.remoteSubtitle')}
        {access?.can_request && access.requires_approval ? ` ${t('requests.needsApproval')}` : ''}
      </p>

      {access && !access.can_request ? (
        <Notice className="mb-3">
          {access.lidarr_configured
            ? t('requests.adminOnly')
            : t(user.role === 'admin' ? 'requests.notConfiguredAdmin' : 'requests.notConfigured')}
        </Notice>
      ) : null}

      {remote.isLoading ? (
        <p role="status" className="flex items-center gap-2 py-4 text-sm text-muted">
          <Loader2 className="size-4 animate-spin text-accent" />
          {t('search.remoteLoading')}
        </p>
      ) : remote.isError ? (
        <Notice variant="error">
          <span className="flex flex-wrap items-center justify-between gap-2">
            {errorText(remote.error)}
            <button type="button" className={ghostButtonClass} onClick={() => void remote.refetch()}>
              <RefreshCw className="size-3.5" />
              {t('common.retry')}
            </button>
          </span>
        </Notice>
      ) : albums.length === 0 ? (
        <p className="py-4 text-sm text-muted">{t('search.remoteEmpty')}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 xl:grid-cols-2">
          {albums.map((album) => (
            <RequestRow
              key={album.mbid}
              title={album.title}
              details={[
                album.artist,
                album.year,
                [album.release_type, ...album.secondary_types].filter(Boolean).join(' + '),
              ]}
              artworkUrl={album.artwork_url}
            >
              <RequestControl
                mbid={album.mbid}
                title={album.title}
                albumId={album.album_id}
                state={album.request_state}
              />
            </RequestRow>
          ))}
        </ul>
      )}
    </section>
  );
}
