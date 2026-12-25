import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ListPlus, Plus } from 'lucide-react';
import { useState } from 'react';

import { api } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { cn } from '../lib/format';
import { useI18n } from '../lib/i18n';

export function AddToPlaylistButton({ trackId, className }: { trackId: string; className?: string }) {
  const { t } = useI18n();
  const user = useAuthUser();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState(false);

  const playlistsQuery = useQuery({
    queryKey: ['user', user.id, 'playlists'],
    queryFn: api.playlists,
    staleTime: 15_000,
  });

  const addMutation = useMutation({
    mutationFn: (playlistId: string) =>
      api.updatePlaylist(playlistId, { add_track_ids: [trackId] }),
    onSuccess: () => {
      setOpen(false);
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1500);
      void queryClient.invalidateQueries({ queryKey: ['user', user.id, 'playlists'] });
    },
  });

  const createMutation = useMutation({
    mutationFn: async (name: string) => {
      const playlist = await api.createPlaylist({ name, track_ids: [trackId] });
      return playlist;
    },
    onSuccess: () => {
      setOpen(false);
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1500);
      void queryClient.invalidateQueries({ queryKey: ['user', user.id, 'playlists'] });
    },
  });

  const playlists = playlistsQuery.data?.playlists ?? [];

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={t('addToPlaylist.button')}
        title={t('addToPlaylist.button')}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        className={cn(
          'grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-text',
          className,
        )}
      >
        {added ? <Check className="size-4 text-success" /> : <ListPlus className="size-4" />}
      </button>

      {open ? (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={(event) => {
              event.stopPropagation();
              setOpen(false);
            }}
          />
          <div
            className="absolute top-full right-0 z-40 mt-1 w-56 rounded-xl border border-border-strong bg-surface-2 p-1.5 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="px-2 pt-1 pb-1.5 font-mono text-[10px] uppercase tracking-wider text-faint">
              {t('addToPlaylist.heading')}
            </p>
            {playlistsQuery.isLoading ? (
              <p className="px-2 py-2 text-xs text-muted">{t('common.loading')}</p>
            ) : playlists.length === 0 ? (
              <p className="px-2 py-2 text-xs text-muted">{t('addToPlaylist.empty')}</p>
            ) : (
              <div className="max-h-56 space-y-0.5 overflow-y-auto">
                {playlists.map((playlist) => (
                  <button
                    key={playlist.id}
                    type="button"
                    disabled={addMutation.isPending}
                    onClick={() => addMutation.mutate(playlist.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-text hover:bg-surface-3 disabled:opacity-50"
                  >
                    <span className="truncate">{playlist.name}</span>
                    <span className="font-mono text-[10px] text-faint">{playlist.track_count}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="mt-1 border-t border-border pt-1">
              <button
                type="button"
                disabled={createMutation.isPending}
                onClick={() => {
                  const name = window.prompt(t('addToPlaylist.newPrompt'));
                  if (name && name.trim()) {
                    createMutation.mutate(name.trim());
                  }
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-accent hover:bg-surface-3"
              >
                <Plus className="size-3.5" />
                {t('addToPlaylist.new')}
              </button>
            </div>
            {addMutation.isError || createMutation.isError ? (
              <p className="px-2 pt-1 text-[11px] text-danger">
                {(addMutation.error ?? createMutation.error) instanceof Error
                  ? ((addMutation.error ?? createMutation.error) as Error).message
                  : t('addToPlaylist.error')}
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
