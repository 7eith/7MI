import { useMutation } from '@tanstack/react-query';
import { CloudDownload, RotateCcw, Search, X } from 'lucide-react';

import { EmptyBlock, ErrorBlock, LoadingBlock, PageHeader } from '../components/Feedback';
import { Notice, ghostButtonClass, secondaryButtonClass } from '../components/Form';
import { ListenButton, RequestBadge } from '../components/RequestControl';
import { RequestRow } from '../components/RequestRow';
import { api } from '../lib/api';
import type { MusicRequest } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { formatRelative } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { MessageKey } from '../lib/i18n';
import { useRefreshRequests, useRequestErrorText, useRequests } from '../lib/requests';
import { useRouter } from '../lib/router';

export function RequestsScreen() {
  const { t } = useI18n();
  const user = useAuthUser();
  const { navigate } = useRouter();
  const errorText = useRequestErrorText();
  const refresh = useRefreshRequests();
  const query = useRequests();
  const cancel = useMutation({ mutationFn: api.cancelRequest, onSettled: refresh });
  const retry = useMutation({ mutationFn: api.retryRequest, onSettled: refresh });
  const failure = cancel.error ?? retry.error;
  const access = query.data?.access;
  const requests = query.data?.requests ?? [];
  const busy = cancel.isPending || retry.isPending;

  const confirmCancel = (request: MusicRequest) => {
    if (window.confirm(t('requests.cancelConfirm', { title: request.title }))) {
      retry.reset();
      cancel.mutate(request.id);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow={t('requests.eyebrow')}
        title={t('requests.title')}
        subtitle={t('requests.subtitle')}
        actions={
          <button type="button" className={secondaryButtonClass} onClick={() => navigate('/search')}>
            <Search className="size-4" />
            {t('requests.find')}
          </button>
        }
      />

      <div className="space-y-3">
        {access && !access.can_request ? (
          <Notice>
            {access.lidarr_configured
              ? t('requests.adminOnly')
              : t(user.role === 'admin' ? 'requests.notConfiguredAdmin' : 'requests.notConfigured')}
          </Notice>
        ) : null}
        {access && access.quota.limit !== null ? (
          <p className="text-sm text-muted">
            {t(`requests.quota.${access.quota.period}` as MessageKey, {
              used: access.quota.used,
              limit: access.quota.limit,
            })}
          </p>
        ) : null}
        {failure ? <Notice variant="error">{errorText(failure)}</Notice> : null}

        {query.isLoading ? (
          <LoadingBlock label={t('requests.loading')} />
        ) : query.isError ? (
          <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
        ) : requests.length === 0 ? (
          <EmptyBlock
            title={t('requests.emptyTitle')}
            description={t('requests.emptyDescription')}
            icon={<CloudDownload className="size-5" />}
          />
        ) : (
          <ul className="space-y-2">
            {requests.map((request) => (
              <RequestRow
                key={request.id}
                title={request.title}
                details={[
                  request.artist,
                  request.year,
                  request.release_type,
                  formatRelative(request.created_at),
                ]}
                artworkUrl={request.artwork_url}
                note={request.error_code ? errorText(request.error_code) : null}
              >
                <RequestBadge state={request.state} progress={request.progress} />
                {request.state === 'available' && request.album_id ? (
                  <ListenButton albumId={request.album_id} title={request.title} />
                ) : null}
                {request.state === 'failed' ? (
                  <button
                    type="button"
                    className={ghostButtonClass}
                    disabled={busy}
                    onClick={() => {
                      cancel.reset();
                      retry.mutate(request.id);
                    }}
                  >
                    <RotateCcw className="size-4" />
                    {t('common.retry')}
                  </button>
                ) : null}
                {['pending_approval', 'requested', 'failed'].includes(request.state) ? (
                  <button
                    type="button"
                    className={ghostButtonClass}
                    disabled={busy}
                    onClick={() => confirmCancel(request)}
                  >
                    <X className="size-4" />
                    {t('requests.cancel')}
                  </button>
                ) : null}
              </RequestRow>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
