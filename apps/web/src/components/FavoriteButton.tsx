import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart } from 'lucide-react';

import { api } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { cn } from '../lib/format';
import { useI18n } from '../lib/i18n';

export function FavoriteButton({
  kind,
  id,
  className,
}: {
  kind: 'track' | 'album' | 'artist';
  id: string;
  className?: string;
}) {
  const { t } = useI18n();
  const user = useAuthUser();
  const queryClient = useQueryClient();

  const favoritesQuery = useQuery({
    queryKey: ['user', user.id, 'favorites'],
    queryFn: api.favorites,
    staleTime: 30_000,
  });

  const favorited =
    favoritesQuery.data?.favorites.some((entry) => entry.kind === kind && entry.id === id) ?? false;

  const mutation = useMutation({
    mutationFn: (next: boolean) => api.toggleFavorite(kind, id, next),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['user', user.id, 'favorites'] });
    },
  });

  return (
    <button
      type="button"
      aria-label={favorited ? t('favorite.remove') : t('favorite.add')}
      aria-pressed={favorited}
      title={
        mutation.isError
          ? mutation.error instanceof Error
            ? mutation.error.message
            : t('favorite.error')
          : favorited
            ? t('favorite.remove')
            : t('favorite.add')
      }
      disabled={mutation.isPending}
      onClick={(event) => {
        event.stopPropagation();
        mutation.mutate(!favorited);
      }}
      className={cn(
        'grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-text disabled:opacity-50',
        favorited && 'text-accent',
        className,
      )}
    >
      <Heart className={cn('size-4', favorited && 'fill-accent text-accent')} />
    </button>
  );
}
