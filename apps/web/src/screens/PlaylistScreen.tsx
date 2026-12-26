import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ListMusic,
  Loader2,
  Pencil,
  Play,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import { EmptyBlock, ErrorBlock, LoadingBlock } from '../components/Feedback';
import {
  Field,
  FormError,
  Notice,
  dangerButtonClass,
  ghostButtonClass,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../components/Form';
import { Modal } from '../components/Modal';
import { TrackList } from '../components/TrackList';
import { useTheme } from '../features/theme/pioneer/ThemeProvider';
import { Artwork } from '../features/theme/pioneer/shell/Artwork';
import { EntityView } from '../features/theme/pioneer/shell/EntityView';
import { api } from '../lib/api';
import type { Track } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { formatDuration } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import { useRouter } from '../lib/router';

export function PlaylistScreen({ id }: { id: string }) {
  const { t } = useI18n();
  const { fullPioneer } = useTheme();
  const user = useAuthUser();
  const { back, navigate } = useRouter();
  const queryClient = useQueryClient();
  const { playQueue } = usePlayer();

  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const detailKey = ['user', user.id, 'playlist', id] as const;
  const listKey = ['user', user.id, 'playlists'] as const;

  const query = useQuery({
    queryKey: detailKey,
    queryFn: () => api.playlist(id),
    staleTime: 15_000,
  });

  const detail = query.data;
  const playlist = detail?.playlist;
  const tracks = detail?.tracks ?? [];
  const trackIds = detail?.track_ids ?? [];

  useEffect(() => {
    if (!editOpen && playlist) {
      setName(playlist.name);
      setDescription(playlist.description ?? '');
    }
  }, [editOpen, playlist]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: detailKey });
    void queryClient.invalidateQueries({ queryKey: listKey });
  };

  const updateMutation = useMutation({
    mutationFn: (payload: Parameters<typeof api.updatePlaylist>[1]) =>
      api.updatePlaylist(id, payload),
    onSuccess: () => {
      invalidate();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.deletePlaylist(id),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: detailKey });
      void queryClient.invalidateQueries({ queryKey: listKey });
      navigate('/playlists');
    },
  });

  const removeTrack = (track: Track) => {
    updateMutation.mutate({ remove_track_ids: [track.id] });
  };

  const canReorder = Boolean(
    detail &&
      tracks.length === trackIds.length &&
      tracks.every((track, index) => track.id === trackIds[index]),
  );

  const moveTrack = (_track: Track, index: number, direction: -1 | 1) => {
    if (!canReorder) return;
    const target = index + direction;
    if (target < 0 || target >= trackIds.length) return;
    const nextIds = [...trackIds];
    const [moved] = nextIds.splice(index, 1);
    nextIds.splice(target, 0, moved);
    updateMutation.mutate({ track_ids: nextIds });
  };

  const playAll = () => {
    if (tracks.length > 0) playQueue(tracks, 0);
  };

  const shuffle = () => {
    if (tracks.length < 2) return;
    const shuffled = [...tracks];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const target = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
    }
    playQueue(shuffled, 0);
  };

  const submitEdit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    updateMutation.mutate(
      {
        name: name.trim(),
        description: description.trim() ? description.trim() : null,
      },
      {
        onSuccess: () => setEditOpen(false),
      },
    );
  };

  const totalDuration = tracks.reduce((sum, track) => sum + (track.duration ?? 0), 0);

  const editModal = (
    <Modal
      open={editOpen}
      title={t('playlist.editTitle')}
      onClose={() => {
        if (!updateMutation.isPending) setEditOpen(false);
      }}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={() => setEditOpen(false)}
            disabled={updateMutation.isPending}
            className={secondaryButtonClass}
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            form="edit-playlist-form"
            disabled={updateMutation.isPending || !name.trim()}
            className={primaryButtonClass}
          >
            {updateMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Pencil className="size-4" />
            )}
            {t('common.save')}
          </button>
        </>
      }
    >
      <form id="edit-playlist-form" onSubmit={submitEdit} className="space-y-4">
        <Field label={t('playlists.name')}>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            maxLength={100}
            autoFocus
            className={inputClass}
          />
        </Field>
        <Field label={t('playlists.description')} hint={t('playlist.descriptionHintEdit')}>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={500}
            rows={3}
            className={`${inputClass} resize-none`}
          />
        </Field>
        <FormError error={updateMutation.error} />
      </form>
    </Modal>
  );

  const openEdit = () => {
    if (!playlist) return;
    setName(playlist.name);
    setDescription(playlist.description ?? '');
    updateMutation.reset();
    setEditOpen(true);
  };

  const confirmDelete = () => {
    if (playlist && window.confirm(t('playlist.deleteConfirm', { name: playlist.name }))) {
      deleteMutation.mutate();
    }
  };

  if (fullPioneer && playlist && detail) {
    return (
      <EntityView
        type={t('common.playlist')}
        title={playlist.name}
        artwork={<Artwork url={tracks.find((track) => track.artwork_url)?.artwork_url} />}
        tracks={tracks}
        subtitle={
          <span>
            {[
              playlist.description,
              t(trackIds.length === 1 ? 'pioneer.trackCount.one' : 'pioneer.trackCount.other', {
                count: trackIds.length,
              }),
              totalDuration > 0 ? formatDuration(totalDuration) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        }
        actions={
          <>
            <button
              type="button"
              className="p7-action"
              aria-label={t('playlist.edit')}
              title={t('playlist.edit')}
              onClick={openEdit}
            >
              <Pencil />
            </button>
            <button
              type="button"
              className="p7-action"
              aria-label={t('playlist.delete')}
              title={t('playlist.delete')}
              disabled={deleteMutation.isPending}
              onClick={confirmDelete}
            >
              <Trash2 />
            </button>
          </>
        }
      >
        {deleteMutation.isError ? <FormError error={deleteMutation.error} /> : null}
        {updateMutation.isError ? <FormError error={updateMutation.error} /> : null}
        {detail.tracks_unavailable ? (
          <Notice variant="error">{t('playlist.navidromeUnavailable')}</Notice>
        ) : null}
        {tracks.length > 0 ? (
          <TrackList
            tracks={tracks}
            showAlbum
            busy={updateMutation.isPending}
            onRemove={removeTrack}
            onMove={canReorder ? moveTrack : undefined}
          />
        ) : (
          <EmptyBlock
            title={trackIds.length > 0 ? t('playlist.tracksNotFoundTitle') : t('playlist.emptyTitle')}
            description={
              trackIds.length > 0
                ? t('playlist.tracksNotFoundDescription')
                : t('playlist.emptyDescription')
            }
          />
        )}
        {editModal}
      </EntityView>
    );
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={back} className={ghostButtonClass}>
          <ArrowLeft className="size-4" />
          {t('common.back')}
        </button>
        {playlist ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={openEdit}
              className={secondaryButtonClass}
            >
              <Pencil className="size-4" />
              {t('playlist.edit')}
            </button>
            <button
              type="button"
              disabled={deleteMutation.isPending}
              onClick={confirmDelete}
              className={dangerButtonClass}
            >
              {deleteMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
              {t('playlist.delete')}
            </button>
          </div>
        ) : null}
      </div>

      {query.isLoading ? <LoadingBlock label={t('playlist.loading')} /> : null}

      {query.isError ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {deleteMutation.isError ? (
        <div className="mb-4">
          <FormError error={deleteMutation.error} />
        </div>
      ) : null}

      {playlist && detail ? (
        <div className="space-y-7">
          <section className="flex flex-col gap-5 rounded-3xl border border-border bg-surface p-6 sm:flex-row sm:items-end sm:justify-between md:p-7">
            <div className="min-w-0">
              <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
                <ListMusic className="size-3.5" /> {t('common.playlist')}
              </p>
              <h1 className="mt-2 break-words text-3xl font-semibold tracking-tight text-text md:text-4xl">
                {playlist.name}
              </h1>
              {playlist.description ? (
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                  {playlist.description}
                </p>
              ) : null}
              <p className="mt-3 font-mono text-[11px] text-faint">
                {t(
                  trackIds.length === 1
                    ? 'playlist.trackCount.other'
                    : 'playlist.trackCount.one',
                  { count: trackIds.length },
                )}
                {totalDuration > 0 ? ` · ${formatDuration(totalDuration)}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={playAll}
                disabled={tracks.length === 0}
                className={primaryButtonClass}
              >
                <Play className="size-4 fill-current" />
                {t('playlist.play')}
              </button>
              <button
                type="button"
                onClick={shuffle}
                disabled={tracks.length < 2}
                className={secondaryButtonClass}
              >
                <Shuffle className="size-4 text-accent" />
                {t('playlist.shuffle')}
              </button>
            </div>
          </section>

          {detail.tracks_unavailable ? (
            <Notice variant="error">
              {t('playlist.navidromeUnavailable')}
            </Notice>
          ) : null}

          {updateMutation.isError ? <FormError error={updateMutation.error} /> : null}

          {tracks.length === 0 ? (
            <EmptyBlock
              title={trackIds.length > 0 ? t('playlist.tracksNotFoundTitle') : t('playlist.emptyTitle')}
              description={
                trackIds.length > 0
                  ? t('playlist.tracksNotFoundDescription')
                  : t('playlist.emptyDescription')
              }
              icon={<ListMusic className="size-5" />}
              action={
                <button
                  type="button"
                  onClick={() => navigate('/library')}
                  className={secondaryButtonClass}
                >
                  {t('common.browseLibrary')}
                </button>
              }
            />
          ) : (
            <>
              {!canReorder && trackIds.length > 0 ? (
                <Notice variant="info">
                  {t('playlist.reorderUnavailable')}
                </Notice>
              ) : null}
              <TrackList
                tracks={tracks}
                showAlbum
                busy={updateMutation.isPending}
                onRemove={removeTrack}
                onMove={canReorder ? moveTrack : undefined}
              />
            </>
          )}
        </div>
      ) : null}

      {editModal}
    </div>
  );
}
