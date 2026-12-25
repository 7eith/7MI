import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import type { ReactNode } from 'react';

import { ApiError } from '../lib/api';
import { cn } from '../lib/format';
import { getLanguage, translate } from '../lib/i18n';

export const inputClass =
  'w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-sm text-text outline-none transition-colors placeholder:text-faint focus:border-accent/60 disabled:cursor-not-allowed disabled:opacity-60';

export const selectClass = `${inputClass} appearance-none`;

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-[11px] leading-relaxed text-faint">{hint}</span> : null}
    </label>
  );
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return translate(getLanguage(), 'form.unexpectedError');
}

export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger/10 px-3.5 py-3 text-xs leading-relaxed text-danger"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      <span>{errorMessage(error)}</span>
    </div>
  );
}

export function Notice({
  variant = 'info',
  children,
  className,
}: {
  variant?: 'info' | 'success' | 'error';
  children: ReactNode;
  className?: string;
}) {
  const Icon = variant === 'success' ? CircleCheck : variant === 'error' ? CircleAlert : Info;
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-relaxed',
        variant === 'success' && 'border-success/25 bg-success/10 text-success',
        variant === 'error' && 'border-danger/25 bg-danger/10 text-danger',
        variant === 'info' && 'border-cyan/20 bg-cyan/8 text-cyan',
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export const primaryButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-[#d6c2ff] disabled:cursor-not-allowed disabled:opacity-50';

export const secondaryButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface-2 px-4 py-2.5 text-sm font-medium text-text transition-colors hover:border-accent/50 hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-50';

export const ghostButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-3 hover:text-text disabled:cursor-not-allowed disabled:opacity-50';

export const dangerButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm font-medium text-danger transition-colors hover:bg-danger/20 disabled:cursor-not-allowed disabled:opacity-50';
