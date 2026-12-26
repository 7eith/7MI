# 7MI — Navidrome Music Client (PWA + Tauri + Rust/Axum Core)

> Design document — December 25, 2026  
> Status: Phase 5 complete ✅ (devices/remote control and optional Navidrome link deferred) — Phases 0–4 archived in §12.

---

## 1. Objective

Build a personal **music client**, in the spirit of Spotify/Monochrome, with:

- **Navidrome** as the music backend (**OpenSubsonic** API), accessed through a **service account**;
- a **PWA** usable in a browser, and a **Tauri 2** app with the **embedded SPA** (Option B);
- a lightweight, touch-friendly **"Pioneer 2DIN car stereo" theme** (car mode);
- a **global music search**: local library + missing albums (MusicBrainz/Lidarr);
- **Listen / Request** actions depending on whether the album is available;
- a "Spotify-like" experience: home, mixes, queue, lyrics, favorites, playlists, discovery, offline;
- a **multi-user** architecture managed by the Core, with a built-in **admin interface**;
- a lightweight architecture, without Electron, with a controlled backend.

**Strictly music-focused scope.** No movies, no TV shows, no video, no Seerr, no Jellyfin in this client. Jellyfin remains a separate service if needed, outside the project scope.

---

## 2. Decisions made

| Date | Decision | Reason |
|---|---|---|
| 2026-12-25 | **Core in Rust with Axum** | Single binary, performant, typed, easy to deploy; replaces lodesong's Bun API |
| 2026-12-25 | **PWA first, Tauri 2 next** | Same frontend in the browser and on desktop; Tauri stays lightweight |
| 2026-12-25 | **Tauri: Option B — embedded SPA** | The app starts offline; the Core stays remote; CORS + Bearer tokens |
| 2026-12-25 | **Multi-user** | Accounts managed by the Core, per-user sessions and isolated data |
| 2026-12-25 | **Core identity provider** | User management and admin interface outside Navidrome |
| 2026-12-25 | **Navidrome via service account** | One Navidrome account for the Core; Navidrome becomes the music index/streamer |
| 2026-12-25 | **React confirmed** | React 19 + TypeScript + Vite for the PWA and Tauri |
| 2026-12-25 | **Music-only project** | No movies/TV/video, no Seerr, no Jellyfin |
| 2026-12-25 | **Music requests via Lidarr + MusicBrainz** | Upstream Seerr does not handle music; Lidarr is the right tool |
| 2026-12-25 | **No full Monochrome fork** | Inspiring UI (Apache-2.0), but Tidal backend is not self-hostable and vanilla JS code is tightly coupled |
| 2026-12-25 | **No Monochrome → C411 pipeline** | Unauthorized ripping/redistribution; see the "Legal boundaries" section |
| 2026-12-26 | **Phase 5 offline uses IndexedDB per user** | Works identically in the PWA and the Tauri embedded SPA (library cache, downloaded track blobs, queued mutations); logout purges everything |
| 2026-12-26 | **Import: admin upload + watch folder + optional beets** | `STAGING_DIR` holds uploads and `inbox/`; `BEETS_BINARY` (with optional `BEETS_CONFIG`) runs beets, otherwise the Core verifies the file and atomically moves it into `MUSIC_DIR` |
| 2026-12-26 | **Notifications: in-app center only** | Native/push notifications and the Tauri updater are deferred |
| 2026-12-26 | **Optional Navidrome link deferred** | Not implemented in Phase 5; can be added later per §6.5 |
| 2026-12-26 | **Devices / remote control deferred** | Rolled back from Phase 5 to be implemented later; design kept in §6.14 |

**Confirmed stack:**

- Frontend: **React 19 + TypeScript + Vite**, Tailwind CSS v4, shadcn/Base UI components, TanStack Query, TanStack Virtual, PWA.
- Backend: **Rust + Axum**, Tokio, SQLx/SQLite, reqwest, tower-http, argon2, aes-gcm.
- Desktop/mobile: **Tauri 2** with embedded SPA + native plugins.
- Music server: **Navidrome** (OpenSubsonic), one service account — or a library built into the Core (see 9.6).
- Music requests: **Lidarr**, **MusicBrainz**.
- Discovery/lyrics: **LRCLIB**, **ListenBrainz**, **Last.fm**.

**2DIN theme — references received (2026-12-25):**

- **[adainstarks/PioneerVFD](https://github.com/adainstarks/PioneerVFD)** — Spicetify theme + extension (JS/CSS, **MIT**, v5.4.0): DEH-P7600MP-style chrome faceplate, `--pvfd-*` tokens, 15 tints, segment LCD, `FULL`/`ECO` modes, `PULSE`, WebM OEL clips. Visual/behavioral reference: the CSS/JS is coupled to Spotify's DOM and should be reimplemented in React/Tailwind rather than imported as-is.
- **[youxufkhan/carozerra](https://github.com/youxufkhan/carozerra)** — `.lkd` decoder (JS/Python/Kotlin, **MIT**, 148 ★, v1.2.0): `zLKD → gzip → tar → BMP 256×(N×64)` format, 83 `.lkd` clips (~11.6 MB), faceplate and web player. The JS decoder (`decodeLKD`, `bmpToCanvas`) can be ported into our PWA.

Integration details: see §7.5. Licenses: MIT for both repositories; fonts (Musieer/Neuropol, Google Fonts) have their own terms and are not automatically covered by MIT.

---

## 3. Scope

### V1 (multi-user MVP + admin)

- User accounts managed by the Core: admin-created accounts, login, roles, deactivation, password reset.
- `/admin` interface: users, sessions, requests, health, audit.
- Isolated sessions, Bearer tokens (Tauri) + httpOnly cookie (PWA).
- Home: recently added, recently played, favorites, a few simple mixes.
- Library: albums, artists, tracks, genres, user playlists.
- Local Navidrome search.
- Audio playback, queue, play/pause/seek/next/previous, volume.
- Proxied and cached cover artwork.
- Installable PWA + Tauri with embedded SPA (offline shell).
- Start of the 2DIN theme / car mode.

### V2

- Gapless, crossfade, ReplayGain, equalizer.
- Synced lyrics (Navidrome/OpenSubsonic + LRCLIB).
- Favorites, ratings, playlists, scrobbling.
- Daily mixes / Discover Weekly / daylist.
- Local FTS5 search.
- Tauri desktop: MPRIS, media keys, tray, full offline support.
- Complete car mode and Pioneer animations.

### V3

- Global music search: library + MusicBrainz/Lidarr.
- **Request** button for missing albums and request tracking.
- Followed-artist news, missing-album requests.
- Devices / home-grown "Spotify Connect", shared listening.
- Import of legal content into the library.

### Out of scope

- Movies, TV shows, video, TV, Jellyfin, Seerr.
- Large-scale public multi-tenancy: multi-user on a private/family instance.
- Downloading/ripping from unlicensed services.
- Torrent creation / C411 uploads.
- Automatic playlist/favorite sync between the Core and Navidrome accounts (V1).

---

## 4. Alternatives considered

| Project | Stack / license | Strengths | Limitations | What we take from it |
|---|---|---|---|---|
| [lodesong](https://github.com/FindMalek/lodesong) | React 19 + TypeScript + Bun + Tailwind, MIT | Already a "Monochrome-like player for Navidrome": Subsonic proxy, gapless, mixes, PWA, desktop/mobile apps around the same page | Very young (created Oct 2026, 1 ★); Bun API to replace | **Main architecture reference**; UI and player ideas |
| [Monochrome](https://github.com/monochrome-music/monochrome) | JS/TS + Vite, PWA, Neutralinojs, Apache-2.0 | Polished UI, themes, visualizer, command palette, rich features | ~2.5 MB of JS, tightly coupled large files, non-self-hostable Tidal backend, locked API | **UI/UX inspiration only**, possibly Apache-2.0 modules with attribution |
| [Feishin](https://github.com/jeffvli/feishin) | Electron + React + TS, GPL-3.0 | Mature, Jellyfin + Navidrome, easy custom themes | Heavy Electron app, music only | Player, smart playlists and API structure inspiration |
| [Supersonic](https://github.com/supersonic-app/supersonic) | Go + Fyne + libmpv, GPL-3.0 | Very lightweight, Jellyfin + Subsonic, EQ/waveform/DLNA | Less flexible Fyne UI | Performance and player features inspiration |
| [Finamp](https://github.com/finamp-app/finamp) | Flutter, MPL-2.0 | Jellyfin-first, desktop + mobile, offline, transcoding | Not a native Navidrome client (experimental Jellyfin API) | Offline/transcoding/mobile UX inspiration |
| [Gelly](https://github.com/Fingel/gelly) | Rust + GTK, GPL-3.0 | Lightweight, Jellyfin + Subsonic, offline, Instant Mix | Linux only | Offline/Rust backend inspiration |
| [Aonsoku](https://github.com/victoralvesf/aonsoku) | Electron + React, MIT | Clean UI, active | No Jellyfin | UI inspiration only |

**Decision:** build our own PWA/Tauri client with a Rust/Axum Core, borrowing lodesong's architecture and Monochrome/Feishin UI ideas, without depending on Monochrome's backend.

---

## 5. Target architecture

```text
┌─────────────────────────────────────────────────────────────┐
│ Client (PWA / Tauri — embedded React SPA)                   │
│ React 19 + TS + Tailwind + TanStack Query/Virtual           │
│ Audio reader, queue, mixes, search, 2DIN theme              │
│ Admin screens (admin role): users, sessions, system         │
└───────────────────────┬─────────────────────────────────────┘
                        │ HTTPS cross-origin (Tauri)
                        │ or same-origin (PWA)
                        │ Bearer (Tauri) / cookie (PWA)
                        ▼
┌─────────────────────────────────────────────────────────────┐
│ Core Rust / Axum (single origin for the PWA)                │
│  ├─ auth/sessions      local accounts, Argon2 passwords     │
│  ├─ admin/*            users, roles, sessions, audit        │
│  ├─ subsonic proxy     Navidrome service account            │
│  ├─ /api/stream/:id    audio proxy + Range + CORS           │
│  ├─ /api/cover/:id     artwork cache + CORS                 │
│  ├─ /api/search        local + MusicBrainz/Lidarr           │
│  ├─ /api/home/mixes    per-user history and mixes           │
│  ├─ /api/lyrics        Navidrome + LRCLIB                   │
│  ├─ /api/requests      Lidarr (music)                       │
│  ├─ /api/devices/ws    multi-device sessions                │
│  └─ /*                 PWA SPA (static)                     │
└───────┬───────────────┬───────────────┬─────────────────────┘
        │               │               │
        ▼               ▼               ▼
   Navidrome       Lidarr +         LRCLIB,
 (OpenSubsonic)   MusicBrainz     ListenBrainz / Last.fm
 (service account)
```

### Key design choices

1. **The Core is the identity provider**: accounts, passwords, roles, sessions, quotas and audit are managed in the Core, not in Navidrome. The admin interface lives in the client.
2. **Navidrome is a headless music backend**: the Core uses a service account for indexing, artwork, streaming and scanning. Per-user data (favorites, playlists, ratings, history, mixes, preferences) is stored in the Core.
3. **Tauri loads an embedded SPA** (Option B) and calls the Core cross-origin. Authentication uses a Bearer token stored in the OS keychain; the PWA uses a same-origin httpOnly cookie.
4. **The client never sees secrets**: user passwords (Argon2id hash only), session tokens (hashed in DB), the Navidrome service account token and the Lidarr API key stay server-side.
5. **Single writer in the library**: Lidarr/beets/import pipeline. Navidrome reads the folder read-only.
6. **Everything is scoped per user**: favorites, playlists, ratings, history, mixes, preferences, devices and requests belong to a `user_id`.
7. **Web Audio**: in the PWA, audio is same-origin through the Core; in Tauri, audio is cross-origin with CORS and `crossOrigin="anonymous"`.

---

## 6. Rust/Axum Core

### 6.1 Responsibilities

- Manage local user accounts: admin-created accounts, Argon2id passwords, roles, activation/deactivation, quotas.
- Authenticate (login/logout), create/revoke sessions, support cookie and Bearer.
- Expose an admin API (users, sessions, requests, health, audit, cache).
- Isolate data per user (favorites, playlists, history, mixes, devices, preferences, requests).
- Store the Navidrome service account token encrypted and use it for all OpenSubsonic calls.
- Proxy the required OpenSubsonic endpoints with a strict allowlist.
- Stream audio while preserving `Range`, `Content-Type`, `Content-Length`, `Accept-Ranges`, `Content-Range` + CORS headers.
- Cache artwork, lyrics and optionally remote search results.
- Build "home", "mixes" and "search" responses from multiple sources.
- Integrate Lidarr/MusicBrainz for album requests without exposing keys.
- Serve the PWA SPA in production, with `index.html` fallback.

### 6.2 Crates and roles

Stable versions observed on 2026-12-25; check cross-compatibility before pinning.

| Crate | Indicative version | Purpose |
|---|---|---|
| `axum` | 0.8.x | HTTP, routing, extractors, WebSocket |
| `tokio` | 1.55.x | Async runtime |
| `tower` / `tower-http` | 0.7.x | Middleware, CORS, compression, tracing, static files |
| `sqlx` | 0.9.x | SQLite, migrations, async queries |
| `reqwest` | 0.13.x | HTTP client for Navidrome/Lidarr/MusicBrainz (rustls) |
| `serde`, `serde_json` | 1.x | JSON |
| `thiserror` | 2.x | Typed errors |
| `tracing`, `tracing-subscriber` | 0.1 / 0.3 | Structured logs |
| `argon2` | 0.5.x | Password hashing (Argon2id) |
| `md-5` | 0.11.x | Subsonic token `md5(password + salt)` |
| `aes-gcm` | 0.11.x | Encryption of tokens at rest |
| `rand` | 0.9.x | Salts, nonces, session tokens |
| `sha2` | 0.10.x | Session token hashing |
| `base64` | 0.22.x | Token/key encoding |
| `uuid` | 1.x | User/job/device/mix IDs |
| `time` or `chrono` | latest | Dates/expirations |
| `anyhow` | 1.x | Startup errors |
| `figment` or `envy` | latest | Env/file configuration |
| `moka` | 0.12.x | In-memory cache (optional) |
| `tower-governor` | latest | Rate limiting (optional) |
| `utoipa` + `utoipa-swagger-ui` | 6.x | OpenAPI (optional, dev) |
| `wiremock` or `httpmock` | dev | HTTP integration tests |
| `insta` | dev | JSON snapshots |

> Sessions are implemented in the Core (`sessions` table, opaque token + SHA-256 hash) instead of `tower-sessions`, to support both httpOnly cookies (PWA) and Bearer tokens (Tauri).

### 6.3 Repository layout

```text
7MI/
├── Cargo.toml                 # Rust workspace
├── apps/
│   ├── core/                  # Axum Core
│   │   ├── Cargo.toml
│   │   ├── migrations/
│   │   └── src/
│   │       ├── main.rs
│   │       ├── config.rs
│   │       ├── state.rs
│   │       ├── error.rs
│   │       ├── auth/
│   │       │   ├── mod.rs
│   │       │   ├── routes.rs
│   │       │   ├── extractors.rs   # CurrentUser, AdminUser
│   │       │   ├── password.rs     # Argon2id
│   │       │   ├── sessions.rs     # opaque token + hash
│   │       │   └── crypto.rs       # AES-GCM
│   │       ├── admin/
│   │       │   ├── mod.rs
│   │       │   ├── users.rs
│   │       │   ├── sessions.rs
│   │       │   ├── requests.rs
│   │       │   ├── system.rs
│   │       │   └── audit.rs
│   │       ├── subsonic/
│   │       │   ├── mod.rs
│   │       │   ├── service_account.rs
│   │       │   ├── client.rs
│   │       │   ├── types.rs
│   │       │   ├── normalize.rs
│   │       │   └── proxy.rs
│   │       ├── library/
│   │       │   ├── favorites.rs
│   │       │   ├── ratings.rs
│   │       │   └── playlists.rs
│   │       ├── covers.rs
│   │       ├── stream.rs
│   │       ├── search/
│   │       │   ├── mod.rs
│   │       │   ├── local.rs
│   │       │   ├── musicbrainz.rs
│   │       │   └── lidarr.rs
│   │       ├── home.rs
│   │       ├── mixes.rs
│   │       ├── lyrics.rs
│   │       ├── requests.rs
│   │       ├── devices.rs
│   │       ├── preferences.rs
│   │       └── static_files.rs
│   └── web/                   # React/Vite frontend
│       ├── package.json
│       ├── vite.config.ts
│       ├── public/
│       └── src/
│           ├── app/
│           ├── components/
│           ├── features/
│           │   ├── player/
│           │   ├── library/
│           │   ├── search/
│           │   ├── home/
│           │   ├── lyrics/
│           │   ├── requests/
│           │   ├── account/
│           │   ├── admin/
│           │   └── settings/
│           ├── lib/
│           │   ├── api.ts
│           │   ├── auth.ts
│           │   ├── audio/
│           │   ├── native.ts    # Tauri/web adapter
│           │   └── theme/
│           └── styles/
├── apps/desktop/              # Tauri 2 (embedded SPA)
│   ├── src-tauri/
│   └── ...
├── docs/
└── docker/
```

### 6.4 Configuration

All upstream URLs come from server configuration, **never** from a client-supplied parameter. This prevents SSRF attacks.

| Variable | Example | Purpose |
|---|---|---|
| `APP_BIND` | `0.0.0.0:8080` | Listen address |
| `APP_BASE_URL` | `https://music.example.com` | Public URL, links, origins |
| `APP_DATABASE_URL` | `sqlite:///data/7mi.db?mode=rwc` | SQLite |
| `APP_SECRET_KEY` | base64 of 32 bytes | AES-256-GCM key |
| `APP_SECURE_COOKIES` | `true` | Secure cookies in production |
| `APP_ALLOWED_ORIGINS` | `http://localhost:5173,tauri://localhost,http://tauri.localhost` | CORS for PWA dev + Tauri |
| `APP_SETUP_TOKEN` | random secret | First admin bootstrap via `/api/setup` |
| `APP_REGISTRATION_ENABLED` | `false` | No public signup by default |
| `APP_REQUESTS_ADMIN_ONLY` | `false` | Restrict Lidarr requests to admins |
| `APP_SESSION_TTL_DAYS` | `30` | Session lifetime |
| `NAVIDROME_URL` | `http://navidrome:4533` | Internal Navidrome API |
| `NAVIDROME_SERVICE_USERNAME` | `7mi-service` | Navidrome service account |
| `NAVIDROME_SERVICE_PASSWORD` | secret | Initial service account password (converted to an encrypted token at boot; can be removed afterwards) |
| `NAVIDROME_CLIENT_NAME` | `7mi` | Subsonic `c` parameter |
| `LIDARR_URL` | `http://lidarr:8686` | Music requests |
| `LIDARR_API_KEY` | `...` | Lidarr API |
| `COVERART_URL` | `https://coverartarchive.org` | Covers of remote albums |
| `MUSICBRAINZ_USER_AGENT` | `7MI/0.1 (contact@example.com)` | Required User-Agent |
| `LRCLIB_URL` | `https://lrclib.net` | Lyrics fallback |
| `STAGING_DIR` | `data/staging` | Import staging (uploads + `inbox/` watch folder) |
| `MUSIC_DIR` | — | Shared music folder (Navidrome) for the built-in atomic move |
| `BEETS_BINARY` | — | Optional beets CLI (when set, files are imported/tagged by beets) |
| `BEETS_CONFIG` | — | Optional beets config passed with `-c` |
| `IMPORT_MAX_FILE_MB` | `500` | Max uploaded audio file size (1–10000 MB) |
| `RUST_LOG` | `info,tower_http=debug` | Logs |

Secrets must never be committed. Use a local, unversioned `.env` or Docker/SOPS secrets.

**Navidrome service account:** create a dedicated account in Navidrome (e.g. `7mi-service`) with access to the whole library. On first startup, the Core computes `token = md5(password + salt)`, verifies it via `ping.view`, stores the encrypted token/salt in `service_accounts`, and the plaintext password can then be removed from the environment. The account can be a Navidrome admin if you want to trigger scans from the Core admin interface; otherwise scans are managed in Navidrome.

### 6.5 Authentication, sessions and multi-user

#### Chosen model: Core as identity provider

- App users are **local to the Core**: `users` (UUID id, username, display_name, Argon2id password_hash, role, is_active, quotas, timestamps).
- **No public signup** by default (`APP_REGISTRATION_ENABLED=false`). The admin creates accounts from `/admin`.
- **Bootstrap**: on first launch, `POST /api/setup` with `APP_SETUP_TOKEN` creates the first admin account (only when `users` is empty). The endpoint is disabled afterwards.
- **Login**: `POST /api/auth/login` with `{ "username": "...", "password": "..." }`.
  1. Verify the Argon2id hash (`argon2` crate); use a generic error message to avoid leaking account existence.
  2. Verify the account is active.
  3. Generate an opaque session token (32 random bytes, base64url).
  4. Store `sha256(token)` in `sessions` with `user_id`, `expires_at`, `last_seen_at`, `user_agent`, `ip`.
  5. **PWA**: set a `sid=<token>` cookie (`HttpOnly`, `Secure` in production, `SameSite=Lax`, `Path=/`); no token in the JSON body.
  6. **Tauri** (allowed origin only): return `{ "token": "...", "user": ... }`; the client stores the token in the OS keychain and sends it via `Authorization: Bearer <token>`. No cookie needed.
  7. Rotate the session on login (delete any previous session) and apply rate limiting per IP + username.
- **Every authenticated request** goes through a `CurrentUser` extractor:
  - read `Authorization: Bearer` first, otherwise the `sid` cookie;
  - hash the token with SHA-256 and look it up in `sessions` (not expired, active user);
  - update `last_seen_at` (throttled);
  - load the user and role.
- **Admin**: `AdminUser` extractor checking `role == "admin"`. All `/api/admin/*` routes are protected by this extractor.
- **Logout**: `POST /api/auth/logout` deletes the current session and clears the cookie.
- **Revocation**: the admin can revoke one session or all sessions of a user; password change/deactivation revokes sessions.
- **Password**: Argon2id (recommended default parameters, random salt); never log or store plaintext passwords.
- **Bearer token**: only returned to allowed Tauri origins (`Origin` checked); never put it in a URL.
- **CSRF**: required for cookie-authenticated mutations (PWA): `Origin` check + optional CSRF token; unnecessary for Bearer but origin checks remain.
- **CORS**: strict allowlist (`APP_ALLOWED_ORIGINS`) for Tauri and dev origins; `Authorization` and `Content-Type` allowed; credentials only if cross-origin cookies are used (not needed in Option B because Tauri uses Bearer).
- **Session TTL**: 30 rolling days (configurable); renewed client-side on login or via `/api/auth/refresh` if needed.

#### Consequence: Navidrome no longer holds app accounts

- A single Navidrome service account (`7mi-service`) is used by the Core for all library/stream operations.
- **Favorites, ratings, playlists, history, mixes, preferences and devices** are stored in the Core, per `user_id`.
- Navidrome's web UI and other Subsonic clients do not see this per-app-user data; they see the service account. That is the price of managing users entirely outside Navidrome.
- All app users see the same library in V1. Per-folder/per-user restrictions would require Core-side filtering or multiple service accounts (later).
- External scrobbling: `scrobble` is sent to Navidrome through the service account (service account's Last.fm/ListenBrainz) + per-user Core history. Per-user Last.fm/ListenBrainz scrobbling from the Core is a V3 extension.

#### Variant if you want to keep Navidrome accounts

- The Core only keeps profiles linked to a Navidrome username; login uses Navidrome credentials; the admin manages roles/quotas/status but not passwords, which stay in Navidrome.
- Navidrome's per-user playlists/favorites/history are then available, but account creation remains in Navidrome (or via an unofficial integration).
- This variant is not the default; it could be added as a "Navidrome link" mode later if needed.

#### Service account Subsonic token

```rust
fn subsonic_token(password: &str, salt: &str) -> String {
    use md5::{Digest, Md5};
    let mut hasher = Md5::new();
    hasher.update(password.as_bytes());
    hasher.update(salt.as_bytes());
    format!("{:x}", hasher.finalize())
}
```

Every Navidrome call uses the service account:

```text
/rest/<endpoint>.view
  ?u=<service_username>
  &t=<service_token>
  &s=<service_salt>
  &v=1.16.1
  &c=7mi
  &f=json
```

The service account token/salt are encrypted with AES-256-GCM (`APP_SECRET_KEY`) and stored in `service_accounts`. The client never sees them.

### 6.6 OpenSubsonic proxy

The Core exposes typed routes (`/api/albums`, `/api/search`, etc.) and, if needed, a generic proxy **with an allowlist**:

```text
GET /api/rest/getArtists
GET /api/rest/getArtist?id=...
GET /api/rest/getAlbum?id=...
GET /api/rest/getAlbumList2?type=newest&size=...
GET /api/rest/getSong?id=...
GET /api/rest/search3?query=...
GET /api/rest/getCoverArt?id=...&size=...
GET /api/rest/stream?id=...&format=...&maxBitRate=...
GET /api/rest/download?id=...
GET /api/rest/scrobble?id=...&submission=true
GET /api/rest/getLyricsBySongId?id=...
GET /api/rest/getArtistInfo2?id=...
GET /api/rest/getAlbumInfo2?id=...
GET /api/rest/getGenres
GET /api/rest/getRandomSongs?size=...&genre=...
GET /api/rest/getSimilarSongs2?id=...
```

Rules:

- Subsonic auth parameters are added by the Core (service account): never supplied by the client.
- Validate IDs and parameters.
- Never accept arbitrary upstream URLs (SSRF).
- Unwrap the Subsonic response (`{"subsonic-response": {...}}`) and map errors.
- Timeouts: 10 s connect, 30 s for regular requests; no global timeout for streaming.
- Retry only idempotent GETs (not `stream`).
- Streaming: no compression, preserve `Range`, return CORS headers.
- Favorites, ratings and playlists are **not** Navidrome calls in V1: they are stored in the Core per `user_id` (see 6.8). `scrobble` and library `get*` calls go through the service account.

### 6.7 Core endpoints

| Method | Route | Description |
|---|---|---|
| GET | `/api/health` | Liveness/readiness (DB + Navidrome) |
| GET | `/api/config` | Public info: server name, capabilities, version |
| POST | `/api/setup` | Create the first admin (when no user exists, with `APP_SETUP_TOKEN`) |
| POST | `/api/auth/login` | Login (cookie for PWA, token for Tauri) |
| POST | `/api/auth/logout` | Logout / session revocation |
| GET | `/api/auth/me` | Current user + role |
| POST | `/api/auth/password` | Change own password |
| GET | `/api/home` | User home sections |
| GET | `/api/albums` | Paginated list (newest, recent, frequent, random) |
| GET | `/api/albums/:id` | Album details + tracks |
| GET | `/api/artists/:id` | Artist + albums |
| GET | `/api/songs/:id` | Track details |
| GET | `/api/search` | Local search |
| GET | `/api/genres` | Genres |
| GET | `/api/favorites` | User favorites |
| POST | `/api/favorites` | Add/remove a favorite |
| POST | `/api/rating` | Rating 0-5 |
| GET | `/api/playlists` | User playlists |
| GET | `/api/playlists/:id` | Playlist + tracks |
| POST | `/api/playlists` | Create playlist |
| PATCH | `/api/playlists/:id` | Rename/add/remove/reorder |
| DELETE | `/api/playlists/:id` | Delete playlist |
| GET | `/api/stream/:id` | Audio stream (Range proxy + CORS) |
| GET | `/api/cover/:id` | Artwork (cache + CORS) |
| GET | `/api/lyrics/:id` | Synced lyrics |
| POST | `/api/scrobble` | Scrobble (Core + Navidrome service) |
| GET | `/api/mixes` | User's daily mixes |
| GET | `/api/history` | User listening history |
| GET | `/api/preferences` | Synced preferences |
| PUT | `/api/preferences` | Update preferences |
| GET | `/api/notifications` | In-app notifications (`unread=`, pagination) + unread count |
| POST | `/api/notifications/{id}/read` | Mark one notification as read |
| POST | `/api/notifications/read-all` | Mark all as read |
| DELETE | `/api/notifications/{id}` / `/api/notifications` | Delete one / clear all |
| GET | `/api/requests/search` | Search missing albums (MusicBrainz/Lidarr) |
| POST | `/api/requests` | Request an album (Lidarr) |
| GET | `/api/requests` | User requests |
| GET / DELETE | `/api/requests/:id` | Request status / cancel |
| POST | `/api/requests/:id/retry` | Retry a failed request |
| GET | `/api/requests/cover/:mbid` | Remote album cover (cache) |
| GET | `/api/devices` | User devices |
| GET | `/api/devices/ws` | State/control WebSocket |
| GET | `/api/admin/users` | List users (admin) |
| POST | `/api/admin/users` | Create a user (admin) |
| PATCH | `/api/admin/users/:id` | Change role/status/quota (admin) |
| DELETE | `/api/admin/users/:id` | Delete/deactivate (admin) |
| POST | `/api/admin/users/:id/reset-password` | Reset password (admin) |
| POST | `/api/admin/users/:id/revoke-sessions` | Revoke sessions (admin) |
| GET | `/api/admin/sessions` | Active sessions (admin) |
| GET | `/api/admin/requests` | All requests (admin) |
| POST | `/api/admin/requests/:id/:action` | Approve, reject, retry or cancel (admin) |
| GET / PUT | `/api/admin/requests/settings` | Request rules and Lidarr choices (admin) |
| GET | `/api/admin/requests/lidarr` | Lidarr connection test (admin) |
| GET | `/api/admin/system` | Health, versions, integration status (admin) |
| POST | `/api/admin/cache/clear` | Clear artwork/lyrics cache (admin) |
| POST | `/api/admin/scan` | Trigger a Navidrome scan (admin, if admin account) |
| GET | `/api/admin/audit` | Audit log (admin) |
| GET | `/api/admin/imports` | Import jobs, summary, staging/music/beets config |
| POST | `/api/admin/imports/upload?filename=` | Stream an audio file into `STAGING_DIR/uploads` and queue it |
| POST | `/api/admin/imports/scan` | Scan `STAGING_DIR/inbox` and queue new audio files |
| POST | `/api/admin/imports/{id}/retry` | Retry a failed import |
| DELETE | `/api/admin/imports/{id}` | Delete an import record (not while processing) |

Uniform error format:

```json
{
  "error": {
    "code": "invalid_credentials",
    "message": "Invalid credentials",
    "details": null
  }
}
```

### 6.8 SQLite schema

```sql
CREATE TABLE servers (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    base_url    TEXT NOT NULL,
    created_at  INTEGER NOT NULL
);

CREATE TABLE users (
    id             TEXT PRIMARY KEY,          -- internal UUID
    username       TEXT NOT NULL UNIQUE,
    display_name   TEXT,
    password_hash  TEXT NOT NULL,             -- Argon2id PHC string
    role           TEXT NOT NULL DEFAULT 'member', -- admin | member
    is_active      INTEGER NOT NULL DEFAULT 1,
    request_quota  INTEGER,                   -- NULL = unlimited (optional)
    created_at     INTEGER NOT NULL,
    updated_at     INTEGER NOT NULL,
    last_login_at  INTEGER
);

CREATE TABLE sessions (
    token_hash   TEXT PRIMARY KEY,            -- SHA-256 hex of opaque token
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at   INTEGER NOT NULL,
    expires_at   INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    user_agent   TEXT,
    ip           TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE service_accounts (
    id           TEXT PRIMARY KEY,            -- e.g. 'navidrome'
    username     TEXT NOT NULL,
    token_enc    BLOB NOT NULL,
    salt         TEXT NOT NULL,
    updated_at   INTEGER NOT NULL
);

CREATE TABLE favorites (
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_kind    TEXT NOT NULL,               -- track | album | artist
    item_id      TEXT NOT NULL,
    created_at   INTEGER NOT NULL,
    PRIMARY KEY (user_id, item_kind, item_id)
);

CREATE TABLE ratings (
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_kind    TEXT NOT NULL,
    item_id      TEXT NOT NULL,
    rating       INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL,
    PRIMARY KEY (user_id, item_kind, item_id)
);

CREATE TABLE playlists (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    description  TEXT,
    created_at   INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL
);
CREATE INDEX idx_playlists_user ON playlists(user_id);

CREATE TABLE playlist_tracks (
    playlist_id  TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    position     INTEGER NOT NULL,
    track_id     TEXT NOT NULL,
    added_at     INTEGER NOT NULL,
    PRIMARY KEY (playlist_id, position)
);

CREATE TABLE plays (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track_id         TEXT NOT NULL,
    album_id         TEXT,
    artist_id        TEXT,
    played_at        INTEGER NOT NULL,
    position_seconds INTEGER,
    completed        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_plays_user_time ON plays(user_id, played_at DESC);

CREATE TABLE mixes (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind         TEXT NOT NULL,               -- daily, discover, daylist, radio
    for_date     TEXT NOT NULL,               -- YYYY-MM-DD
    track_ids    TEXT NOT NULL,               -- JSON array
    created_at   INTEGER NOT NULL
);
CREATE INDEX idx_mixes_user_date ON mixes(user_id, for_date);

-- request_jobs (one per album, UNIQUE(kind, external_id)) and request_watchers (one per requester):
-- see apps/core/migrations/0004_phase4.sql
-- Phase 5: import_jobs + notifications (0005_phase5.sql).

CREATE TABLE devices (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    last_seen    INTEGER NOT NULL,
    state        TEXT                         -- JSON: track, position, status
);

CREATE TABLE user_preferences (
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key          TEXT NOT NULL,
    value        TEXT NOT NULL,               -- JSON
    updated_at   INTEGER NOT NULL,
    PRIMARY KEY (user_id, key)
);

CREATE TABLE audit_log (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id TEXT,
    action        TEXT NOT NULL,              -- user.create, user.disable, auth.login...
    target        TEXT,
    details       TEXT,                       -- JSON, no secrets
    ip            TEXT,
    created_at    INTEGER NOT NULL
);

-- Phase 2: local search (global index; catalog shared via service account)
CREATE VIRTUAL TABLE search_fts USING fts5(
    kind, ref_id, title, album, artist, lyrics,
    tokenize = 'unicode61'
);
```

### 6.9 Search

**Phase 1 (MVP)**: use Navidrome `search3` through the service account for local search. Normalize results into:

```json
{
  "query": "daft punk",
  "local": [],
  "remote": []
}
```

Each item contains at least:

```json
{
  "id": "...",
  "kind": "album",
  "title": "Discovery",
  "artist": "Daft Punk",
  "year": 2001,
  "artworkUrl": "/api/cover/...",
  "available": true,
  "requestState": null,
  "action": "play"
}
```

**Phase 2**: an FTS5 index in the Core for typo-tolerant search and filters (`artist:`, `year:`, `is:liked`, `format:flac`). Periodic sync after a Navidrome scan; there is no native change feed, so rebuilds/full syncs are controlled. In V1 all users share the service account catalog; if per-user restrictions are added later, filter the index.

Remote search (music only):

- **Lidarr first**: `album/lookup` free-text search, artist lookup and album metadata by MBID through Lidarr's metadata proxy (MusicBrainz cached server-side); falls back to MusicBrainz on error or empty result.
- **MusicBrainz**: direct fallback for search/lookups (rate limit 1 req/s, identifiable User-Agent) and followed-artist release-groups, which Lidarr's API does not expose.
- Disk cache under `cache/metadata`: search 15 min, artist releases 6 h, album by MBID 30 days. Expired entries are served immediately (stale-while-revalidate) and refreshed once in the background.
- **Covers**: Cover Art Archive `front-1200` (1200 px) first; when missing, iTunes Search (CDN upgraded up to 2000 px) then Deezer (`cover_xl`, 1000 px), matched by normalized title/artist. Negative results are cached for all sources; provider errors return 502 without negative caching.
- Match by **MBID** first; fall back to normalized title/artist.
- Never show a remote album as "available": `available=false` until the local library returns it.

### 6.10 Home and mixes

All data is **per user**.

Sources:

- Local `plays` history (Core, filtered by `user_id`).
- Navidrome: `getAlbumList2` (`newest`, `recent`, `frequent`, `random`), `getRandomSongs`, genres, through the service account.
- Core-local favorites (`favorites`) and optionally playlists.
- Last.fm/ListenBrainz: similar artists, recommendations, new releases.
- Followed artists / recent releases (MusicBrainz, Lidarr monitored).

Mix rules:

- **Daily Mix**: 3 to 6 mixes by dominant genres/artists, using library tracks.
- **Discover Weekly**: owned tracks that have never been played (or barely), close to the user's taste.
- **Daylist**: genre/energy based on time of day.
- **Radio**: `getSimilarSongs2` or `getRandomSongs` by genre/artist.
- Seed per user/date; store the IDs in `mixes` so all of a user's devices see the same selection.
- Avoid repeats and tracks played recently.

### 6.11 Lyrics and artwork

**Lyrics**

1. Navidrome / OpenSubsonic: `getLyricsBySongId` (service account).
2. LRCLIB fallback: search by artist/title/album/duration; positive and negative caching.
3. Parse LRC; return timestamped lines, including word-level timings when available.
4. Rate-limit LRCLIB calls (rate limit, User-Agent, backoff).

**Artwork**

1. `getCoverArt` with the `size` parameter via the service account (Navidrome resizes).
2. Disk LRU cache keyed by `(server_id, cover_id, size)`.
3. Headers `ETag`, `Cache-Control: public, max-age=31536000, immutable` for fixed sizes + CORS.
4. Local placeholder when missing.
5. Future option: WebP conversion in the Core.
6. The cache is shared across app users (same catalog via service account) but only served to authenticated sessions.

### 6.12 Favorites, ratings, playlists, scrobbling

- **Favorites**: `favorites` table (Core), per user; `/api/favorites` endpoints.
- **Ratings**: `ratings` table (Core), per user; `/api/rating` endpoint.
- **Playlists**: `playlists` / `playlist_tracks` tables (Core), per user; create/edit/delete via the API. No Navidrome sync in V1.
- **History**: `plays` table (Core), per user.
- **Scrobble**: the Core records the play (per user) then calls Navidrome `scrobble` with the service account (`submission=true`); Navidrome forwards to the Last.fm/ListenBrainz configured on that account. Per-user Last.fm/ListenBrainz scrobbling from the Core is a V3 extension.
- Avoid double scrobbles if other clients use the service account; in practice the service account is reserved for the Core.

### 6.13 Music requests: Lidarr + MusicBrainz

No Seerr, no movies/TV. The music flow goes directly through **Lidarr** and **MusicBrainz**.

- **Search**: Lidarr album/artist lookup (via its MusicBrainz metadata proxy) with MusicBrainz fallback; followed-artist releases use MusicBrainz release-groups with a long-lived stale-while-revalidate cache.
- **Local availability**: local search through the service account; if the album exists → `available` → `play`.
- **Request**: if missing → `request` → Lidarr (add artist/album, monitor; profiles and root folder chosen in the admin UI).
- **Tracking**: one Core worker polls the Lidarr queue and album status every 10 s while a request is moving, every 60 s otherwise. Routes only write to the database.
- **Import**: Lidarr imports into `music/`; Navidrome scans and the album becomes available.
- **Multi-user / roles**:
  - each `request_job` carries the first requester's `user_id`; `request_watchers` lists everyone who asked;
  - by default any active user can request; `APP_REQUESTS_ADMIN_ONLY=true` restricts this to admins;
  - per-user quota (`users.request_quota`), counted on requests in progress, per 24 h or per 7 days: an admin setting;
  - admin approval (`pending_approval` state) is an admin setting; admins skip it;
  - avoid duplicates: if an album is already requested/in progress, reuse the existing job and associate the requester.
- **Deduplication** by MBID; never create the same album twice in Lidarr.
- **Unified statuses**:

```text
available   -> Listen button
requestable -> Request button
requested   -> request sent
processing  -> download/import in progress
failed      -> error, retry possible
```

- External frontends like SeerrNG/Shufflerr/Lidseeker are not needed: the Core and the client are enough. They can serve as inspiration if needed.

### 6.14 Devices / WebSocket (V3 — deferred from Phase 5)

- One listening session per user, multiple devices.
- The Core keeps state per device: track, position, volume, queue, timestamp.
- WebSocket `/api/devices/ws`: heartbeat, presence, commands (play/pause/next/seek), playback transfer.
- **Isolation**: a user only sees and controls their own devices; the WebSocket hub is indexed by `user_id`.
- WebSocket auth: cookie (PWA) or token in the first message / subprotocol (Tauri).
- No perfect audio sync in V1; start with "continue on another device" and "remote control".
- Shared listening (listen together): later, with shared queue and position; not required for the MVP.

### 6.15 Admin interface (inside the client)

The admin interface is integrated into the same React SPA (`/admin/*` routes), accessible only to users with `role = admin`. The `/api/admin/*` APIs are protected by `AdminUser`. An "Admin" tab appears in the navigation for admins.

**Screens and features:**

1. **Users**
   - list, search, filter by role/status;
   - create a user (username, display name, temporary or generated password, role, quota);
   - change role, activate/deactivate, delete;
   - reset password (temporary password to change at first login);
   - revoke all sessions;
   - view last login, session count, in-progress requests.
2. **Sessions**
   - list active sessions (user, user-agent, IP, dates, last activity);
   - revoke one session or all sessions for a user.
3. **Music requests**
   - all requests (filter by user/state);
   - retry/cancel a Lidarr request;
   - Lidarr queue status and connection test.
4. **Library / scan**
   - Navidrome scan status, track/album/artist counts (if exposed);
   - "Start scan" button if the service account is a Navidrome admin, otherwise a link to Navidrome;
   - artwork/lyrics cache size, clear cache button.
5. **System**
   - Core, DB, Navidrome, Lidarr, MusicBrainz, LRCLIB health;
   - versions, uptime;
   - read-only configuration (partially masked variables, never secrets).
6. **Audit**
   - admin action log: user creation/deactivation/password reset, session revocation, request retry, scan, cache purge; actor, target, IP, date.

**Admin security:**

- `role == "admin"` check on every endpoint, not just in the UI.
- No self-signup; bootstrap via `APP_SETUP_TOKEN` once.
- Temporary passwords shown once; force a change at first login (option).
- Stronger rate limiting on sensitive admin endpoints.
- Audit log is read-only through the API (admins cannot modify it).
- Secrets (Lidarr API key, Navidrome token) are never returned in plaintext by the admin API; at most a "configured" boolean + connection test.
- Optional: IP allowlist for `/api/admin/*`, 2FA later.

### 6.16 Security

- **Passwords**: Argon2id, random salt, consistent parameters; never logged; minimum length policy.
- **Sessions**: opaque 256-bit token; SHA-256 hash in DB; rolling expiration; revocation; rotation on login; `HttpOnly`/`Secure`/`SameSite=Lax` cookie for the PWA; Bearer for Tauri.
- **CSRF**: origin check on mutations + SameSite for the cookie; Bearer is not vulnerable to CSRF.
- **CORS**: strict allowlist for Tauri/dev origins; limited methods and headers (`GET, POST, PATCH, PUT, DELETE, OPTIONS`, `Authorization, Content-Type, Range`); expose `Content-Range`, `Accept-Ranges`, `Content-Length`, `Content-Type` for audio.
- **SSRF**: no client-supplied upstream URLs; configuration only.
- **Secrets**: AES-256-GCM for the service account token; key outside the repo; documented rotation; unique nonce per encryption.
- **Multi-user isolation**: `user_id` always comes from the session; authorization on every resource (`mixes`, `devices`, `requests`, `preferences`, `history`, `playlists`, `favorites`); IDOR tests.
- **Admin**: `AdminUser` on all admin routes; audit; rate limiting.
- **Rate limiting**: login per IP + username, admin endpoints, remote search, Lidarr requests, LRCLIB.
- **Limits**: JSON body size, parameter count, search length.
- **Headers**: strict CSP, HSTS when HTTPS, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- **Logs**: never log passwords/tokens/cookies; mask sensitive query strings; correlate logs with `user_id`.
- **Upstream**: verified TLS; timeouts; maximum size for non-stream responses.
- **Docker**: non-root user, read-only filesystem except `/data`, healthcheck.
- **Reverse proxy**: `/api/stream` without buffering, Range support and long timeouts; WebSocket upgrade for `/api/devices/ws`.

### 6.17 Errors and observability

- Typed errors with `thiserror`, mapped to HTTP status + business code.
- Structured JSON logs (`tracing`), request ID.
- `/api/health`: DB status, Navidrome ping, optional Lidarr.
- Future metrics: latency, cache hit ratio, upstream errors.
- Application audit log for admin actions.
- No analytics or telemetry by default.

### 6.18 Tests

- **Unit**: Argon2id, session token/hash, Subsonic token, encryption/decryption, JSON normalization, mix rules, error mapping.
- **Integration**: mock Navidrome and Lidarr (`wiremock`/`httpmock`), temporary SQLite, first admin setup, multi-user login, streaming with `Range`, CORS, artwork cache, search.
- **Isolation**: explicit tests that "user A cannot read/modify user B's mixes, devices, requests, preferences, playlists, favorites"; "member cannot call /api/admin/*".
- **Security**: SQL injection tests, SSRF, CSRF, session expiration/revocation, rate limiting, replayed setup token, user enumeration.
- **Frontend**: Vitest, Playwright, PWA/offline tests, admin, accessibility, visual regression, account switch/cache purge.
- **Tauri**: manual testing + WebDriver; check CORS, keychain, WebKitGTK, media keys, MPRIS.
- **Quality**: `cargo fmt`, `cargo clippy -D warnings`, `cargo test`, `cargo audit`, `cargo deny`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, Lighthouse, `trivy` on the image.

### 6.19 Axum skeleton

```rust
use axum::{
    extract::State,
    routing::{get, post},
    Router,
};
use sqlx::sqlite::SqlitePoolOptions;
use std::sync::Arc;
use tower_http::trace::TraceLayer;

#[derive(Clone)]
struct AppState {
    db: sqlx::SqlitePool,
    http: reqwest::Client,
    cfg: Arc<Config>,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt().init();

    let cfg = Config::from_env()?;
    let db = SqlitePoolOptions::new()
        .max_connections(10)
        .connect(&cfg.database_url)
        .await?;
    sqlx::migrate!("./migrations").run(&db).await?;

    let state = AppState {
        db,
        // No global timeout: streams can last a long time.
        // Non-stream handlers apply a per-request timeout.
        http: reqwest::Client::builder()
            .connect_timeout(std::time::Duration::from_secs(10))
            .build()?,
        cfg: Arc::new(cfg),
    };

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/setup", post(auth::setup))
        .route("/api/auth/login", post(auth::login))
        .route("/api/auth/logout", post(auth::logout))
        .route("/api/auth/me", get(auth::me))
        .route("/api/search", get(search::search))
        .route("/api/stream/:id", get(stream::stream))
        .nest("/api/admin", admin::router())
        .with_state(state)
        .layer(TraceLayer::new_for_http());

    let listener = tokio::net::TcpListener::bind("0.0.0.0:8080").await?;
    axum::serve(listener, app).await?;
    Ok(())
}
```

> This skeleton is indicative: the `CurrentUser`/`AdminUser` extractors, CORS middleware, handlers and static file service are to be implemented in the corresponding modules. The session token is read from `Authorization: Bearer` or the `sid` cookie, SHA-256 hashed and verified against `sessions`.

---

## 7. Frontend

### 7.1 Stack

- **React 19 + TypeScript + Vite** (confirmed).
- **Tailwind CSS v4** + shadcn/Base UI components.
- **TanStack Query** for data, IndexedDB persistence.
- **TanStack Virtual** for long lists.
- **Zustand** or an external store + selectors for the player.
- `vite-plugin-pwa` for the manifest and service worker (PWA only).
- `idb-keyval` or Cache Storage for offline artwork/tracks.
- `lucide-react`, `sonner` for the UI.
- No unnecessarily heavy framework; keep the bundle size under control.

### 7.2 Screens

- **Login**: app username/password (Core account, not Navidrome). First admin created via `APP_SETUP_TOKEN`.
- **Home**: recently played, recently added, favorites, mixes, followed-artist releases.
- **Search**: local results + remote albums (MusicBrainz/Lidarr), Listen or Request action.
- **Library**: Albums / Artists / Tracks / Genres / Playlists / Downloads.
- **Album**: artwork, metadata, tracks, actions (play, favorite, queue, request if missing).
- **Artist**: bio, discography, owned/missing albums, follow.
- **Playlist**: edit, reorder, artwork.
- **Queue**: visible queue, play next, shuffle, history.
- **Now Playing**: full-screen, lyrics, controls, volume, quality, device.
- **Lyrics**: full-screen, current line, karaoke when timings exist.
- **Requests**: in-progress album requests, statuses.
- **Account**: profile, change password, logout.
- **Settings**: theme, streaming quality, cache, devices, preferences.
- **Admin** (admin role): users, sessions, requests, library/scan, system, audit.
- **Car mode**: simplified touch UI, large buttons, landscape.

### 7.3 Multi-user and client-side authentication

- Login with Core accounts (not Navidrome accounts).
- **PWA**: httpOnly cookie set by the Core; no token in JS. `credentials: 'include'` on same-origin fetches.
- **Tauri**: Bearer token returned on login, stored in the OS keychain (via Rust/keyring or the stronghold plugin), sent in `Authorization: Bearer`; never in localStorage.
- A single API client abstracts the auth mode (cookie vs Bearer).
- TanStack Query keys prefixed by `user_id` (`['user', userId, 'home']`, etc.).
- IndexedDB/Cache Storage: namespaced by `user_id` or fully purged on logout.
- On logout: delete the token (Tauri), clear local caches, reset the player/queue store, close WebSockets.
- Theme preferences can sync via `/api/preferences`; per-user localStorage fallback.
- No other user's data in the UI after switching accounts.
- Admin screens hidden from non-admins; real protection lives in the API (`AdminUser`).

### 7.4 Audio player

- Two `<audio>` elements + two Web Audio gain nodes:
  - the active deck plays;
  - the idle deck preloads the next track;
  - swap a few milliseconds before the end → **gapless**.
- **Crossfade**: gain ramp between decks.
- **ReplayGain**: apply gain through a `GainNode` from available metadata (OpenSubsonic/tags); server/transcoding fallback.
- **10-band EQ**: `BiquadFilterNode` chain.
- **Media Session API**: metadata, play/pause, next/prev, seek.
- **Web Audio and CORS**:
  - in the PWA, audio is same-origin through the Core: nothing to do;
  - in Tauri (embedded SPA), audio is cross-origin: `<audio crossOrigin="anonymous">`, the Core returns `Access-Control-Allow-Origin` for the Tauri origin and exposes the required headers; test WebKitGTK/WKWebView/WebView2.
- **Codecs**: provide a transcoded Opus/MP3 fallback via Navidrome; test WebKitGTK and Safari.
- **Tauri desktop**: optional **mpv/libmpv** sidecar for advanced formats/gapless; the web keeps Web Audio.

### 7.5 Pioneer 2DIN theme / car mode

Principle: a "physical car stereo" theme, but modern; not an exact brand imitation.

**References received:**

- **[adainstarks/PioneerVFD](https://github.com/adainstarks/PioneerVFD)** (MIT, Spicetify JS/CSS, ~960 KB CSS, ~580 KB JS):
  - take: palette and `--pvfd-*` tokens, chrome faceplate structure, 15 tints, segment LCD, `FULL`/`ECO` modes, `PULSE`/`FACE`/full-screen ideas, `ATT`/`DIM`/`LST` behavior;
  - **decision (2026-12-26)**: the theme must match the original exactly, so its engine and CSS are now bundled unmodified apart from the patches in `scripts/sync-pioneervfd.mjs`. `engine/` gives them a Spicetify-compatible player API and `shell/` the DOM they target. They load only with the theme. The React reimplementation remains for car mode and small screens;
  - fonts: Musieer/Neuropol (Larabie Fonts, free for personal/commercial use but with redistribution conditions) and Google Fonts imported in `user.css`; prefer open-source fonts bundled via `@fontsource` for Tauri offline use, or comply with the licenses/attribution;
  - do not copy analytics/ad scripts.
- **[youxufkhan/carozerra](https://github.com/youxufkhan/carozerra)** (MIT, JS/Python/Kotlin, 148 ★):
  - client-side `.lkd` decoder: `decodeLKD` + `bmpToCanvas` in `web/player.js` (~30 KB); format `zLKD` → gzip (`DecompressionStream`) → tar → BMP 256×(N×64);
  - 83 `.lkd` clips (~11.6 MB total, max ~589 KB) in `assets/clips/`;
  - `web/styles.css` and `web/pioneer.webp` as faceplate/style inspiration;
  - do not copy the demo site's ads/analytics.

**Planned integration (Phase 3):**

- module `apps/web/src/features/theme/pioneer/`:
  - `tokens.css` / TS theme: chrome, LCD, cyan/amber, tint variants (cyan, teal, amber, orange, red, etc.);
  - `lkd.ts`: TypeScript port of the `carozerra` decoder (MIT attribution in the header);
  - `OelDisplay.tsx`: 256×64 canvas, nearest-neighbor rendering, CSS glow/scanlines, ~16.7 fps (60 ms/frame), pause when `prefers-reduced-motion`, offscreen or in `ECO` mode;
  - `pulse`: spectrum bars via Web Audio `AnalyserNode` (our player already routes audio through Web Audio; no desktop capture needed);
  - clips: load on demand (active clip + neighbor), IndexedDB / service worker cache; do not bundle all 83 clips at startup; lightweight default selection;
  - custom `.lkd` import later (drag & drop, size limit);
  - `THIRD-PARTY-NOTICES.md`: MIT notices for PioneerVFD + carozerra and font licenses.
- `carozerra`: the [carozerra.yousufkhan.uk](https://carozerra.yousufkhan.uk/) demo is the rendering reference.

**Design principles:**

- CSS tokens: charcoal/black background, surfaces, configurable amber/cyan accent, high-legibility text.
- Car mode:
  - landscape 800×480 / 1024×600;
  - large buttons (≥ 48 px), large text;
  - touch navigation, physical buttons/rotary encoder support possible;
  - main screen: source, track, artist, artwork, seek, volume, presets;
  - no hover-only interactions, no deep menus;
  - clock, network indicator, audio quality.
- Performance:
  - no `backdrop-filter`, no heavy blur;
  - limited Pioneer animations decoded via `carozerra` if rendering stays lightweight;
  - visualizer disabled by default in car mode;
  - short transitions;
  - pre-resized artwork (300/600 px);
  - virtualized lists;
  - playback position in a separate ticker to avoid re-rendering lists.
- Theme configurable via JSON/CSS variables, stored in user preferences (and optionally import/export).
- Licenses: both repositories are MIT (keep copyright notices in `THIRD-PARTY-NOTICES.md`); check font licenses separately.

### 7.6 PWA and offline

- Manifest + icons + `display: standalone`.
- Service worker (PWA):
  - app shell;
  - cache-first artwork;
  - preload the next 2-3 tracks;
  - lyrics cache.
- IndexedDB for library data (TanStack persist) and optionally downloaded files.
- Full downloads: via the `download` endpoint/cache, local storage (OPFS/IndexedDB on the web, filesystem in Tauri); only for your own library content.
- In Tauri, the SPA is already embedded: no service worker needed; use native cache, filesystem and a local database (IndexedDB/OPFS) for offline use.

### 7.7 Native / web adapter

A `native.ts` module detects the environment:

```ts
export const isTauri = "__TAURI_INTERNALS__" in window;

export async function setMediaMetadata(meta: TrackMeta) {
  if (isTauri) {
    // dynamic import of Tauri plugins / MPRIS
    return;
  }
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata(meta);
  }
}
```

Native features with web fallbacks:

| Feature | Web | Tauri |
|---|---|---|
| Media keys | Media Session API | MPRIS / media plugin |
| Notifications | Notification API | notification plugin |
| Downloads | Cache Storage/OPFS | native filesystem |
| Global shortcuts | no | global-shortcut plugin |
| Tray | no | Tauri |
| Discord RPC | no | optional |
| Updates | service worker | updater plugin |
| Token storage | httpOnly cookie | OS keychain |

---

## 8. Tauri 2 — Option B: embedded SPA

### 8.1 Principle

- The React SPA is built with Vite and then **embedded in the Tauri binary** (`frontendDist`).
- The app starts without network access, with the complete UI.
- API calls, audio and artwork come from the **remote Core** (`https://music.example.com`): these are **cross-origin** requests.
- In dev: `devUrl` points to Vite (`http://localhost:5173`) and the API to `http://localhost:8080`.
- In production: Tauri origin (`tauri://localhost` on Linux/macOS, `http://tauri.localhost` on Windows) → remote Core.

### 8.2 Technical consequences

- **API configuration**: `VITE_API_BASE_URL` at build time, or runtime configuration stored in the Tauri store; the user does not enter arbitrary URLs (server fixed by deployment). Provide a settings screen for self-hosting if needed.
- **CORS**: the Core explicitly allows Tauri origins (`tauri://localhost`, `http://tauri.localhost`) and dev (`http://localhost:5173`); limited methods and headers; `Authorization` allowed.
- **Authentication**:
  - login → the Core returns an opaque **Bearer token** (only to allowed Tauri origins);
  - the Tauri client stores this token in the **OS keychain** (via Rust/keyring or the stronghold plugin), not in localStorage;
  - every request sends `Authorization: Bearer <token>`;
  - logout/revocation: remove the local token + revoke the session on the Core side.
  - No cross-site cookies needed → avoids third-party cookie issues in WebViews.
- **Audio / Web Audio**:
  - `<audio crossOrigin="anonymous">`;
  - the Core returns `Access-Control-Allow-Origin` for the Tauri origin on `/api/stream` and `/api/cover`;
  - `Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length, Content-Type`;
  - `Range` and `OPTIONS` (preflight) supported;
  - test WebKitGTK, WKWebView and WebView2.
- **No service worker**: the SPA is local; use native cache / IndexedDB / filesystem for offline use.
- **Offline**:
  - app shell and UI load offline;
  - library data cached in IndexedDB (per user);
  - tracks downloaded into the app data directory;
  - session: token is cached; if the Core is unreachable, the cached user/config open the SPA in offline read-only mode; GET library data comes from IndexedDB; downloads play from local blobs; favorites, ratings and scrobbles are queued in IndexedDB and replayed when the Core returns; other mutations (requests, playlist edits) fail gracefully with an error.
- **Updates**: since the frontend is embedded, any UI change requires a new Tauri release (updater). No instant updates like Option A.
- **Tauri security**: tailored CSP, minimal capabilities, explicitly allowed plugins; the keychain token is only accessible to the app.
- **Multi-user**: one token per user; when switching accounts, delete the previous token from the keychain, purge IndexedDB/Cache Storage (or user namespaces), close WebSockets.

### 8.3 Why not Option A (loading the Core URL)?

Option A (a Tauri window pointing to the site hosted by the Core) is simpler, but it does not provide a real offline shell and turns Tauri into a simple webview of the site. Option B was chosen to have a real installable app that starts without network access, with a clear path to full offline support.

### 8.4 Plugins and integrations

- `tauri-plugin-http` (if needed), `store`, `fs`, `dialog`, `opener`, `notification`, `global-shortcut`, `updater`, `single-instance`.
- Secure storage: OS keyring / `tauri-plugin-stronghold` for the session token.
- MPRIS (Linux) via a Rust crate or plugin.
- Media keys / SMTC / Now Playing (Windows/macOS) depending on availability.
- Tray, auto-start, mini-player mode.
- Optional: Discord Rich Presence, floating mini-player.

### 8.5 Identical rendering: caveat

Tauri does not bundle Chromium:

- **Windows**: WebView2 (Chromium) → close to Chrome/Edge.
- **macOS**: WKWebView (Safari/WebKit).
- **Linux**: WebKitGTK (WebKit, different from Chrome/Firefox).

So "same code" does not mean "pixel-perfect everywhere". To maximize parity:

- bundled fonts, design tokens, standard CSS;
- avoid very recent features, use `@supports`;
- test Chrome/Firefox/Safari + WebKitGTK;
- provide audio codec fallbacks;
- if strictly identical rendering across all OSes is mandatory → Electron, or PWA only. For this project, PWA + Tauri remains the right trade-off.

---

## 9. Navidrome

### 9.1 Role

**Headless** music backend: library index, artwork, streaming, transcoding, scanning. Accessed by the Core through a **single service account** and the OpenSubsonic API.

### 9.2 Service account and users

- A dedicated Navidrome account, e.g. `7mi-service`, with access to the whole library; optional admin role to trigger scans from the Core admin.
- All library/stream calls use this account; app users do not have Navidrome accounts.
- Per-user data (favorites, ratings, playlists, history, mixes, devices, preferences) lives in the Core.
- The service account should only be used by the Core; do not use it in another client to avoid double scrobbles.
- If you later want each app user to have their own Navidrome data (sync with Navidrome UI or other Subsonic clients), add a "Navidrome link" mode: `users.navidrome_username` mapping + per-user token; this gives up 100% password management outside Navidrome.

### 9.3 Recommended configuration

- A single music folder, mounted read-only in Navidrome.
- Scheduled scans; a single pipeline writes to the library.
- Transcoding: Opus 192 by default, MP3 320, original depending on device and connection.
- Last.fm/ListenBrainz agent configured on the service account for similar songs, radio and external scrobbling.
- Smart playlists (beta) if used on the Navidrome side; otherwise mixes generated by the Core.
- Navidrome's experimental Jellyfin API (`Jellyfin.Enabled = true`) is not needed for this project, which uses OpenSubsonic.

### 9.4 OpenSubsonic endpoints used

Browsing (service account):

- `getArtists`, `getArtist`, `getArtistInfo2`
- `getAlbum`, `getAlbumList2`, `getAlbumInfo2`
- `getSong`, `getGenres`
- `search3`
- `getRandomSongs`, `getSimilarSongs2`

Playback (service account):

- `stream` (with `format`, `maxBitRate`)
- `download`
- `getCoverArt` (with `size`)
- `scrobble`
- `getLyricsBySongId` (if available) or LRCLIB fallback

Admin (optional, if the service account is admin):

- `getScanStatus`, `startScan`

Not used in V1 (managed by the Core):

- `star`, `setRating`, `getPlaylists`, `createPlaylist`, etc. → per-user Core tables.

### 9.5 Tags and quality

- MusicBrainz IDs (artist/album/track) to match requests and discovery.
- ReplayGain (track/album) for normalization.
- Embedded artwork or clean `cover.jpg` files.
- Lossless formats (FLAC) in the library; Opus/MP3 transcoding over the network.
- Use beets (or equivalent) for import/tagging, not the client.

### 9.6 Is Navidrome mandatory?

**No, not strictly. Jellyfin is not needed at all for this project.**

Navidrome is not required by the client: today it only provides the **library engine** (file scanning, tag reading, album/artist grouping, artwork, search, streaming, transcoding, Last.fm agent for similar songs). Users, favorites, ratings, playlists, history, mixes and admin are already in the Core.

| Option | What you get | Cost / limitations |
|---|---|---|
| **A. Keep Navidrome** (status quo) | Battle-tested scan/tags/transcoding/artwork/metadata; Subsonic API; fast delivery; compatible with the Subsonic ecosystem | One more service, a service account and an OpenSubsonic proxy to maintain; per-user data in the Core only |
| **B. Library built into the Core (Core-only)** | A single Rust binary + SQLite + `music/` folder; no Navidrome, no service account, no Subsonic proxy; admin manages scans and library | To implement: scanning (`walkdir` + `notify`), tags (`lofty`), artwork, SQLite/FTS5, Range streaming, `ffmpeg` transcoding (optional), search, lyrics; more work on edge cases (compilations, multi-disc, missing tags, large scans) |
| **C. Another music server** (gonic, LMS...) | Same role as Navidrome | Still a separate service; little benefit unless you need something specific |

**What Core-only means in practice:**

- `tracks`, `albums`, `artists`, `album_artists`, `genres`, `covers` tables + FTS5;
- incremental scan by `mtime`/size, `notify` watcher, manual rescan from the admin;
- `GET /api/stream/:trackId` resolving the ID to an allowed path under `MUSIC_DIR`, with `Range` and `Content-Type`; Opus/MP3 transcoding via `ffmpeg` on demand;
- artwork extracted from tags or folder files, resized and cached;
- FTS5 search, lyrics via tags/LRCLIB;
- Last.fm/ListenBrainz scrobbling directly from the Core (or local storage first);
- same multi-user model: everyone sees the same music folder, per-folder restrictions later;
- removal of the `subsonic/` modules, `service_accounts`, `md-5`, proxy and Navidrome config.

**Recommendation:** for the MVP, **keep Navidrome behind a `LibraryBackend` abstraction** (internal interface: search, album, artist, stream, cover, lyrics) to ship the client faster and benefit from a proven scanner. If you have not deployed Navidrome yet and want a single service, you can go straight to **Core-only**; in any case, the abstraction lets you replace Navidrome with the built-in engine later without touching the frontend.

---

## 10. Music requests and import

### 10.1 Search and action

- **Local search**: Navidrome `search3` (then FTS5).
- **Remote search**: MusicBrainz + Lidarr (artists, albums, release-groups).
- **Locally available** → **Listen** button.
- **Missing** → **Request** button (Lidarr).
- **Requested/in progress** → status and tracking.
- **Failed** → retry.

### 10.2 Lidarr

- Configuration: URL and API key via env; quality profile, metadata profile and root folder in the admin UI (default: the first of each in Lidarr).
- Search: `album/lookup` by MBID.
- Add: create the artist if needed without monitoring the rest of their catalog, add/monitor the album. The Core only unmonitors albums it monitored itself.
- Tracking: Lidarr queue, album status, history.
- Import: Lidarr drops files into `music/`; Navidrome scans and the album becomes available.
- Multi-user: each request carries the `user_id`; MBID deduplication; admin restriction via `APP_REQUESTS_ADMIN_ONLY`; quota via `users.request_quota`; optional admin approval.

### 10.3 Import and "download to library"

Recommended pipeline:

```text
legal source / purchase / free content
   -> staging folder
   -> verification (format, integrity)
   -> tags (beets, MusicBrainz, ReplayGain, artwork)
   -> atomic move into music/
   -> Navidrome scan
   -> verification / log
```

- The client must never write directly into the library.
- Lidarr can handle acquisition and import for music requests.
- Manual upload from the client can feed a "tagging inbox" (like lodesong) followed by an import job.
- Full downloads from the client only concern library content (cache/offline), not ripping third-party services.

### 10.4 Legal boundaries

- **Monochrome** is not a licensed streaming service: it is a client that proxies external sources (Tidal/Amazon), with a locked-down API and self-hosting restrictions. Do not integrate its backend.
- **Do not build** a "rip Monochrome → import → C411 torrent" pipeline. Redistributing copyrighted works without authorization is out of scope.
- "Missing album" features go through:
  - official previews (Deezer/iTunes/Spotify, 30 s);
  - purchase (Bandcamp/Qobuz) then import;
  - Lidarr request through your own legal sources;
  - free content (CC, public domain).
- Creating a `.torrent` is a neutral operation, but uploading to C411 must only involve content you own the rights to or that is freely licensed. C411 has its own upload tool (Atelier411) and rules to follow.

---

## 11. Deployment

### 11.1 Docker

Multi-stage build:

1. Frontend: Bun/Node + Vite build → `dist/` (served by the Core for the PWA, and copied into Tauri at build time).
2. Core: `cargo build --release` → binary.
3. Final image: binary + `dist/` + `ca-certificates`, non-root user, `/data` volume.

Example service:

```yaml
services:
  core:
    build: .
    restart: unless-stopped
    environment:
      APP_BASE_URL: https://music.example.com
      APP_DATABASE_URL: sqlite:///data/7mi.db?mode=rwc
      APP_SECRET_KEY: ${APP_SECRET_KEY}
      APP_SECURE_COOKIES: "true"
      APP_ALLOWED_ORIGINS: "tauri://localhost,http://tauri.localhost"
      APP_SETUP_TOKEN: ${APP_SETUP_TOKEN}
      APP_REGISTRATION_ENABLED: "false"
      APP_REQUESTS_ADMIN_ONLY: "false"
      NAVIDROME_URL: http://navidrome:4533
      NAVIDROME_SERVICE_USERNAME: 7mi-service
      NAVIDROME_SERVICE_PASSWORD: ${NAVIDROME_SERVICE_PASSWORD}
      LIDARR_URL: http://lidarr:8686
      LIDARR_API_KEY: ${LIDARR_API_KEY}
      MUSICBRAINZ_USER_AGENT: "7MI/0.1 (contact@example.com)"
      RUST_LOG: info
    volumes:
      - ./data:/data
    ports:
      - "8080:8080"
```

### 11.2 Reverse proxy

- Caddy/Traefik/Nginx for TLS.
- CORS handled by the Core (not by the proxy), or centralized if needed.
- `/api/stream`: `proxy_buffering off`, `proxy_request_buffering off`, Range, long timeout.
- `/api/devices/ws`: WebSocket upgrade.
- Compression only for text/JSON, never for audio.
- HSTS, CSP on the Core/proxy side.
- Backups: SQLite + covers folder + configuration.

### 11.3 Tauri builds

- The SPA is built with `VITE_API_BASE_URL=https://music.example.com` then copied into `apps/desktop` (`frontendDist`).
- GitHub Actions matrix Linux/macOS/Windows.
- Optional code signing (macOS/Windows).
- Tauri versioning and updater.
- Test CORS + keychain + WebKitGTK on a recent distro.

---

## 12. Roadmap

### Phase 0 — Foundation ✅

- [x] Rust workspace + `sevenmi-core` crate.
- [x] React/Vite + Tailwind + PWA frontend.
- [x] `/api/health`, config, SQLite, migrations.
- [x] Docker + dev reverse proxy + Tauri CORS.
- [x] Design tokens + UI shell.
- [x] **Titon** (Moon + Proto) monorepo (`root`, `core`, `web`, `infra`), task inheritance, cache + `.prototools` / `.protolock` toolchains.

### Phase 1 — Multi-user music MVP + admin ✅

- [x] First admin setup + Core auth (Argon2id, sessions, cookie/Bearer).
- [x] User CRUD, roles, activation/deactivation, password reset.
- [x] Admin: roles, quotas, session revocation.
- [x] `/admin` interface (users, sessions, system, audit).
- [x] Navidrome service account + OpenSubsonic proxy.
- [x] End-to-end `user_id` isolation + tests.
- [x] Simple home, albums, artists, `search3` search.
- [x] Streaming + artwork + cache + audio CORS.
- [x] Basic player, queue, play/pause/seek/next/prev.
- [x] Favorites, ratings, Core playlists.
- [x] Installable PWA + clean logout/account switching.

### Phase 2 — Listening quality ✅

- [x] Gapless dual decks + Web Audio.
- [x] ReplayGain, crossfade, EQ.
- [x] Navidrome/LRCLIB lyrics.
- [x] Core + Navidrome service scrobbling.
- [x] Media Session, keyboard, accessibility.
- [x] Service worker + artwork/next-track cache.
- [x] Tauri V1: embedded SPA, Bearer + keychain, audio CORS.

### Phase 3 — Spotify-like + 2DIN theme ✅

- [x] Local history + per-user daily mixes / discover / daylist (+ radio).
- [x] FTS5 search + filters.
- [x] Followed-artist releases.
- [x] 2DIN theme based on `adainstarks/PioneerVFD` (React tokens/faceplate).
- [x] Pioneer animations via `youxufkhan/carozerra` (`.lkd` decoder + clips).
- [x] Performance optimizations + bundle budget.

### Phase 4 — Music requests

- [x] Lidarr + MusicBrainz bridge.
- [x] Unified local/remote search.
- [x] Listen / Request buttons + statuses.
- [x] Per-user request attribution, quotas, deduplication, admin-only option.
- [x] Admin interface: request queue, retry, Lidarr connection test.
- [x] Import → Navidrome scan → album available.

### Phase 5 — Comfort and full offline ✅ (devices/remote control and Navidrome link deferred)

- [x] Full Tauri offline: library cache (IndexedDB per user), track downloads (blobs + local playback), mutation queue (favorites, ratings, scrobbles) replayed on reconnect, offline startup from cached config/user.
- [ ] Devices / remote control (deferred by decision on 2026-12-26): `/api/devices/ws` hub, state/heartbeat sync, remote commands, playback transfer, `/devices` screen.
- [x] Staging/beets import: admin upload (raw stream, size limit), `STAGING_DIR/inbox` watch folder, signature verification, optional beets (`BEETS_BINARY`/`BEETS_CONFIG`), atomic move into `MUSIC_DIR`, Navidrome scan, job log + audit + notifications.
- [x] In-app notification center (requests, followed-artist releases, imports). Native notifications and the Tauri updater were deferred by decision on 2026-12-26.
- [x] Mobile/touch polish (safe areas, larger touch targets, bottom player layout) + Linux CI job compiling the Tauri crate against WebKitGTK, manual checklist in `docs/webkitgtk-checklist.md`.
- [ ] Optional per-user "Navidrome link" mode (deferred by decision on 2026-12-26).

---

## 13. Open questions

- **Navidrome or library built into the Core?** Not decided: Navidrome is recommended for the MVP behind a `LibraryBackend` abstraction; Core-only alternative (built-in scan/tags/stream/transcoding) if a single service is the priority. Jellyfin is not needed.
- **User management**: Core as identity provider + Navidrome service account (or no service account with Core-only). Request quota period and admin approval are admin settings since Phase 4. Still to define: password policy.
- **Navidrome and auth**: if Navidrome is kept, the Core uses a service account; app users remain managed by the Core.
- **Tauri**: Option B selected (embedded SPA, Bearer + keychain, CORS). Phase 5 strategy: cached `/api/config` + user profile let the embedded SPA boot offline; GET responses cached in IndexedDB per user; downloaded tracks stored as blobs and played via `blob:` URLs; favorites/ratings/scrobbles queued in IndexedDB and replayed when Core is reachable; logout/401 purges everything.
- **2DIN theme**: implemented in Phase 3 (`features/theme/pioneer`: tokens, 15 tints, chrome faceplate, OEL canvas, `.lkd` decoder, 5 on-demand clips, IndexedDB/SW cache, `THIRD-PARTY-NOTICES.md`); references are `adainstarks/PioneerVFD` + `youxufkhan/carozerra` (MIT). Custom `.lkd` drag & drop import remains future work.
- **Search3 or FTS5 from the start?** `search3` fallback in V1; FTS5 active in Phase 3 once indexed via admin (`search_items` + `search_fts`, filters + fuzzy fallback).
- **Offline downloads**: personal library only; do not confuse with ripping third-party services.
- **Key backup/rotation**: document the `APP_SECRET_KEY` rotation procedure.
- **Per-user scrobbling**: V1 via the Navidrome service account; direct per-user Last.fm/ListenBrainz scrobbling to be studied in V3.
- **"Navidrome link" mode**: deferred (Phase 5 decision, 2026-12-26); future option if you want the app's favorites/playlists to show up in the Navidrome UI or use other Subsonic clients with the same accounts.

---

## 14. References

- [Navidrome](https://www.navidrome.org/)
- [Navidrome — Subsonic/OpenSubsonic API](https://www.navidrome.org/docs/developers/subsonic-api/)
- [OpenSubsonic](https://opensubsonic.netlify.app/)
- [Axum](https://github.com/tokio-rs/axum)
- [Tauri 2](https://v2.tauri.app/)
- [SQLx](https://github.com/launchbadge/sqlx)
- [lodesong](https://github.com/FindMalek/lodesong)
- [Monochrome](https://github.com/monochrome-music/monochrome)
- [Feishin](https://github.com/jeffvli/feishin)
- [Supersonic](https://github.com/supersonic-app/supersonic)
- [Finamp](https://github.com/finamp-app/finamp)
- [Gelly](https://github.com/Fingel/gelly)
- [Lidarr](https://lidarr.audio/)
- [MusicBrainz](https://musicbrainz.org/)
- [LRCLIB](https://lrclib.net/)
- [ListenBrainz](https://listenbrainz.org/)

### 2DIN theme references

- [adainstarks/PioneerVFD](https://github.com/adainstarks/PioneerVFD) — Pioneer VFD Spicetify theme (MIT)
- [youxufkhan/carozerra](https://github.com/youxufkhan/carozerra) — `.lkd` decoder + web player (MIT)
- [carozerra demo](https://carozerra.yousufkhan.uk/)
