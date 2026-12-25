import { CircleAlert, Inbox, Loader2, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

import { ApiError } from '../lib/api';
import { cn } from '../lib/format';
import { useI18n } from '../lib/i18n';

export function LoadingBlock({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-center gap-3 rounded-card border border-border bg-surface py-12 text-sm text-muted">
      <Loader2 className="size-4 animate-spin text-accent" />
      {label ?? t('common.loading')}
    </div>
  );
}

export function ErrorBlock({
  error,
  onRetry,
  compact = false,
}: {
  error: unknown;
  onRetry?: () => void;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const isNavidromeMissing = error instanceof ApiError && error.code === 'navidrome_not_configured';
  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : t('feedback.unknownError');

  return (
    <div
      className={cn(
        'rounded-card border border-danger/25 bg-danger/8 text-sm text-danger',
        compact ? 'p-4' : 'p-5',
      )}
    >
      <div className="flex items-start gap-3">
        <CircleAlert className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0 flex-1">
          {isNavidromeMissing ? (
            <>
              <p className="font-medium text-text">{t('feedback.navidromeMissingTitle')}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {t('feedback.navidromeMissingText')}
              </p>
            </>
          ) : (
            <>
              <p className="font-medium text-text">{t('feedback.loadFailed')}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">{message}</p>
            </>
          )}
        </div>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border-strong bg-surface-2 px-2.5 py-1.5 text-xs text-text transition-colors hover:border-accent/50"
          >
            <RefreshCw className="size-3.5" />
            {t('common.retry')}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function EmptyBlock({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-card border border-dashed border-border-strong bg-surface/60 px-4 py-10 text-center">
      <div className="grid size-10 place-items-center rounded-xl border border-border bg-surface-2 text-faint">
        {icon ?? <Inbox className="size-5" />}
      </div>
      <p className="text-sm font-medium text-text">{title}</p>
      {description ? <p className="max-w-md text-xs text-muted">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">{eyebrow}</p>
        ) : null}
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-text md:text-3xl">
          {title}
        </h1>
        {subtitle ? <p className="mt-1.5 max-w-2xl text-sm text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
