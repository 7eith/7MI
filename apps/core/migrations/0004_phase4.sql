-- Phase 4: demandes de musique (MusicBrainz + Lidarr).
-- request_jobs existait depuis la Phase 1 sans être utilisée. Elle est reconstruite
-- pour partager une demande entre plusieurs comptes et survivre à la suppression
-- de son premier demandeur.

CREATE TABLE request_jobs_v4 (
    id              TEXT PRIMARY KEY,
    user_id         TEXT REFERENCES users(id) ON DELETE SET NULL, -- premier demandeur
    kind            TEXT NOT NULL DEFAULT 'music_album',
    external_id     TEXT NOT NULL,          -- MBID du release-group
    title           TEXT NOT NULL,
    artist          TEXT,
    year            INTEGER,
    release_type    TEXT,
    -- pending_approval | requested | processing | available | failed | rejected | cancelled
    state           TEXT NOT NULL,
    error_code      TEXT,
    error_detail    TEXT,                   -- message brut de Lidarr, réservé aux admins
    progress        INTEGER,                -- 0..100 pendant le téléchargement
    lidarr_album_id INTEGER,
    lidarr_managed  INTEGER NOT NULL DEFAULT 0, -- 1 si 7MI a activé la surveillance de l'album
    imported_at     INTEGER,                -- Lidarr a rangé les fichiers
    scan_at         INTEGER,                -- dernier scan Navidrome demandé
    album_id        TEXT,                   -- identifiant Navidrome une fois disponible
    decided_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    payload         TEXT,
    created_at      INTEGER NOT NULL,
    updated_at      INTEGER NOT NULL,
    UNIQUE (kind, external_id)
);

INSERT OR IGNORE INTO request_jobs_v4
    (id, user_id, kind, external_id, title, artist, state, payload, created_at, updated_at)
SELECT id, user_id, kind, external_id, title, artist, state, payload, created_at, updated_at
FROM request_jobs;

DROP TABLE request_jobs;
ALTER TABLE request_jobs_v4 RENAME TO request_jobs;
CREATE INDEX idx_request_jobs_state ON request_jobs(state);

-- Comptes associés à une demande. Une annulation garde la ligne (active = 0) :
-- elle compte toujours dans les quotas par jour ou par semaine.
CREATE TABLE request_watchers (
    job_id       TEXT NOT NULL REFERENCES request_jobs(id) ON DELETE CASCADE,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    active       INTEGER NOT NULL DEFAULT 1,
    requested_at INTEGER NOT NULL,
    PRIMARY KEY (job_id, user_id)
);
CREATE INDEX idx_request_watchers_user ON request_watchers(user_id, requested_at);

INSERT INTO request_watchers (job_id, user_id, requested_at)
SELECT id, user_id, created_at FROM request_jobs WHERE user_id IS NOT NULL;

UPDATE app_meta
SET value = '4', updated_at = CAST(strftime('%s', 'now') AS INTEGER)
WHERE key = 'schema_phase';
