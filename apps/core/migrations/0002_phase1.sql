-- Phase 1: authentification locale, sessions, compte de service Navidrome,
-- données utilisateur (favoris, notes, playlists, historique, préférences) et audit.

CREATE TABLE servers (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    base_url    TEXT NOT NULL,
    created_at  INTEGER NOT NULL
);

CREATE TABLE users (
    id                   TEXT PRIMARY KEY,
    username             TEXT NOT NULL UNIQUE,
    display_name         TEXT,
    password_hash        TEXT NOT NULL,
    role                 TEXT NOT NULL DEFAULT 'member',
    is_active            INTEGER NOT NULL DEFAULT 1,
    must_change_password INTEGER NOT NULL DEFAULT 0,
    request_quota        INTEGER,
    created_at           INTEGER NOT NULL,
    updated_at           INTEGER NOT NULL,
    last_login_at        INTEGER
);

CREATE TABLE sessions (
    token_hash   TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at   INTEGER NOT NULL,
    expires_at   INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    user_agent   TEXT,
    ip           TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE service_accounts (
    id           TEXT PRIMARY KEY,
    username     TEXT NOT NULL,
    token_enc    BLOB NOT NULL,
    salt         TEXT NOT NULL,
    updated_at   INTEGER NOT NULL
);

CREATE TABLE favorites (
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_kind    TEXT NOT NULL,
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
    kind         TEXT NOT NULL,
    for_date     TEXT NOT NULL,
    track_ids    TEXT NOT NULL,
    created_at   INTEGER NOT NULL
);
CREATE INDEX idx_mixes_user_date ON mixes(user_id, for_date);

CREATE TABLE request_jobs (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind         TEXT NOT NULL DEFAULT 'music_album',
    external_id  TEXT NOT NULL,
    title        TEXT NOT NULL,
    artist       TEXT,
    state        TEXT NOT NULL,
    payload      TEXT,
    created_at   INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL
);

CREATE TABLE devices (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    last_seen    INTEGER NOT NULL,
    state        TEXT
);

CREATE TABLE user_preferences (
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key          TEXT NOT NULL,
    value        TEXT NOT NULL,
    updated_at   INTEGER NOT NULL,
    PRIMARY KEY (user_id, key)
);

CREATE TABLE audit_log (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id TEXT,
    action        TEXT NOT NULL,
    target        TEXT,
    details       TEXT,
    ip            TEXT,
    created_at    INTEGER NOT NULL
);
CREATE INDEX idx_audit_created ON audit_log(created_at DESC);

UPDATE app_meta
SET value = '1', updated_at = CAST(strftime('%s', 'now') AS INTEGER)
WHERE key = 'schema_phase';
