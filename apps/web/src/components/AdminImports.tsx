import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CircleAlert,
  CircleCheck,
  FolderInput,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { DragEvent } from 'react';

import { api } from '../lib/api';
import type { ImportJob } from '../lib/api';
import { cn, formatBytes, formatRelative } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { EmptyBlock } from './Feedback';
import { Notice, errorMessage, primaryButtonClass, secondaryButtonClass } from './Form';

const STATE_TONES: Record<string, string> = {
  queued: 'border-cyan/25 bg-cyan/10 text-cyan',
  processing: 'border-accent/25 bg-accent/10 text-accent',
  completed: 'border-success/25 bg-success/10 text-success',
  failed: 'border-danger/25 bg-danger/10 text-danger',
};

export function AdminImports() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [notice, setNotice] = useState<{ variant: 'info' | 'success' | 'error'; text: string } | null>(
    null,
  );
  const [uploading, setUploading] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const query = useQuery({
    queryKey: ['admin', 'imports'],
    queryFn: api.admin.imports,
    staleTime: 2_000,
    refetchInterval: (current) => {
      const jobs = current.state.data?.jobs ?? [];
      return jobs.some((job) => job.state === 'queued' || job.state === 'processing')
        ? 3_000
        : 15_000;
    },
  });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['admin', 'imports'] });

  const scanMutation = useMutation({
    mutationFn: api.admin.scanImports,
    onSuccess: (result) => {
      invalidate();
      setNotice({
        variant: 'success',
        text: t('admin.imports.scanned', { count: result.queued }),
      });
    },
    onError: (error) => setNotice({ variant: 'error', text: errorMessage(error) }),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => api.admin.retryImport(id),
    onSuccess: () => {
      invalidate();
      setNotice({ variant: 'info', text: t('admin.imports.retried') });
    },
    onError: (error) => setNotice({ variant: 'error', text: errorMessage(error) }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.deleteImport(id),
    onSuccess: invalidate,
    onError: (error) => setNotice({ variant: 'error', text: errorMessage(error) }),
  });

  const uploadFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setNotice(null);
    for (const file of files) {
      setUploading(file.name);
      try {
        await api.admin.uploadImport(file);
        setNotice({ variant: 'success', text: t('admin.imports.uploaded', { name: file.name }) });
      } catch (error) {
        setNotice({
          variant: 'error',
          text: t('admin.imports.failedUpload', {
            name: file.name,
            message: errorMessage(error),
          }),
        });
      } finally {
        setUploading(null);
      }
    }
    invalidate();
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length > 0) {
      void uploadFiles(Array.from(event.dataTransfer.files));
    }
  };

  const config = query.data?.config;
  const jobs: ImportJob[] = query.data?.jobs ?? [];
  const summary = query.data?.summary ?? {};
  const beetsOff = config && !config.beets_configured;
  const musicDirWarning = beetsOff && !config.music_dir;

  return (
    <div className="space-y-5">
      {notice ? <Notice variant={notice.variant}>{notice.text}</Notice> : null}

      {query.isError ? (
        <Notice variant="error">
          {errorMessage(query.error)}{' '}
          <button type="button" onClick={() => void query.refetch()} className="font-medium underline">
            {t('common.retry')}
          </button>
        </Notice>
      ) : null}

      {config ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="font-mono text-[10px] uppercase tracking-wider text-faint">
              {t('admin.imports.inbox')}
            </p>
            <p className="mt-1.5 break-all font-mono text-[11px] text-text">{config.inbox_dir}</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="font-mono text-[10px] uppercase tracking-wider text-faint">
              {t('admin.imports.musicDir')}
            </p>
            <p className="mt-1.5 break-all font-mono text-[11px] text-text">
              {config.music_dir ?? '—'}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="font-mono text-[10px] uppercase tracking-wider text-faint">
              {t('admin.imports.beets')}
            </p>
            <p className={cn('mt-1.5 text-xs font-medium', beetsOff ? 'text-muted' : 'text-success')}>
              {beetsOff ? t('admin.imports.beetsOff') : t('admin.imports.beetsOn')}
            </p>
            {config.beets_config_configured ? (
              <p className="mt-1 text-[11px] text-faint">{t('admin.imports.beetsConfig')}</p>
            ) : null}
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="font-mono text-[10px] uppercase tracking-wider text-faint">
              {t('admin.imports.maxSize')}
            </p>
            <p className="mt-1.5 text-xs font-medium text-text">
              {t('admin.imports.maxSizeValue', { size: config.import_max_file_mb })}
            </p>
          </div>
        </div>
      ) : null}

      {musicDirWarning ? (
        <Notice variant="error">
          {t('admin.imports.musicDirMissing')}
        </Notice>
      ) : null}

      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-text">
              <Upload className="size-4 text-accent" />
              {t('admin.imports.uploadTitle')}
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
              {t('admin.imports.description')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading !== null}
            className={primaryButtonClass}
          >
            {uploading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            {t('admin.imports.upload')}
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".flac,.mp3,.m4a,.mp4,.ogg,.oga,.opus,.wav,.aiff,.aif,.aac,.wma,.mka,audio/*"
            className="hidden"
            onChange={(event) => {
              const files = event.target.files ? Array.from(event.target.files) : [];
              event.target.value = '';
              void uploadFiles(files);
            }}
          />
        </div>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            'mt-4 flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-8 text-center transition-colors',
            dragging
              ? 'border-accent bg-accent/10 text-accent'
              : 'border-border-strong bg-bg/40 text-muted',
          )}
        >
          {uploading ? (
            <>
              <Loader2 className="size-5 animate-spin text-accent" />
              <p className="text-sm font-medium text-text">
                {t('admin.imports.uploading', { name: uploading })}
              </p>
            </>
          ) : (
            <>
              <FolderInput className="size-6 text-faint" />
              <p className="text-sm font-medium text-text">{t('admin.imports.dropTitle')}</p>
              <p className="max-w-xl text-xs leading-relaxed text-muted">
                {t('admin.imports.dropHint', {
                  size: config?.import_max_file_mb ?? 500,
                })}
              </p>
            </>
          )}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold tracking-tight text-text">
            {t('admin.imports.jobsTitle')}
          </h2>
          <span className="font-mono text-[10px] text-faint">
            {t('admin.imports.summary', {
              queued: summary.queued ?? 0,
              processing: summary.processing ?? 0,
              completed: summary.completed ?? 0,
              failed: summary.failed ?? 0,
            })}
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => scanMutation.mutate()}
              disabled={scanMutation.isPending}
              className={secondaryButtonClass}
            >
              {scanMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FolderInput className="size-4" />
              )}
              {t('admin.imports.scan')}
            </button>
            <button
              type="button"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
              aria-label={t('common.refresh')}
              title={t('common.refresh')}
              className="grid size-10 place-items-center rounded-xl border border-border-strong bg-surface-2 text-muted transition-colors hover:text-text disabled:opacity-50"
            >
              <RefreshCw className={cn('size-4', query.isFetching && 'animate-spin')} />
            </button>
          </div>
        </div>

        {query.isLoading ? (
          <div className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-muted">
            <Loader2 className="size-4 animate-spin text-accent" />
            {t('admin.imports.loading')}
          </div>
        ) : jobs.length === 0 ? (
          <div className="p-4">
            <EmptyBlock
              title={t('admin.imports.emptyTitle')}
              description={t('admin.imports.emptyDescription')}
              icon={<FolderInput className="size-5" />}
            />
          </div>
        ) : (
          <div className="divide-y divide-border/70">
            {jobs.map((job) => (
              <div key={job.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                <span
                  className={cn(
                    'grid size-9 shrink-0 place-items-center rounded-xl border bg-surface-2',
                    job.state === 'completed'
                      ? 'border-success/25 text-success'
                      : job.state === 'failed'
                        ? 'border-danger/25 text-danger'
                        : job.state === 'processing'
                          ? 'border-accent/25 text-accent'
                          : 'border-border text-muted',
                  )}
                >
                  {job.state === 'failed' ? (
                    <CircleAlert className="size-4" />
                  ) : job.state === 'completed' ? (
                    <CircleCheck className="size-4" />
                  ) : job.state === 'processing' || job.state === 'queued' ? (
                    <Loader2 className={cn('size-4', job.state === 'processing' && 'animate-spin')} />
                  ) : (
                    <FolderInput className="size-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium text-text">{job.filename}</p>
                    <span
                      className={cn(
                        'rounded-md border px-1.5 py-0.5 font-mono text-[10px]',
                        STATE_TONES[job.state] ?? 'border-border bg-surface-2 text-muted',
                      )}
                    >
                      {t(`admin.imports.state.${job.state}` as
                        | 'admin.imports.state.queued'
                        | 'admin.imports.state.processing'
                        | 'admin.imports.state.completed'
                        | 'admin.imports.state.failed')}
                    </span>
                    {job.beets ? (
                      <span className="rounded-md border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-faint">
                        beets
                      </span>
                    ) : null}
                    <span className="font-mono text-[10px] text-faint">
                      {job.kind === 'watch' ? t('admin.imports.kind.watch') : t('admin.imports.kind.upload')} ·{' '}
                      {formatBytes(job.size_bytes)} · {formatRelative(job.created_at)}
                    </span>
                  </div>
                  {job.error ? (
                    <p className="mt-1 text-xs leading-relaxed text-danger">{job.error}</p>
                  ) : null}
                  {job.dest_path ? (
                    <p className="mt-1 break-all font-mono text-[11px] text-muted">
                      {t('admin.imports.dest', { path: job.dest_path })}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {job.state === 'failed' ? (
                    <button
                      type="button"
                      onClick={() => retryMutation.mutate(job.id)}
                      disabled={retryMutation.isPending}
                      aria-label={t('admin.imports.retry')}
                      title={t('admin.imports.retry')}
                      className="grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-text disabled:opacity-40"
                    >
                      <RotateCcw className="size-4" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(t('admin.imports.deleteConfirm'))) {
                        deleteMutation.mutate(job.id);
                      }
                    }}
                    disabled={job.state === 'processing'}
                    aria-label={t('admin.imports.delete')}
                    title={t('admin.imports.delete')}
                    className="grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-30"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
