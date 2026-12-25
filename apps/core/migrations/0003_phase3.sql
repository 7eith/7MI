-- Phase 3: recherche FTS5 locale, mixes persistés, artistes suivis, colonnes
-- d'affichage des mixes.

ALTER TABLE mixes ADD COLUMN title TEXT;
ALTER TABLE mixes ADD COLUMN description TEXT;
ALTER TABLE mixes ADD COLUMN meta TEXT;

CREATE TABLE search_items (
    id          INTEGER PRIMARY KEY,
    kind        TEXT NOT NULL,          -- artist | album | track
    ref_id      TEXT NOT NULL,
    title       TEXT NOT NULL,
    album       TEXT,
    artist      TEXT,
    year        INTEGER,
    genre       TEXT,
    format      TEXT,                   -- suffixe audio (flac, mp3, ...)
    duration    INTEGER,
    artwork_url TEXT,
    cover_art   TEXT,
    track_id    TEXT,
    album_id    TEXT,
    artist_id   TEXT,
    lyrics      TEXT NOT NULL DEFAULT '',
    music_brainz_id TEXT,
    updated_at  INTEGER NOT NULL,
    UNIQUE (kind, ref_id)
);
CREATE INDEX idx_search_items_kind ON search_items(kind);
CREATE INDEX idx_search_items_artist ON search_items(artist);
CREATE INDEX idx_search_items_genre ON search_items(genre);
CREATE INDEX idx_search_items_year ON search_items(year);

-- Index FTS5 global (catalogue partagé par le compte de service Navidrome).
-- rowid = search_items.id pour joindre les métadonnées sans duplication.
CREATE VIRTUAL TABLE search_fts USING fts5(
    kind, ref_id, title, album, artist, lyrics,
    tokenize = 'unicode61'
);

CREATE TABLE followed_artists (
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    artist_id   TEXT NOT NULL,
    artist_name TEXT NOT NULL,
    mbid        TEXT,
    cover_art   TEXT,
    followed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, artist_id)
);
CREATE INDEX idx_followed_artists_user ON followed_artists(user_id);

UPDATE app_meta
SET value = '3', updated_at = CAST(strftime('%s', 'now') AS INTEGER)
WHERE key = 'schema_phase';
