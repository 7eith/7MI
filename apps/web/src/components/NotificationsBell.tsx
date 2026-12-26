import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CheckCheck,
  CircleAlert,
  CircleCheck,
  CloudDownload,
  Music2,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { api } from '../lib/api';
import type { NotificationItem } from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { cn, formatRelative } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useRouter } from '../lib/router';

function NotificationIcon({ kind }: { kind: string }) {
  if (kind === 'release') return <Music2 className="size-4 text-accent" />;
  if (kind === 'import_completed' || kind === 'request_available') {
    return <CircleCheck className="size-4 text-success" />;
  }
  if (kind === 'request_failed' || kind === 'import_failed' || kind === 'request_rejected') {
    return <CircleAlert className="size-4 text-danger" />;
  }
  if (kind === 'request_processing' || kind === 'request_approved') {
    return <CloudDownload className="size-4 text-cyan" />;
  }
  return <Bell className="size-4 text-muted" />;
}

export function NotificationsBell() {
  const { t } = useI18n();
  const user = useAuthUser();
  const queryClient = useQueryClient();
  const { navigate } = useRouter();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const queryKey = ['user', user.id, 'notifications'] as const;

  const query = useQuery({
    queryKey,
    queryFn: () => api.notifications({ limit: 30 }),
    staleTime: 10_000,
    refetchInterval: 20_000,
    retry: 1,
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const invalidate = () => void queryClient.invalidateQueries({ queryKey });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => api.markNotificationRead(id),
    onSuccess: invalidate,
  });
  const markAllMutation = useMutation({
    mutationFn: () => api.markAllNotificationsRead(),
    onSuccess: invalidate,
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteNotification(id),
    onSuccess: invalidate,
  });
  const clearMutation = useMutation({
    mutationFn: () => api.clearNotifications(),
    onSuccess: invalidate,
  });

  const data = query.data;
  const unread = data?.unread_count ?? 0;
  const notifications: NotificationItem[] = data?.notifications ?? [];

  const openItem = (item: NotificationItem) => {
    if (!item.read_at) {
      markReadMutation.mutate(item.id);
    }
    if (item.link) {
      navigate(item.link);
      setOpen(false);
    }
  };

  return (
    <div className="relative" ref={wrapperRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={t('notifications.aria')}
        aria-expanded={open}
        title={t('notifications.title')}
        className="relative grid size-10 place-items-center rounded-xl border border-border bg-surface text-muted transition-colors hover:border-border-strong hover:text-text md:size-9"
      >
        <Bell className="size-4" />
        {unread > 0 ? (
          <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-accent px-1 text-center font-mono text-[9px] leading-4 font-semibold text-black">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="fixed inset-x-3 top-16 z-50 sm:absolute sm:inset-x-auto sm:top-11 sm:right-0 sm:w-96">
          <div className="overflow-hidden rounded-2xl border border-border-strong bg-surface shadow-2xl">
            <div className="flex items-center gap-2 border-b border-border px-4 py-3">
              <Bell className="size-4 text-accent" />
              <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-text">
                {t('notifications.title')}
              </h2>
              <button
                type="button"
                onClick={() => markAllMutation.mutate()}
                disabled={unread === 0 || markAllMutation.isPending}
                aria-label={t('notifications.markAllRead')}
                title={t('notifications.markAllRead')}
                className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-text disabled:opacity-40"
              >
                <CheckCheck className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(t('notifications.clearConfirm'))) clearMutation.mutate();
                }}
                disabled={notifications.length === 0 || clearMutation.isPending}
                aria-label={t('notifications.clear')}
                title={t('notifications.clear')}
                className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-40"
              >
                <Trash2 className="size-4" />
              </button>
            </div>

            <div className="max-h-[min(70vh,30rem)] overflow-y-auto">
              {query.isLoading ? (
                <p className="px-4 py-8 text-center text-xs text-muted">
                  {t('notifications.loading')}
                </p>
              ) : query.isError ? (
                <p className="px-4 py-8 text-center text-xs text-danger">
                  {t('notifications.error')}
                </p>
              ) : notifications.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <p className="text-sm font-medium text-text">
                    {t('notifications.emptyTitle')}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    {t('notifications.emptyDescription')}
                  </p>
                </div>
              ) : (
                notifications.map((item) => (
                  <div
                    key={item.id}
                    className={cn(
                      'flex items-start gap-3 border-b border-border/60 px-4 py-3 last:border-b-0',
                      !item.read_at && 'bg-accent/[0.05]',
                    )}
                  >
                    <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-surface-2">
                      <NotificationIcon kind={item.kind} />
                    </span>
                    <button
                      type="button"
                      onClick={() => openItem(item)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <span className="flex items-start gap-2">
                        <span className="min-w-0 flex-1 text-sm font-medium text-text">
                          {item.title}
                        </span>
                        {!item.read_at ? (
                          <span
                            className="mt-1.5 size-2 shrink-0 rounded-full bg-accent"
                            aria-label={t('notifications.unread')}
                          />
                        ) : null}
                      </span>
                      {item.body ? (
                        <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                          {item.body}
                        </span>
                      ) : null}
                      <span className="mt-1 block font-mono text-[10px] text-faint">
                        {formatRelative(item.created_at)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(item.id)}
                      aria-label={t('notifications.deleteAria')}
                      title={t('notifications.deleteAria')}
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-faint transition-colors hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
