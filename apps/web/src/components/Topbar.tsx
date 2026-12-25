import { RefreshCw, Search, Wifi, WifiOff } from 'lucide-react';

interface TopbarProps {
  healthOk: boolean;
  loading: boolean;
  error: boolean;
  onRefresh: () => void;
}

export function Topbar({ healthOk, loading, error, onRefresh }: TopbarProps) {
  const label = error ? 'Core hors ligne' : healthOk ? 'Core en ligne' : 'Vérification…';

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-bg/90 px-4 backdrop-blur-sm md:px-8">
      <div className="flex items-center gap-2 md:hidden">
        <div className="grid size-8 place-items-center rounded-lg border border-border-strong bg-surface">
          <span className="font-mono text-sm font-bold text-accent">7</span>
        </div>
      </div>

      <div className="hidden min-w-0 flex-1 items-center gap-3 sm:flex">
        <div className="flex h-9 w-full max-w-md items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm text-faint">
          <Search className="size-4 shrink-0" />
          <span className="truncate">Rechercher…</span>
          <kbd className="ml-auto hidden rounded-md border border-border-strong bg-bg px-1.5 py-0.5 font-mono text-[10px] text-faint sm:inline">
            ⌘K
          </kbd>
        </div>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <span
          className={[
            'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-[11px] tracking-wide',
            error
              ? 'border-danger/30 bg-danger/10 text-danger'
              : healthOk
                ? 'border-success/25 bg-success/10 text-success'
                : 'border-border bg-surface text-muted',
          ].join(' ')}
        >
          {error ? <WifiOff className="size-3.5" /> : <Wifi className="size-3.5" />}
          {label}
        </span>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Rafraîchir l’état du Core"
          className="grid size-9 place-items-center rounded-xl border border-border bg-surface text-muted transition-colors hover:border-border-strong hover:text-text disabled:opacity-50"
        >
          <RefreshCw className={['size-4', loading ? 'animate-spin' : ''].join(' ')} />
        </button>
      </div>
    </header>
  );
}
