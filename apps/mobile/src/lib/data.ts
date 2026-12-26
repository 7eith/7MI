import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './api';
import type { Favorites, MusicRequest, Track } from './types';

const OPEN = ['pending_approval', 'requested', 'processing'];

export function isOpen(request: MusicRequest): boolean {
  return OPEN.includes(request.state);
}

export function useRequests() {
  return useQuery({
    queryKey: ['requests'],
    queryFn: api.requests,
    refetchInterval: (query) => (query.state.data?.requests.some(isOpen) ? 10_000 : 60_000),
  });
}

export function useRequestAction<T>(action: (value: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['requests'] }),
        queryClient.invalidateQueries({ queryKey: ['remote'] }),
      ]),
  });
}

export function useFavorites() {
  return useQuery({ queryKey: ['favorites'], queryFn: api.favorites });
}

/** Le cœur réagit tout de suite ; un échec remet l'état du serveur. */
export function useFavoriteTrack(track: Track | null) {
  const queryClient = useQueryClient();
  const { data } = useFavorites();
  const favorite = !!track && !!data?.tracks.some((item) => item.id === track.id);
  const mutation = useMutation({
    mutationFn: ({ item, value }: { item: Track; value: boolean }) =>
      api.setFavorite('track', item.id, value),
    onMutate: async ({ item, value }) => {
      await queryClient.cancelQueries({ queryKey: ['favorites'] });
      queryClient.setQueryData<Favorites>(['favorites'], (current) =>
        current && {
          ...current,
          tracks: value
            ? [item, ...current.tracks]
            : current.tracks.filter((entry) => entry.id !== item.id),
        },
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['favorites'] }),
  });
  return {
    favorite,
    toggle: () => {
      if (track && data) mutation.mutate({ item: track, value: !favorite });
    },
  };
}
