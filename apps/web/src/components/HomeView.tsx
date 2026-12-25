import {
  CheckCircle2,
  CircleAlert,
  Cloud,
  FileText,
  Layers,
  Radio,
  Server,
  Smartphone,
  Terminal,
} from 'lucide-react';
import type { ReactNode } from 'react';

import type { HealthResponse, PublicConfig } from '../lib/api';

interface HomeViewProps {
  health?: HealthResponse;
  config?: PublicConfig;
  error: boolean;
  loading: boolean;
}

interface StatusRowProps {
  label: string;
  value: string;
  detail: string;
  ok: boolean;
}

function StatusRow({ label, value, detail, ok }: StatusRowProps) {
  return (
    <li className="flex items-start gap-3 py-3">
      {ok ? (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
      ) : (
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-accent" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="text-sm font-medium text-text">{label}</span>
          <span className="font-mono text-[11px] text-faint">{value}</span>
        </div>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">{detail}</p>
      </div>
    </li>
  );
}

function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-lg border border-border-strong bg-surface-3 px-2.5 py-1 font-mono text-[11px] text-muted">
      {children}
    </span>
  );
}

export function HomeView({ health, config, error, loading }: HomeViewProps) {
  const dbOk = health?.checks.database === 'ok';
  const coreOk = Boolean(health && health.status === 'ok');
  const healthLabel = error ? 'hors ligne' : loading && !health ? 'vérification…' : coreOk ? 'ok' : 'dégradé';

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="overflow-hidden rounded-card border border-border bg-surface">
        <div className="grid gap-8 p-6 md:grid-cols-[1.35fr_1fr] md:p-8">
          <div className="flex flex-col justify-center">
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3 py-1 font-mono text-[11px] tracking-wide text-accent">
              <Radio className="size-3.5" />
              PHASE 0 · SOCLE OPÉRATIONNEL
            </div>

            <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight text-text md:text-4xl">
              Le socle de <span className="text-accent">7MI</span> est en place.
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted md:text-[15px]">
              Core Rust/Axum, base SQLite migrée, PWA React installable et monorepo piloté par
              moon. Le terrain de jeu est prêt pour l’authentification et Navidrome.
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              <Pill>Rust · Axum</Pill>
              <Pill>React 19 · Vite</Pill>
              <Pill>SQLite · SQLx</Pill>
              <Pill>PWA</Pill>
              <Pill>moonrepo</Pill>
            </div>
          </div>

          {/* Mock 2DIN display */}
          <div className="relative flex items-center justify-center rounded-2xl border border-border-strong bg-bg p-4">
            <div className="bg-grid w-full rounded-xl border border-border bg-surface/80 p-4">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-faint">
                <span>7MI · Head unit</span>
                <span className="text-accent">standby</span>
              </div>
              <div className="mt-5 flex items-center gap-4">
                <div className="grid size-20 shrink-0 place-items-center rounded-xl border border-border-strong bg-surface-2">
                  <span className="font-mono text-3xl font-bold text-accent">7</span>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-lg font-semibold tracking-tight">Aucune source</p>
                  <p className="mt-1 text-xs text-muted">Navidrome arrive en Phase 1.</p>
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
                    <div className="h-full w-1/3 rounded-full bg-accent" />
                  </div>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-4 gap-2">
                {['SRC', 'NAV', 'PWA', 'CORE'].map((label, index) => (
                  <div
                    key={label}
                    className={[
                      'rounded-lg border px-2 py-2 text-center font-mono text-[10px] tracking-wider',
                      index === 3
                        ? 'border-success/25 bg-success/10 text-success'
                        : 'border-border bg-surface-2 text-faint',
                    ].join(' ')}
                  >
                    {label}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Status + next */}
      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <section className="rounded-card border border-border bg-surface p-5 md:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight">État du socle</h2>
              <p className="mt-1 text-xs text-muted">Vérifié en direct auprès du Core.</p>
            </div>
            <span
              className={[
                'rounded-full border px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider',
                error
                  ? 'border-danger/30 bg-danger/10 text-danger'
                  : coreOk
                    ? 'border-success/25 bg-success/10 text-success'
                    : 'border-border bg-surface-2 text-muted',
              ].join(' ')}
            >
              {healthLabel}
            </span>
          </div>

          {error ? (
            <div className="mt-5 rounded-xl border border-danger/25 bg-danger/8 p-4 text-sm text-danger">
              Impossible de joindre le Core. Lance-le avec{' '}
              <code className="font-mono text-xs">moon run core:dev</code> puis rafraîchis.
            </div>
          ) : null}

          <ul className="mt-3 divide-y divide-border">
            <StatusRow
              label="Core Rust/Axum"
              value={health ? `v${health.version}` : '—'}
              detail="API HTTP, CORS Tauri/PWA, logs structurés, arrêt propre."
              ok={!error && coreOk}
            />
            <StatusRow
              label="Base SQLite"
              value={health?.checks.database ?? '—'}
              detail="Pool SQLx + migrations embarquées, dossier de données créé automatiquement."
              ok={dbOk}
            />
            <StatusRow
              label="SPA React + PWA"
              value="prête"
              detail="Shell sombre, design tokens, manifest et service worker générés au build."
              ok
            />
            <StatusRow
              label="Monorepo moonrepo"
              value="core · web · infra"
              detail="Tâches build/dev/test/check unifiées, toolchains épinglées via .prototools."
              ok
            />
            <StatusRow
              label="Intégrations"
              value={`navidrome: ${health?.checks.navidrome ?? '—'} · lidarr: ${health?.checks.lidarr ?? '—'}`}
              detail="Non configurées en Phase 0 : elles seront branchées en Phase 1 et Phase 4."
              ok={false}
            />
          </ul>
        </section>

        <div className="space-y-6">
          <section className="rounded-card border border-border bg-surface p-5 md:p-6">
            <h2 className="text-base font-semibold tracking-tight">Prochaine étape</h2>
            <p className="mt-1 text-xs text-muted">Phase 1 — MVP musique multi-utilisateurs.</p>

            <ol className="mt-4 space-y-3">
              {[
                ['Setup & auth locale', 'Argon2id, sessions, cookie PWA + Bearer Tauri'],
                ['Compte de service Navidrome', 'Proxy OpenSubsonic, streaming Range'],
                ['Admin intégré', 'Utilisateurs, rôles, quotas, sessions'],
                ['Player de base', 'File, favoris, pochettes, recherche'],
              ].map(([title, detail], index) => (
                <li key={title} className="flex gap-3">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-md bg-surface-3 font-mono text-[10px] text-accent">
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-sm font-medium">{title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">{detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="rounded-card border border-border bg-surface p-5 md:p-6">
            <h2 className="text-base font-semibold tracking-tight">Configuration publique</h2>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div>
                <dt className="text-faint">Version</dt>
                <dd className="mt-0.5 font-mono text-text">{config?.version ?? health?.version ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-faint">API</dt>
                <dd className="mt-0.5 font-mono text-text">{config?.api_version ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-faint">Environnement</dt>
                <dd className="mt-0.5 font-mono text-text">{config?.environment ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-faint">Phase</dt>
                <dd className="mt-0.5 font-mono text-text">{config ? `0${config.phase}` : '—'}</dd>
              </div>
              <div>
                <dt className="text-faint">Auth</dt>
                <dd className="mt-0.5 font-mono text-text">{config?.features.auth ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-faint">Multi-utilisateurs</dt>
                <dd className="mt-0.5 font-mono text-text">
                  {config ? (config.features.multi_user ? 'oui' : 'non') : '—'}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      {/* Quick start */}
      <section className="rounded-card border border-border bg-surface p-5 md:p-6">
        <div className="flex items-center gap-2">
          <Terminal className="size-4 text-accent" />
          <h2 className="text-base font-semibold tracking-tight">Démarrer</h2>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {[
            {
              icon: Server,
              title: 'Core',
              command: 'moon run core:dev',
              detail: 'Axum sur 127.0.0.1:8080, SQLite dans data/.',
            },
            {
              icon: Cloud,
              title: 'Web',
              command: 'moon run web:dev',
              detail: 'Vite sur :5173, proxy /api vers le Core.',
            },
            {
              icon: Layers,
              title: 'Tout vérifier',
              command: 'moon run core:check web:typecheck',
              detail: 'Compilation, tests et typecheck.',
            },
          ].map(({ icon: Icon, title, command, detail }) => (
            <div key={title} className="rounded-xl border border-border bg-bg/60 p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-muted">
                <Icon className="size-3.5 text-accent" />
                {title}
              </div>
              <code className="mt-3 block overflow-x-auto rounded-lg border border-border bg-surface-2 px-3 py-2 font-mono text-[11px] text-text">
                {command}
              </code>
              <p className="mt-2 text-xs leading-relaxed text-faint">{detail}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-faint">
          <Smartphone className="size-3.5" />
          Tauri (SPA embarquée) et le thème 2DIN arrivent plus tard.
          <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[11px] text-muted">
            <FileText className="size-3.5 text-accent" />
            ARCHITECTURE.md
          </span>
        </div>
      </section>
    </div>
  );
}
