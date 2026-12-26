# 7MI

Personal music client (**Navidrome / OpenSubsonic**) — **React PWA + Tauri 2 + Rust/Axum Core**, monorepo managed with **[Titon](https://titon.dev/)** (Moon + Proto).

> Full design document: [`ARCHITECTURE.md`](./ARCHITECTURE.md)

---

## Status: Phase 5 complete ✅ — Comfort and full offline

Phases 1 (multi-user MVP + admin), 2 (listening quality), 3 (Spotify-like + 2DIN Pioneer theme) and 4 (music requests) are complete; Phase 5 adds comfort, offline support, import and in-app notifications. Devices / remote control and the optional per-user "Navidrome link" mode were deferred to later by decision on 2026-12-26.

| Phase 5 item | Status |
|---|---|
| **Full offline**: library GET responses cached per user in IndexedDB; cached config/user let the Tauri embedded SPA boot offline; **Downloads** tab + download button store track blobs locally and the player plays them as `blob:` URLs; favorites/ratings/scrobbles made offline are queued and replayed when Core is reachable; logout/401 purges all local data | ✅ |
| **Devices / remote control**: deferred to a later phase (rolled back by decision on 2026-12-26; design kept in `ARCHITECTURE.md` §6.14) | ⏭️ |
| **Staging/beets import**: Admin → Import tab (drag & drop upload, watch folder scan, job queue, retry/delete), `STAGING_DIR` uploads + `inbox/`, audio signature verification, optional beets (`BEETS_BINARY`/`BEETS_CONFIG`), atomic move into `MUSIC_DIR`, Navidrome scan, audit + notifications | ✅ |
| **In-app notification center**: bell + unread badge + panel; notifications for request lifecycle (approval, download, available, failed, declined, cancelled), followed-artist releases (deduplicated, periodic worker) and import results; per-user read/delete/clear | ✅ |
| **Notifications/updates scope**: native/push notifications and the Tauri updater were deferred by decision on 2026-12-26 | ⏭️ |
| **Mobile/touch + WebKitGTK**: safe-area padding, ≥ 44 px touch controls, touch-action polish; CI job `desktop-linux` compiles the Tauri crate against WebKitGTK 4.1; manual checklist in [`docs/webkitgtk-checklist.md`](./docs/webkitgtk-checklist.md) | ✅ |
| **Navidrome link**: optional per-user mode deferred | ⏭️ |
| Core tests: **80 passing** (unit tests + integration suites for Phases 1 to 5) | ✅ |

### Phase 4 — Music requests ✅

| Phase 4 item | Status |
|---|---|
| **Remote search**: the search page also lists albums, EPs and singles missing from the library (via Lidarr's metadata proxy when configured, MusicBrainz otherwise), with high-resolution covers (Cover Art Archive 1200 px, iTunes/Deezer fallback) proxied by the Core | ✅ |
| **Listen / Request** on search results and followed-artist releases, in both themes, with live status and download progress on `/requests` | ✅ |
| **Lidarr bridge**: a background worker adds the artist and album, starts the search, follows the queue, triggers the Navidrome scan and marks the album available once the library returns it | ✅ |
| **Rules, set in Administration → Requests**: optional admin approval, admin-only mode, quota counted on requests in progress, per 24 h or per 7 days (the number is set per account). One job per album, shared by everyone who asked for it | ✅ |
| **Admin queue**: approve, decline, retry, cancel, error details, Lidarr connection test, quality/metadata profile and music folder | ✅ |

Phase 4 was tested against a simulated Lidarr built from its public API and source code, not yet against a real server.

| Phase 3 item | Status |
|---|---|
| Local history → per-user **Daily Mixes** (3–6 genre/artist buckets), **Discover Weekly** (unplayed/least-played, taste affinity), **Daylist** (time-of-day genres) and **Radio** (similar songs), deterministic per user/date and persisted in `mixes` | ✅ |
| **FTS5 search** (`search_fts` + `search_items` metadata index) with typo-tolerant fallback and filters `artist:`, `album:`, `title:`, `genre:`, `year:` (exact/range/operators), `format:`, `kind:`, `is:liked`; `search3` fallback while the index is empty; admin reindex endpoint + UI button | ✅ |
| **Followed artists** (`followed_artists` per user) with follow/unfollow on artist pages and a home section merging local Navidrome albums with **MusicBrainz** release-groups (1 req/s limiter, long-lived disk cache served stale while refreshed in the background, missing releases flagged `available=false`) | ✅ |
| **2DIN theme**: the original `adainstarks/PioneerVFD` v5.4.0 engine and stylesheet (MIT), driven by the 7MI player: faceplate, 15 tints, LCD/VFD fonts, `FULL`/`ECO`, `DIM`, `ATT`, `PULSE`, OEL clips, lyrics page. Settings follow the account. Loaded only when the theme is active; windows under 760×520 keep the mobile layout in Pioneer colors | ✅ |
| **Pioneer animations** from `youxufkhan/carozerra` (MIT): TypeScript `.lkd` decoder (`zLKD → gzip → tar → BMP`), 256×64 `OelDisplay` canvas at ~16.7 fps, nearest-neighbor + scanlines, pause on reduced motion/offscreen/ECO, `PULSE` via Web Audio `AnalyserNode`, 5 lightweight clips loaded on demand (active + neighbor) and cached in IndexedDB/service worker, `THIRD-PARTY-NOTICES.md` | ✅ |
| **Car mode** (`/car`): standalone full-screen faceplate, large touch controls (≥ 48 px), landscape 800×480/1024×600, presets, seek, volume, clock, network/quality indicators, OEL clip cycling | ✅ |
| **Performance + bundle budget**: lazy-loaded screens, player progress split into a dedicated context (list ticks no longer re-render lists), analyser node in the existing Web Audio graph, lazy/async artwork, `content-visibility` rows, gzip budget script (`pnpm --filter @7mi/web budget`) | ✅ |
| Core tests: **72 passing** at the end of Phase 4 | ✅ |

---

---

## Prerequisites

- [Proto](https://titon.dev/proto/docs) ≥ 0.65 (toolchain manager) — Node, pnpm, Rust, Moon and Proto versions are pinned in [`.prototools`](./.prototools) and locked in [`.protolock`](./.protolock).
- Docker (optional, for the containerized stack).
- A reachable **Navidrome** server with a dedicated service account for music features (auth, admin and UI still work without it; music endpoints return `navidrome_not_configured`).

```bash
proto trust            # une fois par clone : applique le pin de Proto dans .prototools
proto install          # installe les versions épinglées (node 22.14, pnpm 11.24, rust 1.98, moon 2.6.10, proto 0.65.2)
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
# APP_SECRET_KEY (required): base64 of 32 random bytes
sed -i "s|^APP_SECRET_KEY=$|APP_SECRET_KEY=$(openssl rand -base64 32)|" .env
# APP_SETUP_TOKEN (needed once for the first admin): random hex secret
sed -i "s|^APP_SETUP_TOKEN=$|APP_SETUP_TOKEN=$(openssl rand -hex 24)|" .env

pnpm install                       # web dependencies (or let moon handle it on first run)
```

Edit `.env` for Navidrome:

```dotenv
NAVIDROME_URL=http://localhost:4533
NAVIDROME_SERVICE_USERNAME=7mi-service
NAVIDROME_SERVICE_PASSWORD=<password of the dedicated Navidrome account>
```

Create a **dedicated Navidrome account** (e.g. `7mi-service`) with access to the whole library. Make it a Navidrome admin if you want the admin console's "Scan Navidrome" button to work. On first boot, the Core derives the Subsonic token (`md5(password + salt)`), checks it with `ping`, encrypts it with `APP_SECRET_KEY` and stores it in `service_accounts`; the plaintext `NAVIDROME_SERVICE_PASSWORD` can then be removed from `.env`. If the password is absent, the Core falls back to the stored encrypted credentials.

Start both processes:

```bash
# Terminal 1 — Core on http://127.0.0.1:8080
moon run core:dev

# Terminal 2 — Vite on http://localhost:5173 (proxy /api -> 127.0.0.1:8080)
moon run web:dev
```

Open **http://localhost:5173**:

1. **First launch** (`setup_required: true`) → the setup screen asks for the `APP_SETUP_TOKEN`, a username, display name and password. This creates the first administrator **once**; the endpoint is then disabled.
2. **Login** with that account. The PWA receives an `HttpOnly`, `SameSite=Lax` `sid` cookie (session TTL `APP_SESSION_TTL_DAYS`, 30 days by default).
3. The admin can open **Administration** (`/admin`) to create member accounts. Accounts created without a password get a one-time generated temporary password; users with `must_change_password` are forced through the password screen before accessing music.

### Run everything with moon

```bash
moon run core:dev web:dev
```

Both tasks are `persistent`: moon starts them in parallel and stops them on `Ctrl+C`.

### Desktop app (Tauri)

```bash
pnpm desktop                 # Core + desktop: loading screen while the Core starts
# ou séparément :
moon run core:dev            # terminal 1
moon run desktop:dev         # terminal 2
```

Build du bundle desktop : `moon run desktop:build`.

### API smoke test with curl

```bash
curl http://127.0.0.1:8080/api/health
curl http://127.0.0.1:8080/api/config

# Bootstrap the first admin (replace values; token comes from APP_SETUP_TOKEN)
curl -X POST http://127.0.0.1:8080/api/setup \
  -H 'Content-Type: application/json' \
  -d '{"setup_token":"<token>","username":"admin","display_name":"Admin","password":"change-me-please"}'

# Login and keep the cookie jar for subsequent calls
curl -c cookies.txt -X POST http://127.0.0.1:8080/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"change-me-please"}'
curl -b cookies.txt http://127.0.0.1:8080/api/auth/me
curl -b cookies.txt http://127.0.0.1:8080/api/home
```

---

## Moon tasks

```bash
moon projects                  # list projects (root, core, web, infra)
moon tasks                     # list all tasks
moon run <project>:<task>      # run a task (cached when inputs are unchanged)
```

| Project | Task | Description |
|---|---|---|
| `root` | `check` | Full verification: `core:fmt-check`, `core:clippy`, `core:test`, `web:typecheck`, `web:build` |
| `core` | `dev` | Starts the Axum Core (`cargo run -p sevenmi-core`) |
| `core` | `build` | Builds the Core (debug) and caches the binary as output |
| `core` | `check` | `cargo check -p sevenmi-core --all-targets` |
| `core` | `test` | Unit + integration tests (auth, admin, isolation, mock Navidrome) |
| `core` | `clippy` | Clippy with `-D warnings` |
| `core` | `fmt` / `fmt-check` | `rustfmt` formatting / check |
| `web` | `dev` | Vite server on :5173 with `/api` proxy (inherited from `.moon/tasks/node.yml`) |
| `web` | `build` | `tsc --noEmit` + Vite/PWA build into `apps/web/dist` (cached output) |
| `web` | `typecheck` | TypeScript check only |
| `web` | `preview` | Serves the production build on :4173 |
| `infra` | `up` / `down` / `build` / `logs` | Docker Compose (Core + Caddy) |

Full check before committing:

```bash
moon run root:check
```

Tasks are cached by Moon based on their declared inputs/outputs; pass `--force` to bypass the cache. In CI (`.github/workflows/ci.yml`), `moon ci` runs only the tasks affected by the changes.

---

## Docker + reverse proxy (dev)

The Docker stack builds the PWA, copies it into the Core image, and puts **Caddy** in front:

```bash
export APP_SECRET_KEY="$(openssl rand -base64 32)"
export APP_SETUP_TOKEN="$(openssl rand -hex 24)"
export NAVIDROME_URL=http://host.docker.internal:4533   # adapt to your Navidrome
export NAVIDROME_SERVICE_PASSWORD=...

moon run infra:up          # or: cd docker && docker compose up --build -d
# → http://localhost:8088
moon run infra:logs
moon run infra:down
```

- `docker/Dockerfile`: multi-stage Node → Rust → non-root runtime image (`debian:bookworm-slim`), healthcheck on `/api/health`. SQLite data lives in the `core-data` volume (`/data/7mi.db`) and the artwork/lyrics cache in `/data/cache` (`APP_CACHE_DIR`).
- `docker/Caddyfile`: reverse proxy `:80` → `core:8080`. `/api/stream/*` is proxied **without compression and with `flush_interval -1`** (immediate flush, Range support preserved).
- `docker/compose.yaml`: `core` + `caddy` services, host port `8088`. `APP_SECURE_COOKIES` defaults to `true`; keep it for HTTPS, or set `APP_SECURE_COOKIES=false` for plain-HTTP LAN testing.
- Locally without Docker, the dev reverse proxy is handled by **Vite** (`server.proxy['/api']` → `http://127.0.0.1:8080`).

> Docker Desktop integration is disabled in the original WSL dev environment, so the image build has not been executed there; validate it on a Docker host.

---

## Features (PWA)

- **Auth & onboarding** — first-admin setup, login, forced password change, logout with full local state purge (player, TanStack Query cache, Cache Storage).
- **Home** — greeting, daily mixes / Discover Weekly / daylist / radio cards, followed-artist releases (local + MusicBrainz), recently played tracks, recently added albums, frequently played albums, favorites shortcut.
- **Search** — debounced local search: FTS5 index with typo tolerance and filters (`artist:`, `album:`, `year:`, `format:flac`, `kind:`, `is:liked`), quick filter chips, grouped artists / albums / tracks; falls back to `search3` while the index is empty. Admin can reindex from System. Albums missing from the library are listed below the local results and can be requested.
- **Requests** — `/requests`: albums you asked for, status, download progress, quota, cancel and retry.
- **Library** — Albums (sort + pagination), Artists (client-side filter), Genres.
- **Album / Artist pages** — artwork, metadata, favorite + 0–5 rating, follow/unfollow artist, play album / shuffle, track list with per-track actions.
- **Car mode** — standalone `/car` 2DIN faceplate: chrome panel, OEL clip display, tinted LCD metadata, presets, seek, volume, ATT/DIM/LST/PULSE/OEL/FULL-ECO controls, clock/network/quality indicators.
- **Favorites** — tracks, albums and artists with filters and "play tracks".
- **Playlists** — create, edit name/description, delete, play/shuffle, add/remove tracks, reorder (up/down), add-to-playlist popover from any track row or player bar.
- **Queue** — jump to track, remove from queue, clear queue.
- **Player** — persistent bottom bar (desktop + mobile), play/pause, previous/next, seek, volume, current track link, favorite/add-to-playlist, lyrics button. Dual decks with gapless handoff/crossfade, ReplayGain, 10-band EQ, Media Session, keyboard shortcuts and scrobbling (`now playing` + `min(duration × 0.5, 240 s)`).
- **Lyrics** — modal panel with synced auto-scroll, click-to-seek, unsynced fallback, source badge (Navidrome/LRCLIB), cached by the service worker.
- **PWA offline** — service worker caches app shell, artwork (500 entries / 30 days), lyrics (200 / 7 days) and preloads the next 3 tracks into a Range-aware audio cache (12 / 24 h); logout purges user caches while keeping the app-shell precache. Library API responses are cached per user in IndexedDB; explicit downloads (Library → Downloads or the download button on tracks) store full audio blobs per user and play via `blob:` URLs; favorites, ratings and scrobbles issued offline are queued and replayed automatically when Core is reachable; an offline banner shows pending changes and a manual "Sync now" action.
- **Notifications** — bell with unread count in the top bar: request lifecycle (pending approval for admins, approved, downloading, available, failed, declined, cancelled), new releases from followed artists (deduplicated, checked periodically) and import results; mark read, mark all read, delete/clear.
- **Admin import** — Admin → Import: drag & drop or select audio files (streamed upload with size limit), watch folder `STAGING_DIR/inbox`, retry/delete jobs, staging/music/beets configuration summary; files are verified (extension + magic signature), processed by beets when `BEETS_BINARY` is set, otherwise atomically moved to `MUSIC_DIR/7MI Import/`, then a Navidrome scan is triggered.
- **Offline-ready Tauri shell** — cached `/api/config` and user profile let the embedded SPA open without Core; downloads, library cache and queued mutations work the same as in the PWA (IndexedDB); WebKitGTK build checked in GitHub Actions and manual checklist in `docs/webkitgtk-checklist.md`.
- **Account** — profile, role, last login, recent listening history, change password, logout.
- **Settings** — playback quality (`original`, `320`, `192`, `128` kbps), automatic scrobbling, crossfade, ReplayGain, 10-band EQ, language, and the **2DIN appearance panel** (Studio/Pioneer theme, 15 tints, OEL clip, FULL/ECO, PULSE, animations, DIM), stored per user in `user_preferences`.
- **Admin** (role `admin` only, server-enforced via `AdminUser`) — Users (search/filter, create with generated password, edit, reset password, revoke sessions, activate/deactivate, soft delete), Requests, Import (upload/watch folder/jobs/retry/delete), Sessions, System (health checks, stats, cache clear, Navidrome scan, read-only masked config), Audit log with pagination.
- **PWA** — manifest, icons 192/512, generated service worker (`vite-plugin-pwa`), dark amber theme, responsive mobile drawer + bottom player.

---

## Repository structure

```text
7MI/
├── .moon/
│   ├── workspace.yml          # projects: root, core, web, infra + VCS GitHub
│   ├── toolchains.yml         # javascript (pnpm), node, pnpm, rust
│   └── tasks/
│       └── node.yml           # tâches web héritées (dev, build, typecheck, preview)
├── .prototools                # versions pinned (node, pnpm, moon, rust, proto)
├── .protolock                 # lockfile Proto (versions + checksums vérifiés)
├── .github/workflows/ci.yml   # CI GitHub Actions (moon ci)
├── renovate.json              # Renovate : config recommandée + preset Titon/Moon
├── moon.yml                   # projet racine : tâche root:check
├── .env.example
├── Cargo.toml                 # Rust workspace
├── package.json               # pnpm workspace (root scripts)
├── pnpm-workspace.yaml
├── apps/
│   ├── core/                  # Rust/Axum crate
│   │   ├── Cargo.toml
│   │   ├── moon.yml
│   │   ├── migrations/
│   │   │   ├── 0001_init.sql
│   │   │   ├── 0002_phase1.sql
│   │   │   ├── 0003_phase3.sql
│   │   │   ├── 0004_phase4.sql
│   │   │   └── 0005_phase5.sql
│   │   ├── src/
│   │   │   ├── main.rs        # bootstrap, Navidrome service account, graceful shutdown
│   │   │   ├── lib.rs         # build_app, CSP/CSRF/CORS, static SPA
│   │   │   ├── config.rs      # env configuration (validates APP_SECRET_KEY)
│   │   │   ├── auth.rs        # CurrentUser / AdminUser extractors, session cookies
│   │   │   ├── crypto.rs      # Argon2id, AES-256-GCM, tokens, Subsonic MD5 token
│   │   │   ├── rate_limit.rs  # sliding-window limiter (login/setup)
│   │   │   ├── audit.rs       # audit_log writer
│   │   │   ├── search.rs      # FTS5 index, query parser/filters, fuzzy fallback, reindex
│   │   │   ├── mixes.rs       # daily mixes, discover weekly, daylist, radio
│   │   │   ├── requests.rs    # request settings, quotas, Lidarr sync worker
│   │   │   ├── lyrics.rs      # OpenSubsonic + LRCLIB lyrics + cache
│   │   │   ├── imports.rs     # staging upload/watch folder, verification, beets, atomic move worker
│   │   │   ├── notifications.rs # in-app notifications + followed-release worker
│   │   │   ├── db.rs / error.rs / state.rs
│   │   │   ├── integrations/
│   │   │   │   ├── mod.rs
│   │   │   │   ├── navidrome.rs   # OpenSubsonic client + normalized models + bootstrap
│   │   │   │   ├── musicbrainz.rs # release-group lookup/search, 1 req/s, 15 min cache
│   │   │   │   └── lidarr.rs      # Lidarr API client
│   │   │   └── routes/        # auth, setup, music, mixes, follows, requests, favorites, playlists, preferences, notifications, imports, admin, health, config
│   │   └── tests/
│   │       ├── api.rs         # health, config, CORS, headers, 404
│   │       ├── auth.rs        # setup, login, Bearer/Tauri, password change, admin CRUD
│   │       ├── isolation.rs   # per-user isolation + login rate limiting
│   │       ├── navidrome.rs   # mock Navidrome: proxy, cache, stream Range, service account
│   │       ├── phase3.rs      # FTS filters/fuzzy/isolation, mixes cache/isolation, follows/MusicBrainz
│   │       ├── phase4.rs      # requests end to end with mock MusicBrainz/Lidarr/Navidrome
│   │       ├── phase5.rs      # notifications, imports, followed releases
│   │       └── common/mod.rs
│   └── web/                   # React/Vite PWA
│       ├── moon.yml
│       ├── scripts/check-budget.mjs  # gzip bundle budgets + clip checks
│       ├── public/            # favicon, PWA icons, oel/clips/*.lkd (5 on-demand clips)
│       ├── src/
│       │   ├── App.tsx        # config → setup/login/password gate → lazy routes + car shell
│       │   ├── components/    # Sidebar, Topbar, PlayerBar, LyricsPanel, TrackList, Album/ArtistCard, Modal, Form, Feedback…
│       │   ├── features/theme/pioneer/  # vendor/ (PioneerVFD), engine/ (player bridge), shell/ (page structure), car mode (tokens.css, PioneerFaceplate, OelDisplay, lkd.ts, clips.ts), THIRD-PARTY-NOTICES.md
│       │   ├── lib/
│       │   │   ├── api.ts         # typed API client
│       │   │   ├── router.tsx     # lightweight history router
│       │   │   ├── auth.tsx       # AuthContext / useAuthUser
│       │   │   ├── cache.ts       # clearUserCache (account switching)
│       │   │   ├── logout.ts      # session revocation + local purge
│       │   │   ├── player.tsx     # dual-deck Web Audio player, ReplayGain/EQ, analyser, split progress context
│       │   │   ├── native.ts      # Tauri OS-keychain token adapter (web no-op)
│       │   │   ├── offline.ts     # IndexedDB cache, downloads, mutation queue, session cache
│       │   │   ├── offline-context.tsx # sync loop, download manager, connectivity state
│       │   │   ├── preferences.tsx
│       │   │   └── format.ts
│       │   ├── screens/       # Auth, Home, Search, Library, Album, Artist, Favorites, Playlists, Playlist, Queue, Account, Settings, Car, Admin
│       │   └── index.css      # Tailwind v4 tokens + base
│       └── vite.config.ts     # React, Tailwind, VitePWA (artwork/lyrics/oel/audio runtime caches), /api proxy
├── apps/desktop/              # Tauri 2 Option B shell (not in Cargo/pnpm workspace)
│   ├── package.json
│   ├── README.md
│   └── src-tauri/             # tauri.conf.json, capabilities, Rust keychain commands
├── docker/                    # Dockerfile, compose.yaml, Caddyfile, moon.yml
├── docs/
│   └── webkitgtk-checklist.md # Manual WebKitGTK / Tauri Linux test checklist
├── ARCHITECTURE.md
└── README.md
```

---

## API (Phase 1)

All JSON uses `snake_case`. Errors use `{ "error": { "code": "...", "message": "...", "details": null } }`. Authenticated routes accept the `sid` cookie (PWA) or `Authorization: Bearer <token>` (Tauri origins only). Mutations with a foreign `Origin` header are rejected (`403 invalid_origin`).

### Public / auth

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | DB check + Navidrome ping + Lidarr configured status, uptime, version |
| GET | `/api/config` | Public config: version, `phase: 4`, `setup_required`, `registration_enabled`, capability flags (lyrics, gapless, equalizer, media_session, offline_cache, tauri_embedded_spa, mixes, fts_search, followed_artists, pioneer_theme, music_requests) |
| POST | `/api/setup` | Create first admin `{setup_token, username, password, display_name?}` (only when `users` is empty) |
| POST | `/api/auth/login` | `{username, password}` → `{user, expires_at, token?}` (`token` only for allowed Tauri origins) + `Set-Cookie: sid=…` for PWA |
| POST | `/api/auth/logout` | Revoke current session and clear cookie |
| GET | `/api/auth/me` | Current user profile |
| POST | `/api/auth/password` | `{current_password, new_password}` — revokes other sessions, clears `must_change_password` |

### Music (Navidrome via service account)

| Method | Path | Description |
|---|---|---|
| GET | `/api/home` | `{recently_played, recently_added, frequent}` |
| GET | `/api/albums?type=&size=&offset=` | Album list (`newest`, `frequent`, `random`, `alphabeticalByName`, `alphabeticalByArtist`, `recent`, `starred`, `byYear`, `byGenre`) |
| GET | `/api/albums/{id}` | `{album, tracks}` |
| GET | `/api/artists` | `{artists}` |
| GET | `/api/artists/{id}` | `{artist, albums}` |
| GET | `/api/songs/{id}` | `{song}` |
| GET | `/api/search?q=` | FTS5 local search when indexed (`source: fts5`), filters + typo fallback; falls back to Navidrome `search3` while empty. Returns `{query, source?, local: [{id, kind, title, artist, album?, genre?, format?, duration?, year, artwork_url, available, request_state, action}], remote: []}`. Remote albums have their own route: `/api/requests/search` |
| GET | `/api/genres` | `{genres}` |
| GET | `/api/stream/{id}?format=&maxBitRate=` | Audio stream proxy, forwards `Range` and returns 200/206/416 + range headers, `Cache-Control: private, no-store` |
| GET | `/api/cover/{id}?size=` | Cached artwork (`32..1200`), `ETag` + `304`, `Cache-Control: public, max-age=31536000, immutable` |
| GET | `/api/lyrics/{id}` | `{lyrics: {source, synced, lines: [{start, end, text, words?}], plain}}` — OpenSubsonic first, LRCLIB fallback, 7-day positive / 1-day negative disk cache |
| POST | `/api/scrobble` | `{track_id, album_id?, artist_id?, position_seconds?, submission?, completed?}` → records play in Core history first, then notifies Navidrome best-effort (`submission=false` for now playing) |
| GET | `/api/history?limit=&offset=` | Current user's play history (paginated, includes `total`) |
| GET | `/api/mixes` | `{date, mixes}`: persisted per-user Daily Mixes, Discover Weekly, Daylist, Radio (tracks resolved) |
| POST | `/api/mixes/refresh` | Force regenerate today's / current week's mixes for the current user |
| GET | `/api/mixes/{id}` | One mix owned by the current user (404 `mix_not_found` otherwise) |
| GET | `/api/follows` | Followed artists for the current user |
| POST | `/api/follows` | Follow/unfollow `{artist_id, artist_name?, mbid?, following?}` |
| DELETE | `/api/follows/{artist_id}` | Unfollow an artist |
| GET | `/api/follows/releases?limit=&refresh=` | `{followed_count, releases, warnings}` merging local albums (`available=true`) and MusicBrainz release-groups (`available=false`, `request_state`, cached 15 min) |

### Music requests

| Method | Path | Description |
|---|---|---|
| GET | `/api/requests/search?q=` | `{query, albums, access}` from MusicBrainz (20 searches/min per user). `access` says whether the user can request, needs approval, and their quota |
| GET | `/api/requests` | Own requests `{requests, access}` |
| POST | `/api/requests` | Request an album `{mbid}` (MusicBrainz release-group). An album already requested by someone else reuses the same job |
| GET / DELETE | `/api/requests/{id}` | Status / cancel (409 `already_downloading` once the download has started) |
| POST | `/api/requests/{id}/retry` | Retry a failed request |
| GET | `/api/requests/cover/{mbid}` | Cover Art Archive proxy with disk cache |

States: `pending_approval`, `requested`, `processing`, `available`, `failed`, `rejected`, `cancelled`.

### User data (isolated by `user_id` from session)

| Method | Path | Description |
|---|---|---|
| GET / POST | `/api/favorites` | List `{favorites, tracks, albums, artists}` / toggle `{kind, id, favorite?}` where `kind ∈ track|album|artist` |
| GET | `/api/ratings` | List ratings |
| POST | `/api/rating` | Set rating `{kind, id, rating}` (0 removes, 1–5) |
| GET / POST | `/api/playlists` | List `{playlists}` / create `{name, description?, track_ids?}` |
| GET | `/api/playlists/{id}` | `{playlist, track_ids, tracks, tracks_unavailable}` |
| PATCH | `/api/playlists/{id}` | Update `name`, `description`, `add_track_ids`, `remove_track_ids`, `track_ids` (replace), or `move: {from, to}` |
| DELETE | `/api/playlists/{id}` | Delete owned playlist |
| GET / PUT | `/api/preferences` | `{preferences}` / upsert `{key, value}` |

### Notifications & offline (Phase 5)

| Method | Path | Description |
|---|---|---|
| GET | `/api/notifications?limit=&offset=&unread=` | Current user's notifications `{notifications, unread_count, total, limit, offset}` |
| POST | `/api/notifications/{id}/read` | Mark one notification read (404 for another user's notification) |
| POST | `/api/notifications/read-all` | Mark all as read |
| DELETE | `/api/notifications/{id}` / `/api/notifications` | Delete one / clear all |

Offline behavior is client-side: GET responses are cached per user in IndexedDB and served when Core is unreachable; downloaded tracks are stored as blobs and played via `blob:` URLs; `POST /api/favorites`, `POST /api/rating` and `POST /api/scrobble` are queued in IndexedDB and replayed on reconnect. Other mutations fail gracefully with an error.

### Admin (`AdminUser` extractor — role `admin` required)

| Method | Path | Description |
|---|---|---|
| GET / POST | `/api/admin/users` | List/search/filter users (with `session_count`) / create user (generated temporary password when omitted) |
| PATCH / DELETE | `/api/admin/users/{id}` | Update display name, role, active flag, quota / soft-deactivate + revoke sessions |
| POST | `/api/admin/users/{id}/reset-password` | Generate a temporary password, set `must_change_password`, revoke sessions |
| POST | `/api/admin/users/{id}/revoke-sessions` | Revoke all sessions for a user |
| GET | `/api/admin/sessions?user_id=` | List active sessions |
| DELETE | `/api/admin/sessions/{id}` | Revoke a session |
| GET | `/api/admin/requests?state=` | All requests with requesters and error details, plus counts per state |
| POST | `/api/admin/requests/{id}/{action}` | `approve`, `reject`, `retry` or `cancel` (audited) |
| GET / PUT | `/api/admin/requests/settings` | Approval, admin-only, quota period, Lidarr profiles and music folder |
| GET | `/api/admin/requests/lidarr` | Connection test: version, profiles, folders, queue size |
| GET | `/api/admin/system` | Health checks, stats, cache size, read-only masked config |
| POST | `/api/admin/cache/clear` | Clear artwork, remote covers and lyrics cache |
| POST | `/api/admin/scan` | Trigger Navidrome library scan |
| POST | `/api/admin/search/reindex` | Rebuild the local FTS5 index (artists, albums, tracks) from Navidrome; audit `search.reindex` |
| GET | `/api/admin/search/status` | Index statistics (`items`, `artists`, `albums`, `tracks`, `indexed`, `updated_at`) |
| GET | `/api/admin/audit?limit=&offset=` | Audit log entries |
| GET | `/api/admin/imports` | Import jobs, per-state summary, staging/inbox/music dirs, beets & max size config |
| POST | `/api/admin/imports/upload?filename=` | Raw audio body streamed to `STAGING_DIR/uploads/<job>/file` then queued (size limit `IMPORT_MAX_FILE_MB`) |
| POST | `/api/admin/imports/scan` | Scan `STAGING_DIR/inbox` for new audio files and queue them |
| POST | `/api/admin/imports/{id}/retry` | Re-queue a failed import |
| DELETE | `/api/admin/imports/{id}` | Delete an import record (409 while processing) |

Guarantees enforced server-side: last active admin cannot be demoted/deactivated/deleted; admins cannot deactivate/delete themselves; temporary passwords are shown once and never logged in audit details; secrets are never returned by the admin API.

---

## Configuration

See [`.env.example`](./.env.example). Key variables:

| Variable | Default | Purpose |
|---|---|---|
| `APP_ENV` | `development` | `development` / `production` (production enables HSTS and Secure cookies by default) |
| `APP_BIND` | `127.0.0.1:8080` | Core listen address |
| `APP_BASE_URL` | `http://localhost:8080` | Public URL (origin used for CSRF checks and links) |
| `APP_DATABASE_URL` | `sqlite://data/7mi.db` | SQLite database (parent directory created automatically) |
| `APP_SECRET_KEY` | — (**required**) | Base64 of 32 random bytes — AES-256-GCM key for the Navidrome service token |
| `APP_SECURE_COOKIES` | `true` in production, else `false` | Adds `Secure` to the `sid` cookie |
| `APP_ALLOWED_ORIGINS` | `http://localhost:5173,tauri://localhost,http://tauri.localhost` | CORS + CSRF allowlist |
| `APP_CACHE_DIR` | `cache` | Artwork + lyrics cache directory |
| `APP_SETUP_TOKEN` | — | One-time secret for `POST /api/setup`; can be removed after first admin |
| `APP_REGISTRATION_ENABLED` | `false` | No public signup route in Phase 1 (informational in `/api/config`) |
| `APP_REQUESTS_ADMIN_ONLY` | `false` | `true` restricts music requests to admins and locks that setting in the UI |
| `APP_SESSION_TTL_DAYS` | `30` | Session lifetime in days |
| `NAVIDROME_URL` | — | Internal Navidrome URL |
| `NAVIDROME_SERVICE_USERNAME` | `7mi-service` | Dedicated Navidrome account |
| `NAVIDROME_SERVICE_PASSWORD` | — | Initial service-account password (encrypted token stored at boot; may be removed afterwards) |
| `NAVIDROME_CLIENT_NAME` | `7mi` | OpenSubsonic `c` parameter |
| `LIDARR_URL` / `LIDARR_API_KEY` | — | Lidarr connection; music requests stay off until both are set. Restart the Core after changing them. The key is never returned |
| `MUSICBRAINZ_URL` | `https://musicbrainz.org` | MusicBrainz API base (album search fallback, followed-artist releases) |
| `MUSICBRAINZ_USER_AGENT` | `7MI/0.1 (contact@example.com)` | Required MusicBrainz User-Agent |
| `COVERART_URL` | `https://coverartarchive.org` | Cover Art Archive base (1200 px covers of albums missing from the library) |
| `ITUNES_URL` | `https://itunes.apple.com` | iTunes Search API base — cover fallback (up to 2000 px), no key |
| `DEEZER_URL` | `https://api.deezer.com` | Deezer API base — cover fallback (1000 px), no key |
| `LRCLIB_URL` | `https://lrclib.net` | Lyrics fallback URL |
| `STAGING_DIR` | `data/staging` | Staging directory for import uploads and the `inbox/` watch folder (created automatically) |
| `MUSIC_DIR` | — | Shared music folder (the one Navidrome reads); destination of the built-in atomic move |
| `BEETS_BINARY` | — | Optional beets executable; when set, imports are handled by `beets import --quiet [--config] <file>` instead of the built-in move |
| `BEETS_CONFIG` | — | Optional beets config file passed with `-c` (its `directory` should match `MUSIC_DIR`) |
| `IMPORT_MAX_FILE_MB` | `500` | Maximum size of one uploaded audio file (1–10000 MB) |
| `WEB_DIST_DIR` | — | When set, Core serves the SPA (`index.html` fallback) |
| `RUST_LOG` | `info,tower_http=debug` | Log filter |
| `VITE_API_BASE_URL` | empty | Web API base URL (empty = same origin / Vite proxy) |

---

## Security & operations notes

- **Passwords**: Argon2id with per-password salt; minimum 8 characters, maximum 256; login returns a generic `invalid_credentials` error; timing-safe dummy verification for unknown users.
- **Sessions**: opaque 256-bit tokens, only SHA-256 hashes stored; rotation on login; cookie `HttpOnly; SameSite=Lax; Path=/` (+ `Secure` when configured); session expiry and cookie cleared on logout; password change resets revoke other sessions; deactivation/deletion revokes all.
- **Rate limiting**: in-memory sliding window (10 attempts / 5 min) per `(IP, username)` for login and per IP for setup; failed login and setup attempts are audited (without secrets).
- **CSRF/CORS**: Origin allowlist check on every `POST/PUT/PATCH/DELETE`; CORS limited methods/headers, credentials enabled only for allowlisted origins.
- **Headers**: strict CSP (`default-src 'self'`, `media-src 'self' blob:`, no inline scripts), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS in production.
- **Streaming**: reqwest client has no global timeout; stream handler forwards upstream `Content-Type`, `Content-Length`, `Content-Range`, `Accept-Ranges`, `ETag`, `Last-Modified`; Core does not compress responses; Caddy streams unbuffered.
- **Cache**: artwork files keyed by `sha256("cover:{id}:{size}")` with `.bin`/`.meta`; lyrics JSON keyed by `sha256("lyrics:{id}")` with 7-day TTL; admin can clear both.
- **Multi-user isolation**: all user-owned tables/routes derive `user_id` from the authenticated session; integration tests assert user A cannot read/modify user B's favorites, ratings, playlists, preferences or history, and non-admin users receive `403` on `/api/admin/*`.

---

- **Bundle budget**: `pnpm --filter @7mi/web build` runs `scripts/check-budget.mjs` after Vite: entry JS gzip ≤ 180 KB, entry CSS gzip ≤ 25 KB, initial JS+CSS gzip ≤ 200 KB, largest async chunk ≤ 60 KB, total JS gzip ≤ 220 KB, ≤ 6 on-demand `.lkd` clips (≤ 100 KB) and no `.lkd` in `dist/assets`. Current build: ~117 KB entry JS gzip, ~13 KB CSS gzip, 5 clips (~50 KB).
- **Pioneer theme budget**: its engine and stylesheet are counted apart (JS gzip ≤ 100 KB, CSS gzip ≤ 180 KB), must stay out of the initial load, and are cached at runtime instead of precached. Update them with `node apps/web/scripts/sync-pioneervfd.mjs <upstream checkout>`.
- **Theme assets**: PioneerVFD and carozerra are MIT; notices and font licensing notes are in `apps/web/src/features/theme/pioneer/THIRD-PARTY-NOTICES.md`. Only 5 lightweight `.lkd` clips ship by default; all other clips would need import (custom `.lkd` drag & drop is planned for later).

## Known limitations

- No public signup (`APP_REGISTRATION_ENABLED` is exposed but there is no registration route yet).
- Music requests cover albums, EPs and singles, not whole artists or single tracks. Lidarr and Navidrome must share the same music folder, and the Navidrome service account must be an admin for the scan after import; otherwise the album appears at Navidrome's next own scan.
- Remote album search and album metadata go through Lidarr's metadata proxy when Lidarr is configured, with MusicBrainz as fallback (up to 6 retries, one second apart, if MusicBrainz is "busy"). Followed-artist discographies still come from MusicBrainz because Lidarr's API does not expose artist release lists. Disk caches are served immediately when expired and refreshed in the background (search 15 min, artist releases 6 h, album by MBID 30 days), so a provider outage does not block requests once cached. Old 250 px cover cache entries are ignored; run Administration → System → Clear cache if you want to reclaim their disk space.
- The FTS5 index is built on demand from the admin System tab (`POST /api/admin/search/reindex`); until then `/api/search` keeps using Navidrome `search3`. Re-run reindex after significant library scans.
- Mixes need either the FTS5 index or a reachable Navidrome service account (they fall back to `getRandomSongs`); an empty library returns no mixes. Mixes are cached per user/date/week, so `POST /api/mixes/refresh` or the next day/week picks up new history.
- The Tauri desktop crate is compiled on Linux against WebKitGTK 4.1 in CI (`desktop-linux` job) and has a manual checklist in `docs/webkitgtk-checklist.md`; native MPRIS/global shortcuts/tray and the Tauri updater were not part of Phase 5 (updater and native notifications deferred).
- In `tauri dev` the provisional Vite origin (`http://localhost:5173`) is not a Tauri origin, so the Core returns a cookie; build the SPA with `VITE_API_BASE_URL` for the full Bearer/keychain flow under `tauri://localhost`.
- Crossfade is a linear gain ramp between decks (no beat matching); ReplayGain relies on `replayGain` tags exposed by Navidrome/OpenSubsonic and falls back to unity gain when absent.
- Offline downloads, library cache and queued mutations are stored in IndexedDB per user in both the PWA and Tauri (not in native filesystem/OPFS); logout or 401 purges the database. Blob URLs are regenerated per session. Only favorites, ratings and scrobbles are queued offline; playlists, requests and preferences fail gracefully when Core is unreachable.
- Import with beets requires `MUSIC_DIR`/beets config aligned with Navidrome's music folder; without beets, files are moved to `MUSIC_DIR/7MI Import/` without retagging. The beets invocation was tested via a configurable command path, not against a real beets installation in CI.
- The optional per-user "Navidrome link" mode is deferred (no per-user Navidrome credentials or sync yet).
- Devices / remote control (WebSocket hub, remote commands, playback transfer, `/devices` screen) was rolled back from Phase 5 and remains to be implemented later; the WebSocket proxy route in Caddy and the Vite proxy config were removed as well.
- Playlist reorder is done via full ordered `track_ids` replacement; duplicates and unavailable tracks are handled conservatively.
- The 2DIN OEL clips are decoded on demand (256×64 canvas, ~16.7 fps); custom `.lkd` import via drag & drop is not exposed yet (decoder enforces a 4 MB size limit for future import). PULSE uses the existing Web Audio graph, so bars appear once playback has started the audio context.
- Docker image build not exercised in the original WSL environment (Docker Desktop disabled).
