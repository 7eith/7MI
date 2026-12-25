# syntax=docker/dockerfile:1

# ── 1. Build de la PWA (React/Vite) ───────────────────────────────────
FROM node:22-bookworm-slim AS web-builder

WORKDIR /repo

RUN npm install -g pnpm@11.24.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json

RUN pnpm install --frozen-lockfile

COPY apps/web apps/web
RUN pnpm --filter @7mi/web build

# ── 2. Build du Core (Rust/Axum) ───────────────────────────────────────
FROM rust:1.98-bookworm AS core-builder

WORKDIR /repo

COPY Cargo.toml Cargo.lock ./
COPY apps/core/Cargo.toml apps/core/Cargo.toml

# Cache des dépendances : on compile un main vide, puis on copie les vraies sources.
RUN mkdir -p apps/core/src && echo 'fn main() {}' > apps/core/src/main.rs \
    && cargo build --release -p sevenmi-core --locked \
    && rm -rf apps/core/src

COPY apps/core apps/core
RUN cargo build --release -p sevenmi-core --locked

# ── 3. Image finale ───────────────────────────────────────────────────
FROM debian:bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --create-home --uid 10001 7mi \
    && mkdir -p /data/cache /app/web \
    && chown -R 7mi:7mi /data /app

COPY --from=core-builder /repo/target/release/sevenmi-core /usr/local/bin/sevenmi-core
COPY --from=web-builder /repo/apps/web/dist /app/web

USER 7mi

ENV APP_ENV=production \
    APP_BIND=0.0.0.0:8080 \
    APP_DATABASE_URL=sqlite:///data/7mi.db \
    APP_CACHE_DIR=/data/cache \
    WEB_DIST_DIR=/app/web

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8080/api/health || exit 1

CMD ["sevenmi-core"]
