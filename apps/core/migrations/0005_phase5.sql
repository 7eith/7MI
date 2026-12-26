-- Phase 5 : boîte de réception (upload + dossier surveillé + beets), notifications in-app.

CREATE TABLE import_jobs (
    id          TEXT PRIMARY KEY,
    user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
    filename    TEXT NOT NULL,
    source_path TEXT NOT NULL,
    kind        TEXT NOT NULL DEFAULT 'upload',   -- upload | watch
    size_bytes  INTEGER NOT NULL DEFAULT 0,
    state       TEXT NOT NULL,                    -- queued | processing | completed | failed
    error       TEXT,
    dest_path   TEXT,
    beets       INTEGER NOT NULL DEFAULT 0,
    created_at  INTEGER NOT NULL,
    started_at  INTEGER,
    finished_at INTEGER,
    updated_at  INTEGER NOT NULL
);
CREATE INDEX idx_import_jobs_state ON import_jobs(state);
CREATE INDEX idx_import_jobs_created ON import_jobs(created_at DESC);
CREATE INDEX idx_import_jobs_source ON import_jobs(source_path);

CREATE TABLE notifications (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL,
    title       TEXT NOT NULL,
    body        TEXT,
    link        TEXT,
    data        TEXT,
    dedupe_key  TEXT,
    read_at     INTEGER,
    created_at  INTEGER NOT NULL
);
CREATE INDEX idx_notifications_user ON notifications(user_id, created_at DESC);
CREATE UNIQUE INDEX idx_notifications_dedupe
    ON notifications(user_id, dedupe_key)
    WHERE dedupe_key IS NOT NULL;

UPDATE app_meta
SET value = '5', updated_at = CAST(strftime('%s', 'now') AS INTEGER)
WHERE key = 'schema_phase';
