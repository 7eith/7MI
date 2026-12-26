# WebKitGTK manual test checklist (Tauri 2 / Linux)

CI (`.github/workflows/ci.yml`, job `desktop-linux`) compiles the desktop crate
against WebKitGTK 4.1 on every push. Rendering, audio and native integrations
still need a manual pass on a recent distro (Ubuntu 24.04+, Fedora 40+).

## Setup

```bash
sudo apt-get install -y libwebkit2gtk-4.1-dev libgtk-3-dev libsoup-3.0-dev \
  libappindicator3-dev librsvg2-dev libsecret-1-dev libdbus-1-dev \
  gnome-keyring   # Secret Service for the Bearer token
VITE_API_BASE_URL=https://music.example.com pnpm --filter @7mi/web build
moon run desktop:build   # or: cargo run --manifest-path apps/desktop/src-tauri/Cargo.toml
```

## Checks

- [ ] Embedded SPA loads from `tauri://localhost` with the Core stopped (offline shell).
- [ ] Login returns a Bearer token (no cookie) and the token survives an app restart via Secret Service; logout removes it from the keyring.
- [ ] `/api/config` and `/api/auth/me` answer offline from cache; the app opens in read-only mode with the offline banner.
- [ ] `<audio crossOrigin="anonymous">` plays through the Core with CORS; `Range` seeking works; Web Audio graph (EQ, ReplayGain, analyser/PULSE) initialises.
- [ ] Downloaded tracks (Library → Downloads, download button on a track) play offline as `blob:` URLs; no network requests are needed.
- [ ] Library pages, favorites/ratings and playlist metadata remain readable offline (IndexedDB cache); favorites/ratings/scrobbles queued offline replay when the Core is back.
- [ ] Logout clears IndexedDB, Cache Storage and the keyring token; switching accounts shows no previous user data.
- [ ] Notifications bell shows unread count, marks read, clears; links navigate inside the SPA.
- [ ] Admin → Import uploads a FLAC/MP3, shows queued/processing/completed and the album appears after a Navidrome scan.
- [ ] Mobile/touch layout: responsive drawer, 44 px touch targets, bottom player safe-area padding (if running on a touch device).
- [ ] Media Session / MPRIS (if enabled by the desktop build) and keyboard shortcuts still work.

## Known WebKitGTK caveats

- No service worker in Tauri: offline caches are IndexedDB-based and shared by every tab of the app.
- Blob URLs are revoked on logout; restarting the app regenerates them from IndexedDB.
