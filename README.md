# 7MI

Personal music client (Navidrome/OpenSubsonic) — **React PWA + Tauri 2 + Rust/Axum Core**, monorepo managed with **[moonrepo](https://moonrepo.dev/)**.

> Full design document: [`ARCHITECTURE.md`](./ARCHITECTURE.md)

---

## Status: Phase 0 complete ✅

| Item | Status |
|---|---|
| Rust workspace (`Cargo.toml`) + `sevenmi-core` crate (Axum) | ✅ |
| `GET /api/health` (SQLite check, uptime, version, integration status) | ✅ |
| `GET /api/config` (public metadata, no secrets) | ✅ |
| SQLite + SQLx pool + embedded migrations (`apps/core/migrations`) | ✅ |
| CORS allowlist (PWA dev + Tauri origins) + `tracing` logs + graceful shutdown | ✅ |
| React 19 + TypeScript + Vite + Tailwind v4 SPA | ✅ |
| PWA (manifest, icons, service worker via `vite-plugin-pwa`) | ✅ |
| Dark design tokens + UI shell (sidebar, topbar, foundation status, "2DIN" card) | ✅ |
| Multi-stage Docker (SPA embedded in the Core image) + Caddy reverse proxy | ✅ |
| moonrepo monorepo (`core`, `web`, `infra` projects) + `.prototools` toolchains | ✅ |
| Core tests (`/api/health`, `/api/config`, JSON 404, CORS) | ✅ |

Next step: **Phase 1** — first admin setup, local Argon2id auth, sessions (PWA cookie + Tauri Bearer), admin user CRUD, Navidrome service account, OpenSubsonic proxy, basic player.

---

## Prerequisites

- [proto](https://moonrepo.dev/proto) (toolchain manager) — Node, pnpm, Rust and moon versions are pinned in [`.prototools`](./.prototools).
- Docker (optional, for the containerized stack).

```bash
proto install          # installs pinned versions (node 22.14, pnpm 11.24, rust 1.98, moon 2.4.6)
proto activate bash    # or: eval "$(proto activate bash)" — puts the shims on PATH
```

Quick check:

```bash
moon --version && node --version && pnpm --version && rustc --version
```

---

## Quick start (dev)

```bash
cp .env.example .env
pnpm install                       # web dependencies (or let moon handle it on first run)

# Terminal 1 — Core on http://127.0.0.1:8080
moon run core:dev

# Terminal 2 — Vite on http://localhost:5173 (proxy /api -> 127.0.0.1:8080)
moon run web:dev
```

Open **http://localhost:5173**. The home page shows the status of the Core, SQLite and the PWA.

Test the API without a browser:

```bash
curl http://127.0.0.1:8080/api/health
curl http://127.0.0.1:8080/api/config
```

### Run everything with moon

```bash
moon run core:dev web:dev
```

Both tasks are `persistent`: moon starts them in parallel and stops them on `Ctrl+C`.

---

## Moon tasks

```bash
moon projects                  # list projects (core, web, infra)
moon tasks                     # list all tasks
moon run <project>:<task>      # run a task
```

| Project | Task | Description |
|---|---|---|
| `core` | `dev` | Starts the Axum Core (`cargo run -p sevenmi-core`) |
| `core` | `build` | Builds the Core (debug) |
| `core` | `check` | `cargo check -p sevenmi-core --all-targets` |
| `core` | `test` | Unit + integration tests |
| `core` | `clippy` | Clippy with `-D warnings` |
| `core` | `fmt` / `fmt-check` | `rustfmt` formatting / check |
| `web` | `dev` | Vite server on :5173 with `/api` proxy |
| `web` | `build` | `tsc --noEmit` + Vite/PWA build into `apps/web/dist` |
| `web` | `typecheck` | TypeScript check only |
| `web` | `preview` | Serves the production build on :4173 |
| `infra` | `up` / `down` / `build` / `logs` | Docker Compose (Core + Caddy) |

Full check before committing:

```bash
moon run core:fmt-check core:clippy core:test web:typecheck web:build
```

---

## Docker + reverse proxy (dev)

The Docker stack builds the PWA, copies it into the Core image, and puts **Caddy** in front:

```bash
moon run infra:up          # or: cd docker && docker compose up --build -d
# → http://localhost:8088
moon run infra:logs
moon run infra:down
```

- `docker/Dockerfile`: multi-stage Node → Rust → non-root runtime image (`debian:bookworm-slim`), healthcheck on `/api/health`, SQLite data in the `core-data` volume (`/data`).
- `docker/Caddyfile`: reverse proxy `:80` → `core:8080` (zstd/gzip compression).
- `docker/compose.yaml`: `core` + `caddy` services, host port `8088`.
- Locally without Docker, the dev reverse proxy is handled by **Vite** (`server.proxy['/api']` → `http://127.0.0.1:8080`).

Useful variables for Docker:

```bash
APP_SECRET_KEY=$(openssl rand -base64 32) APP_BASE_URL=http://localhost:8088 moon run infra:up
```

---

## Repository structure

```text
7MI/
├── .moon/
│   ├── workspace.yml          # projects: core, web, infra
│   └── toolchains.yml         # rust, javascript, node, pnpm
├── .prototools                # pinned versions (node, pnpm, moon, rust)
├── .env.example
├── Cargo.toml                 # Rust workspace
├── package.json               # pnpm workspace (root scripts)
├── pnpm-workspace.yaml
├── apps/
│   ├── core/                  # Rust/Axum crate
│   │   ├── Cargo.toml
│   │   ├── moon.yml
│   │   ├── migrations/0001_init.sql
│   │   ├── src/
│   │   │   ├── main.rs        # bootstrap, logs, graceful shutdown
│   │   │   ├── lib.rs         # build_app, CORS, static SPA
│   │   │   ├── config.rs      # env configuration
│   │   │   ├── db.rs          # SQLite pool + migrations
│   │   │   ├── error.rs       # JSON error envelope
│   │   │   ├── state.rs
│   │   │   └── routes/        # health, config, 404
│   │   └── tests/api.rs       # HTTP integration tests
│   └── web/                   # React/Vite PWA
│       ├── moon.yml
│       ├── public/            # favicon + PWA icons 192/512
│       ├── src/
│       │   ├── App.tsx
│       │   ├── components/    # Sidebar, Topbar, HomeView
│       │   ├── lib/api.ts
│       │   └── index.css      # Tailwind v4 tokens + base
│       └── vite.config.ts     # React, Tailwind, VitePWA, /api proxy
├── docker/                    # Dockerfile, compose.yaml, Caddyfile, moon.yml
├── ARCHITECTURE.md
└── README.md
```

---

## API (Phase 0)

### `GET /api/health`

```json
{
  "status": "ok",
  "service": "7mi-core",
  "version": "0.1.0",
  "uptime_seconds": 12,
  "timestamp": 1798161307,
  "checks": {
    "database": "ok",
    "navidrome": "not_configured",
    "lidarr": "not_configured"
  }
}
```

- `503` + `status: "degraded"` if SQLite does not respond.
- `navidrome`/`lidarr` become `configured` when `NAVIDROME_URL`/`LIDARR_URL` are set (the real ping arrives in Phase 1/4).

### `GET /api/config`

```json
{
  "name": "7MI",
  "version": "0.1.0",
  "api_version": "v1",
  "environment": "development",
  "phase": 0,
  "features": {
    "auth": "local",
    "multi_user": true,
    "pwa": true,
    "tauri": true,
    "library_backend": "navidrome_service_account"
  }
}
```

### Errors

```json
{ "error": { "code": "not_found", "message": "Route not found", "details": null } }
```

---

## Configuration

See [`.env.example`](./.env.example). Main variables:

| Variable | Default | Purpose |
|---|---|---|
| `APP_ENV` | `development` | `development` / `production` |
| `APP_BIND` | `127.0.0.1:8080` | Core listen address |
| `APP_BASE_URL` | `http://localhost:8080` | Public URL |
| `APP_DATABASE_URL` | `sqlite://data/7mi.db` | SQLite (parent directory created automatically) |
| `APP_SECRET_KEY` | — | Base64 32-byte key (warning in Phase 0, required in Phase 1) |
| `APP_ALLOWED_ORIGINS` | `http://localhost:5173,tauri://localhost,http://tauri.localhost` | CORS allowlist |
| `WEB_DIST_DIR` | — | When set, the Core serves the SPA (fallback `index.html`) |
| `NAVIDROME_URL` / `LIDARR_URL` | — | Optional in Phase 0 (`configured` status in `/api/health`) |
| `VITE_API_BASE_URL` | empty | Web API base URL (empty = same origin / Vite proxy) |

---

## Design tokens & UI shell

- Tailwind v4 tokens in [`apps/web/src/index.css`](./apps/web/src/index.css): background `#090b0d`, surfaces `#111418`/`#171b20`, amber `#ffb020` + cyan `#45d6c9` accents, **Inter Variable** and **JetBrains Mono Variable** fonts bundled via `@fontsource-variable` (same rendering in PWA/Tauri).
- Responsive UI shell: sidebar (navigation locked to "Soon" for upcoming screens), topbar with placeholder search, live Core status indicator (15 s polling), refresh button, "Phase 0" hero, foundation status card, "next step" card, config card, "Get started" block.
- The "Head unit" card is a preview of the future **Pioneer 2DIN** mode. Selected references: [adainstarks/PioneerVFD](https://github.com/adainstarks/PioneerVFD) (theme/faceplate, MIT) and [youxufkhan/carozerra](https://github.com/youxufkhan/carozerra) (`.lkd` decoder + clips, MIT); detailed integration in `ARCHITECTURE.md` §7.5 (Phase 3).

---

## Notes / known limitations (Phase 0)

- **Docker**: `Dockerfile` and `compose.yaml` are provided but could not be run in the WSL development environment (Docker Desktop integration disabled). Validate on a machine with Docker.
- The Core binary only serves the SPA when `WEB_DIST_DIR` points to `apps/web/dist` (or `/app/web` in the Docker image). Otherwise `/` returns a JSON 404.
- PWA mode and the service worker are disabled in the Vite dev server (`devOptions.enabled: false`) and generated at build time.
- No secrets are used yet: the `APP_SECRET_KEY` warning is intentional in Phase 0.
