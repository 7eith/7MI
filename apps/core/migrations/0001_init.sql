-- Phase 0: socle applicatif.
-- Les tables métier (users, sessions, plays, mixes, ...) arrivent en Phase 1.
CREATE TABLE IF NOT EXISTS app_meta (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO app_meta (key, value, updated_at)
VALUES ('schema_phase', '0', CAST(strftime('%s', 'now') AS INTEGER));
