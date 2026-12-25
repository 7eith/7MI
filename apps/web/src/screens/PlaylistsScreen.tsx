import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ListMusic, Loader2, Plus } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { EmptyBlock, ErrorBlock, LoadingBlock, PageHeader } from '../components/Feedback';
import { Field, FormError, inputClass, primaryButtonClass, secondaryButtonClass } from '../components/Form';
import { Modal } from '../components/Modal';
import { api } from '../lib/api';
import type { Playlist } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { formatRelative } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useRouter } from '../lib/router';

export function PlaylistsScreen() {
  const { t } = useI18n();
  const user = useAuthUser();
  const { navigate } = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const query = useQuery({
    queryKey: ['user', user.id, 'playlists'],
    queryFn: api.playlists,
    staleTime: 15_000,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.createPlaylist({
        name: name.trim(),
        description: description.trim() || undefined,
      }),
    onSuccess: (playlist: Playlist) => {
      setOpen(false);
      setName('');
      setDescription('');
      void queryClient.invalidateQueries({ queryKey: ['user', user.id, 'playlists'] });
      navigate(`/playlists/${encodeURIComponent(playlist.id)}`);
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    createMutation.mutate();
  };

  const closeModal = () => {
    if (createMutation.isPending) return;
    setOpen(false);
    createMutation.reset();
  };

  const playlists = query.data?.playlists ?? [];

  return (
    <div>
      <PageHeader
        eyebrow={t('playlists.eyebrow')}
        title={t('playlists.title')}
        subtitle={t('playlists.subtitle')}
        actions={
          <button type="button" onClick={() => setOpen(true)} className={primaryButtonClass}>
            <Plus className="size-4" />
            {t('playlists.new')}
          </button>
        }
      />

      {query.isLoading ? <LoadingBlock label={t('playlists.loading')} /> : null}

      {query.isError ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {query.data && playlists.length === 0 ? (
        <EmptyBlock
          title={t('playlists.emptyTitle')}
          description={t('playlists.emptyDescription')}
          icon={<ListMusic className="size-5" />}
          action={
            <button type="button" onClick={() => setOpen(true)} className={secondaryButtonClass}>
              <Plus className="size-4 text-accent" />
              {t('playlists.createFirst')}
            </button>
          }
        />
      ) : null}

      {playlists.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {playlists.map((playlist, index) => (
            <button
              key={playlist.id}
              type="button"
              onClick={() => navigate(`/playlists/${encodeURIComponent(playlist.id)}`)}
              className="group flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-border-strong hover:bg-surface-2"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-accent/20 bg-accent/10 font-mono text-sm font-semibold text-accent">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-text" title={playlist.name}>
                    {playlist.name}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-faint">
                    {t(
                      playlist.track_count === 1
                        ? 'playlists.trackCount.other'
                        : 'playlists.trackCount.one',
                      { count: playlist.track_count },
                    )}{' '}
                    · {t('playlists.updated', { time: formatRelative(playlist.updated_at) })}
                  </p>
                </div>
              </div>
              {playlist.description ? (
                <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-muted">
                  {playlist.description}
                </p>
              ) : (
                <p className="mt-3 text-xs italic text-faint">{t('playlists.noDescription')}</p>
              )}
            </button>
          ))}
        </div>
      ) : null}

      <Modal
        open={open}
        title={t('playlists.modalTitle')}
        description={t('playlists.modalDescription')}
        onClose={closeModal}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={closeModal}
              disabled={createMutation.isPending}
              className={secondaryButtonClass}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="create-playlist-form"
              disabled={createMutation.isPending || !name.trim()}
              className={primaryButtonClass}
            >
              {createMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" />
              )}
              {t('playlists.create')}
            </button>
          </>
        }
      >
        <form id="create-playlist-form" onSubmit={submit} className="space-y-4">
          <Field label={t('playlists.name')}>
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={100}
              autoFocus
              placeholder={t('playlists.namePlaceholder')}
              className={inputClass}
            />
          </Field>
          <Field label={t('playlists.description')} hint={t('playlists.descriptionHint')}>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={500}
              rows={3}
              placeholder={t('playlists.descriptionPlaceholder')}
              className={`${inputClass} resize-none`}
            />
          </Field>
          <FormError error={createMutation.error} />
        </form>
      </Modal>
    </div>
  );
}
