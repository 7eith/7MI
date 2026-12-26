# 7MI desktop (Tauri 2 — Option B)

The React SPA in `apps/web` is embedded into the Tauri binary (`frontendDist`
points to `../../web/dist`). The app starts offline with the full UI; API, audio
and artwork come from the remote Core configured at build time through
`VITE_API_BASE_URL`.

## Authentication

- Login from a Tauri origin (`tauri://localhost` / `http://tauri.localhost`)
  returns an opaque Bearer token from the Core (never a cookie).
- `apps/web/src/lib/native.ts` stores/loads/clears that token through the Rust
  commands `store_session_token` / `load_session_token` / `clear_session_token`,
  backed by the OS keychain (`keyring` crate: Keychain, Credential Manager,
  Secret Service on Linux). The token is never written to `localStorage`.
- On logout or `401`, the token is cleared from the keychain and Core revokes
  the session.

> In `tauri dev` (Vite `http://localhost:5173`), the provisional origin is not a
> Tauri origin, so the Core issues a cookie instead of a Bearer token. For the
> full Bearer + keychain flow, build with `VITE_API_BASE_URL=https://music.example.com`
> (or use a production bundle) so the SPA runs under the Tauri custom protocol.

## Audio / CORS

The player uses `<audio crossOrigin="anonymous">` and Web Audio. The Core CORS
layer already allows the Tauri origins, exposes `Content-Range`,
`Accept-Ranges`, `Content-Length`, `Content-Type` and `ETag`, and supports
`Range` + `OPTIONS` preflight on `/api/stream/*` and `/api/cover/*`. No service
worker is used in Tauri (the shell and assets are local); offline library data
uses IndexedDB/Cache Storage namespaced per user.

## Prerequisites & commands

- Rust (`cargo` in `PATH`) + the Tauri CLI installed as a dev dependency of
  `@7mi/desktop` (managed by the pnpm workspace).
- Windows: WebView2 Runtime and MSVC Build Tools.
- Linux: `webkit2gtk-4.1`, `libayatana-appindicator3` and Secret Service
  (`gnome-keyring` / `keepassxc`).
- Build the SPA with the Core URL:

```bash
cd apps/web
VITE_API_BASE_URL=https://music.example.com pnpm build
moon run desktop:build
```

Development (from the repo root, with `pnpm install` done):

```bash
moon run core:dev     # terminal 1 — Core API
moon run desktop:dev  # terminal 2 — Tauri + Vite (beforeDevCommand)
# ou en une commande : pnpm desktop
```

The SPA opens immediately and shows a loading screen while the Core is
compiling/starting: `/api/config` is retried automatically until the Core
answers, then the app switches to the login/home screen. If the Core is still
unreachable after about two minutes a retry screen is shown.
