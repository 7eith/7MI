import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { useState } from 'react';

import { api } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { cn } from '../lib/format';
import { useI18n } from '../lib/i18n';

export function RatingStars({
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
  const [hover, setHover] = useState(0);

  const ratingsQuery = useQuery({
    queryKey: ['user', user.id, 'ratings'],
    queryFn: api.ratings,
    staleTime: 30_000,
  });

  const current =
    ratingsQuery.data?.ratings.find((entry) => entry.kind === kind && entry.id === id)?.rating ?? 0;

  const mutation = useMutation({
    mutationFn: (rating: number) => api.setRating(kind, id, rating),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['user', user.id, 'ratings'] });
    },
  });

  const shown = hover || current;

  return (
    <div
      className={cn('flex items-center gap-0.5', className)}
      onMouseLeave={() => setHover(0)}
      title={mutation.isError ? t('rating.error') : t('rating.title', { rating: current })}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          aria-label={t(star > 1 ? 'rating.starAria.other' : 'rating.starAria.one', { count: star })}
          aria-pressed={current >= star}
          disabled={mutation.isPending}
          onMouseEnter={() => setHover(star)}
          onClick={(event) => {
            event.stopPropagation();
            mutation.mutate(current === star ? 0 : star);
          }}
          className="grid size-5 place-items-center rounded text-faint transition-colors hover:text-accent disabled:opacity-50"
        >
          <Star
            className={cn(
              'size-3.5',
              star <= shown ? 'fill-accent text-accent' : 'text-faint',
            )}
          />
        </button>
      ))}
    </div>
  );
}
