import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Clock,
  History,
  KeyRound,
  Loader2,
  LogOut,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { EmptyBlock, LoadingBlock, PageHeader } from '../components/Feedback';
import {
  Field,
  FormError,
  Notice,
  dangerButtonClass,
  inputClass,
  secondaryButtonClass,
} from '../components/Form';
import { api } from '../lib/api';
import type { Track } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { formatDate, formatRelative } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useLogout } from '../lib/logout';

function HistoryPanel() {
  const { t } = useI18n();
  const user = useAuthUser();

  const query = useQuery({
    queryKey: ['user', user.id, 'history', 20],
    queryFn: async () => {
      const response = await api.history(20);
      const uniqueTrackIds = Array.from(new Set(response.history.map((entry) => entry.track_id))).slice(
        0,
        12,
      );
      const settled = await Promise.allSettled(
        uniqueTrackIds.map(async (trackId) => (await api.song(trackId)).song),
      );
      const songs = new Map<string, Track>();
      for (const result of settled) {
        if (result.status === 'fulfilled' && result.value) {
          songs.set(result.value.id, result.value);
        }
      }
      return { entries: response.history, songs };
    },
    staleTime: 30_000,
  });

  if (query.isLoading) return <LoadingBlock label={t('account.historyLoading')} />;

  if (query.isError) {
    return (
      <Notice variant="error">
        {t('account.historyError')}
      </Notice>
    );
  }

  const entries = query.data?.entries ?? [];
  if (entries.length === 0) {
    return (
      <EmptyBlock
        title={t('account.historyEmptyTitle')}
        description={t('account.historyEmptyDescription')}
        icon={<History className="size-5" />}
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface">
      {entries.map((entry) => {
        const track = query.data?.songs.get(entry.track_id);
        return (
          <div
            key={entry.id}
            className="flex items-center gap-3 border-b border-border/70 px-4 py-2.5 last:border-b-0"
          >
            <Clock className="size-4 shrink-0 text-faint" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-text">
                {track ? track.title : t('account.trackFallback')}
              </p>
              <p className="truncate text-xs text-muted">
                {track?.artist ?? entry.track_id}
                {track?.album ? ` · ${track.album}` : ''}
              </p>
            </div>
            <span className="shrink-0 font-mono text-[10px] text-faint">
              {formatRelative(entry.played_at)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function AccountScreen() {
  const { t } = useI18n();
  const user = useAuthUser();
  const queryClient = useQueryClient();
  const logout = useLogout();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const mutation = useMutation({
    mutationFn: () => api.changePassword(currentPassword, newPassword),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirm('');
      setLocalError(null);
      setSuccess(true);
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
    onError: () => {
      setSuccess(false);
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSuccess(false);
    setLocalError(null);
    if (newPassword.length < 8) {
      setLocalError(t('auth.passwordMinNewError'));
      return;
    }
    if (newPassword !== confirm) {
      setLocalError(t('auth.passwordMismatch'));
      return;
    }
    if (newPassword === currentPassword) {
      setLocalError(t('auth.passwordSameAsCurrent'));
      return;
    }
    mutation.mutate();
  };

  const displayName = user.display_name || user.username;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={t('account.eyebrow')}
        title={t('account.title')}
        subtitle={t('account.subtitle')}
      />

      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <section className="rounded-2xl border border-border bg-surface p-5">
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-full border border-border-strong bg-surface-2 font-mono text-sm font-semibold text-accent">
              {displayName.slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold text-text">{displayName}</p>
              <p className="font-mono text-[11px] text-faint">@{user.username}</p>
            </div>
          </div>

          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <dt className="text-muted">{t('account.role')}</dt>
              <dd>
                <span className="rounded-lg border border-accent/25 bg-accent/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-accent">
                  {user.role === 'admin' ? t('account.admin') : t('account.member')}
                </span>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <dt className="text-muted">{t('account.created')}</dt>
              <dd className="text-right text-xs text-text">{formatDate(user.created_at)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <dt className="text-muted">{t('account.lastLogin')}</dt>
              <dd className="text-right text-xs text-text">
                {user.last_login_at ? formatDate(user.last_login_at) : '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <dt className="text-muted">{t('account.identifier')}</dt>
              <dd className="max-w-[60%] truncate font-mono text-[10px] text-faint" title={user.id}>
                {user.id}
              </dd>
            </div>
          </dl>

          <div className="mt-5 rounded-xl border border-border bg-bg/60 p-3 text-xs leading-relaxed text-muted">
            <p className="flex items-center gap-2 font-medium text-text">
              <ShieldCheck className="size-4 text-accent" />
              {t('account.secureSession')}
            </p>
            <p className="mt-1.5">
              {t('account.secureSessionText')}
            </p>
          </div>

          <button
            type="button"
            disabled={loggingOut}
            onClick={() => {
              if (window.confirm(t('sidebar.logoutConfirm'))) {
                setLoggingOut(true);
                void logout().finally(() => setLoggingOut(false));
              }
            }}
            className={`${dangerButtonClass} mt-4 w-full`}
          >
            {loggingOut ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
            {t('sidebar.logout')}
          </button>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5">
          <div className="mb-4 flex items-center gap-2">
            <KeyRound className="size-4 text-accent" />
            <h2 className="text-base font-semibold tracking-tight text-text">{t('account.changePassword')}</h2>
          </div>
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label={t('account.currentPassword')}>
              <input
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
                autoComplete="current-password"
                className={inputClass}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('account.newPassword')} hint={t('auth.passwordHint')}>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className={inputClass}
                />
              </Field>
              <Field label={t('auth.confirm')}>
                <input
                  type="password"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className={inputClass}
                />
              </Field>
            </div>
            {localError ? <Notice variant="error">{localError}</Notice> : null}
            <FormError error={mutation.error} />
            {success ? (
              <Notice variant="success">
                {t('account.passwordUpdated')}
              </Notice>
            ) : null}
            <button
              type="submit"
              disabled={mutation.isPending || !currentPassword || !newPassword || !confirm}
              className={secondaryButtonClass}
            >
              {mutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <KeyRound className="size-4 text-accent" />
              )}
              {t('account.updatePassword')}
            </button>
          </form>
        </section>
      </div>

      <section>
        <div className="mb-3 flex items-center gap-2">
          <UserRound className="size-4 text-accent" />
          <h2 className="text-lg font-semibold tracking-tight text-text">{t('account.recentHistory')}</h2>
        </div>
        <HistoryPanel />
      </section>
    </div>
  );
}
