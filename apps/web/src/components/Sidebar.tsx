import {
  Disc3,
  Home,
  Library,
  ListMusic,
  Search,
  Settings,
  Shield,
  Sparkles,
} from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';

interface NavItem {
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  active?: boolean;
  badge?: string;
}

const primaryNav: NavItem[] = [
  { label: 'Accueil', icon: Home, active: true },
  { label: 'Recherche', icon: Search, badge: 'Soon' },
  { label: 'Bibliothèque', icon: Library, badge: 'Soon' },
  { label: 'File d’attente', icon: ListMusic, badge: 'Soon' },
];

const secondaryNav: NavItem[] = [
  { label: 'Admin', icon: Shield, badge: 'Phase 1' },
  { label: 'Réglages', icon: Settings, badge: 'Soon' },
];

function NavRow({ label, icon: Icon, active, badge }: NavItem) {
  return (
    <button
      type="button"
      disabled={!active}
      className={[
        'group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors',
        active
          ? 'bg-surface-2 text-text ring-1 ring-border'
          : 'cursor-default text-muted/80 hover:bg-surface-2/60 hover:text-muted',
      ].join(' ')}
    >
      <Icon
        className={[
          'size-[18px] shrink-0',
          active ? 'text-accent' : 'text-faint group-hover:text-muted',
        ].join(' ')}
        strokeWidth={1.8}
      />
      <span className="flex-1 truncate font-medium">{label}</span>
      {badge ? (
        <span className="rounded-md bg-surface-3 px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-faint">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-surface/60 px-4 py-5 md:flex">
      <div className="flex items-center gap-3 px-2">
        <div className="grid size-10 place-items-center rounded-xl border border-border-strong bg-bg">
          <span className="font-mono text-lg font-bold text-accent">7</span>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold tracking-tight">7MI</p>
          <p className="truncate text-xs text-faint">Musique personnelle</p>
        </div>
      </div>

      <div className="mt-8 px-2 font-mono text-[10px] uppercase tracking-[0.18em] text-faint">
        Écouter
      </div>
      <nav className="mt-2 flex flex-col gap-1">
        {primaryNav.map((item) => (
          <NavRow key={item.label} {...item} />
        ))}
      </nav>

      <div className="mt-7 px-2 font-mono text-[10px] uppercase tracking-[0.18em] text-faint">
        Système
      </div>
      <nav className="mt-2 flex flex-col gap-1">
        {secondaryNav.map((item) => (
          <NavRow key={item.label} {...item} />
        ))}
      </nav>

      <div className="mt-auto rounded-2xl border border-border bg-bg/70 p-4">
        <div className="flex items-center gap-2 text-xs font-medium text-muted">
          <Sparkles className="size-3.5 text-accent" />
          Feuille de route
        </div>
        <p className="mt-2 text-xs leading-relaxed text-faint">
          Phase 0 terminée. Prochaine étape : authentification locale et compte de service
          Navidrome.
        </p>
        <div className="mt-3 flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-faint">
          <Disc3 className="size-3.5" />
          v0.1.0 · phase 0
        </div>
      </div>
    </aside>
  );
}
