import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { ApiError, api } from './api';
import type { MusicRequest, RequestState } from './api';
import { useAuthUser } from './auth';
import type { MessageKey } from './i18n';
import { useI18n } from './i18n';

const OPEN_STATES: RequestState[] = ['pending_approval', 'requested', 'processing'];

export function isOpen(request: MusicRequest): boolean {
  return OPEN_STATES.includes(request.state);
}

/** Demandes du compte et ce qu'il a le droit de faire. Suivies de près tant que l'une avance. */
export function useRequests() {
  const user = useAuthUser();
  return useQuery({
    queryKey: ['user', user.id, 'requests'],
    queryFn: api.requests,
    staleTime: 10_000,
    refetchInterval: (query) => (query.state.data?.requests.some(isOpen) ? 10_000 : 60_000),
  });
}

/** Rafraîchit tout écran qui affiche l'état d'une demande. */
export function useRefreshRequests() {
  const user = useAuthUser();
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all(
      [
        ['user', user.id, 'requests'],
        ['user', user.id, 'followReleases'],
        ['remoteSearch'],
        ['admin', 'requests'],
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  }, [queryClient, user.id]);
}

export function useRequestAlbum() {
  const refresh = useRefreshRequests();
  return useMutation({ mutationFn: api.createRequest, onSettled: refresh });
}

const ERROR_KEYS = new Set([
  'lidarr_unreachable',
  'lidarr_not_found',
  'lidarr_misconfigured',
  'lidarr_rejected',
  'download_failed',
  'import_blocked',
  'removed_from_lidarr',
  'quota_exceeded',
  'already_requested',
  'already_available',
  'already_downloading',
  'musicbrainz_unreachable',
  'too_many_attempts',
]);

/** Message traduit d'un code d'erreur de demande, ou le message du serveur à défaut. */
export function useRequestErrorText() {
  const { t } = useI18n();
  return useCallback(
    (error: unknown): string => {
      const code = error instanceof ApiError ? error.code : typeof error === 'string' ? error : '';
      if (ERROR_KEYS.has(code)) return t(`requests.error.${code}` as MessageKey);
      return error instanceof Error ? error.message : t('form.unexpectedError');
    },
    [t],
  );
}
