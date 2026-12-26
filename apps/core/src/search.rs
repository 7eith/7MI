use std::collections::{HashMap, HashSet};

use futures_util::future::join_all;
use serde::Serialize;
use sqlx::{FromRow, QueryBuilder, Sqlite};

use crate::{
    crypto::now_unix,
    error::ApiError,
    integrations::{navidrome::Track, subsonic_client},
    state::AppState,
};

const MAX_QUERY_CHARS: usize = 100;
const MAX_REINDEX_ALBUMS: u32 = 5_000;

#[derive(Debug, Clone, FromRow, Serialize)]
pub struct SearchMeta {
    pub id: i64,
    pub kind: String,
    pub ref_id: String,
    pub title: String,
    pub album: Option<String>,
    pub artist: Option<String>,
    pub year: Option<i64>,
    pub genre: Option<String>,
    pub format: Option<String>,
    pub duration: Option<i64>,
    pub artwork_url: Option<String>,
    pub cover_art: Option<String>,
    pub track_id: Option<String>,
    pub album_id: Option<String>,
    pub artist_id: Option<String>,
    pub lyrics: String,
    pub music_brainz_id: Option<String>,
    pub updated_at: i64,
}

impl SearchMeta {
    pub fn to_track(&self) -> Track {
        Track {
            id: self.ref_id.clone(),
            title: self.title.clone(),
            artist: self.artist.clone(),
            artist_id: self.artist_id.clone(),
            album: self.album.clone(),
            album_id: self.album_id.clone(),
            album_artist: self.artist.clone(),
            track_number: None,
            disc_number: None,
            year: self.year,
            genre: self.genre.clone(),
            duration: self.duration,
            bit_rate: None,
            size: None,
            content_type: None,
            suffix: self.format.clone(),
            cover_art: self.cover_art.clone(),
            artwork_url: self.artwork_url.clone(),
            play_count: None,
            replay_gain: None,
            music_brainz_id: self.music_brainz_id.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchItem {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub genre: Option<String>,
    pub format: Option<String>,
    pub duration: Option<i64>,
    pub year: Option<i64>,
    pub artwork_url: Option<String>,
    pub available: bool,
    pub request_state: Option<serde_json::Value>,
    pub action: &'static str,
}

impl From<SearchMeta> for SearchItem {
    fn from(meta: SearchMeta) -> Self {
        Self {
            id: meta.ref_id,
            kind: meta.kind,
            title: meta.title,
            artist: meta.artist,
            album: meta.album,
            genre: meta.genre,
            format: meta.format,
            duration: meta.duration,
            year: meta.year,
            artwork_url: meta.artwork_url,
            available: true,
            request_state: None,
            action: "play",
        }
    }
}

#[derive(Debug, Default, Clone, PartialEq)]
pub struct ParsedQuery {
    pub text_tokens: Vec<String>,
    pub artists: Vec<String>,
    pub albums: Vec<String>,
    pub titles: Vec<String>,
    pub genres: Vec<String>,
    pub formats: Vec<String>,
    pub kinds: Vec<String>,
    pub years: Vec<YearFilter>,
    pub liked: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub enum YearFilter {
    Exact(i64),
    Range(i64, i64),
    Gte(i64),
    Lte(i64),
    Gt(i64),
    Lt(i64),
}

pub fn parse_query(raw: &str) -> ParsedQuery {
    let mut parsed = ParsedQuery::default();
    for token in raw.split_whitespace() {
        let Some((field, value)) = token.split_once(':') else {
            if let Some(clean) = clean_token(token) {
                parsed.text_tokens.push(clean);
            }
            continue;
        };
        let value = value.trim();
        if value.is_empty() {
            continue;
        }
        match field.to_ascii_lowercase().as_str() {
            "artist" => parsed.artists.push(value.to_string()),
            "album" => parsed.albums.push(value.to_string()),
            "title" | "track" => parsed.titles.push(value.to_string()),
            "genre" => parsed.genres.push(value.to_string()),
            "format" => parsed.formats.push(value.to_ascii_lowercase()),
            "kind" => {
                let kind = value.to_ascii_lowercase();
                if matches!(kind.as_str(), "track" | "album" | "artist") {
                    parsed.kinds.push(kind);
                }
            }
            "is" => {
                let flag = value.to_ascii_lowercase();
                if flag == "liked" || flag == "favorite" || flag == "favourite" {
                    parsed.liked = true;
                }
            }
            "year" => {
                if let Some(filter) = parse_year(value) {
                    parsed.years.push(filter);
                }
            }
            _ => {
                // Champ inconnu : traité comme du texte libre pour rester tolérant.
                if let Some(clean) = clean_token(token) {
                    parsed.text_tokens.push(clean);
                }
            }
        }
    }
    parsed
}

fn parse_year(value: &str) -> Option<YearFilter> {
    let value = value.trim();
    for (prefix, ctor) in [
        (">=", YearFilter::Gte as fn(i64) -> YearFilter),
        ("<=", YearFilter::Lte as fn(i64) -> YearFilter),
        (">", YearFilter::Gt as fn(i64) -> YearFilter),
        ("<", YearFilter::Lt as fn(i64) -> YearFilter),
    ] {
        if let Some(rest) = value.strip_prefix(prefix)
            && let Ok(year) = rest.trim().parse::<i64>()
        {
            return Some(ctor(year));
        }
    }
    if let Some((from, to)) = value.split_once('-')
        && let (Ok(from), Ok(to)) = (from.trim().parse::<i64>(), to.trim().parse::<i64>())
    {
        return Some(YearFilter::Range(from.min(to), from.max(to)));
    }
    value.parse::<i64>().ok().map(YearFilter::Exact)
}

fn clean_token(token: &str) -> Option<String> {
    let cleaned: String = token
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_')
        .collect();
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

pub async fn is_indexed(state: &AppState) -> Result<bool, ApiError> {
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM search_items")
        .fetch_one(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("comptage index recherche", error))?;
    Ok(count > 0)
}

#[derive(Debug, Clone, Serialize)]
pub struct ReindexStats {
    pub items: usize,
    pub artists: usize,
    pub albums: usize,
    pub tracks: usize,
}

pub async fn reindex_library(state: &AppState) -> Result<ReindexStats, ApiError> {
    let client = subsonic_client(state).await?;

    let existing_lyrics: HashMap<String, String> = sqlx::query_as::<_, (String, String)>(
        "SELECT ref_id, lyrics FROM search_items WHERE kind = 'track' AND lyrics != ''",
    )
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture paroles index", error))?
    .into_iter()
    .collect();

    let artists = client.get_artists().await?;
    let mut docs: HashMap<(String, String), IndexDoc> = HashMap::new();
    for artist in artists {
        docs.insert(
            ("artist".to_string(), artist.id.clone()),
            IndexDoc {
                kind: "artist".to_string(),
                ref_id: artist.id.clone(),
                title: artist.name.clone(),
                album: None,
                artist: Some(artist.name.clone()),
                year: None,
                genre: None,
                format: None,
                duration: None,
                artwork_url: artist.artwork_url.clone(),
                cover_art: artist.cover_art.clone(),
                track_id: None,
                album_id: None,
                artist_id: Some(artist.id),
                lyrics: String::new(),
                music_brainz_id: artist.music_brainz_id,
            },
        );
    }

    let mut offset: u32 = 0;
    while offset < MAX_REINDEX_ALBUMS {
        let page = client
            .get_album_list2("alphabeticalByName", 100, offset)
            .await?;
        if page.is_empty() {
            break;
        }
        offset += page.len() as u32;
        for album in &page {
            docs.insert(
                ("album".to_string(), album.id.clone()),
                IndexDoc::from_album(album),
            );
        }
        for chunk in page.chunks(8) {
            let results = join_all(chunk.iter().map(|album| client.get_album(&album.id))).await;
            for result in results.into_iter().flatten() {
                let (album, tracks) = result;
                docs.insert(
                    ("album".to_string(), album.id.clone()),
                    IndexDoc::from_album(&album),
                );
                for track in tracks {
                    let lyrics = existing_lyrics.get(&track.id).cloned().unwrap_or_default();
                    docs.entry(("track".to_string(), track.id.clone()))
                        .or_insert_with(|| IndexDoc::from_track(&track, lyrics));
                }
            }
        }
        if page.len() < 100 {
            break;
        }
    }

    let mut docs: Vec<IndexDoc> = docs.into_values().collect();
    docs.sort_by(|left, right| {
        left.kind
            .cmp(&right.kind)
            .then_with(|| left.ref_id.cmp(&right.ref_id))
    });

    let mut tx = state
        .db
        .begin()
        .await
        .map_err(|error| ApiError::internal_from("transaction réindexation", error))?;
    sqlx::query("DELETE FROM search_fts")
        .execute(&mut *tx)
        .await
        .map_err(|error| ApiError::internal_from("purge FTS", error))?;
    sqlx::query("DELETE FROM search_items")
        .execute(&mut *tx)
        .await
        .map_err(|error| ApiError::internal_from("purge métadonnées recherche", error))?;

    let now = now_unix();
    let mut artists_count = 0usize;
    let mut albums_count = 0usize;
    let mut tracks_count = 0usize;
    for (index, doc) in docs.iter().enumerate() {
        let id = (index + 1) as i64;
        match doc.kind.as_str() {
            "artist" => artists_count += 1,
            "album" => albums_count += 1,
            "track" => tracks_count += 1,
            _ => {}
        }
        insert_doc(&mut tx, id, doc, now).await?;
    }
    tx.commit()
        .await
        .map_err(|error| ApiError::internal_from("validation réindexation", error))?;

    Ok(ReindexStats {
        items: docs.len(),
        artists: artists_count,
        albums: albums_count,
        tracks: tracks_count,
    })
}

async fn insert_doc(
    tx: &mut sqlx::SqliteConnection,
    id: i64,
    doc: &IndexDoc,
    now: i64,
) -> Result<(), ApiError> {
    sqlx::query(
            "INSERT INTO search_items \
             (id, kind, ref_id, title, album, artist, year, genre, format, duration, \
              artwork_url, cover_art, track_id, album_id, artist_id, lyrics, music_brainz_id, updated_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(id)
        .bind(&doc.kind)
        .bind(&doc.ref_id)
        .bind(&doc.title)
        .bind(&doc.album)
        .bind(&doc.artist)
        .bind(doc.year)
        .bind(&doc.genre)
        .bind(&doc.format)
        .bind(doc.duration)
        .bind(&doc.artwork_url)
        .bind(&doc.cover_art)
        .bind(&doc.track_id)
        .bind(&doc.album_id)
        .bind(&doc.artist_id)
        .bind(&doc.lyrics)
        .bind(&doc.music_brainz_id)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(|error| ApiError::internal_from("insertion métadonnées recherche", error))?;

    sqlx::query(
        "INSERT INTO search_fts (rowid, kind, ref_id, title, album, artist, lyrics) \
             VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(id)
    .bind(&doc.kind)
    .bind(&doc.ref_id)
    .bind(&doc.title)
    .bind(&doc.album)
    .bind(&doc.artist)
    .bind(&doc.lyrics)
    .execute(&mut *tx)
    .await
    .map_err(|error| ApiError::internal_from("insertion index FTS", error))?;
    Ok(())
}

/// Ajoute un album et ses morceaux à l'index sans tout reconstruire.
pub async fn index_album(state: &AppState, album_id: &str) -> Result<(), ApiError> {
    if !is_indexed(state).await? {
        return Ok(());
    }
    let (album, tracks) = subsonic_client(state).await?.get_album(album_id).await?;
    let mut docs = vec![IndexDoc::from_album(&album)];
    docs.extend(
        tracks
            .iter()
            .map(|track| IndexDoc::from_track(track, String::new())),
    );

    let mut tx = state
        .db
        .begin()
        .await
        .map_err(|error| ApiError::internal_from("transaction indexation album", error))?;
    let now = now_unix();
    for doc in &docs {
        let known: Option<i64> =
            sqlx::query_scalar("SELECT id FROM search_items WHERE kind = ? AND ref_id = ?")
                .bind(&doc.kind)
                .bind(&doc.ref_id)
                .fetch_optional(&mut *tx)
                .await
                .map_err(|error| ApiError::internal_from("lecture index album", error))?;
        if known.is_some() {
            continue;
        }
        let id: i64 = sqlx::query_scalar("SELECT COALESCE(MAX(id), 0) + 1 FROM search_items")
            .fetch_one(&mut *tx)
            .await
            .map_err(|error| ApiError::internal_from("identifiant index album", error))?;
        insert_doc(&mut tx, id, doc, now).await?;
    }
    tx.commit()
        .await
        .map_err(|error| ApiError::internal_from("validation indexation album", error))
}

struct IndexDoc {
    kind: String,
    ref_id: String,
    title: String,
    album: Option<String>,
    artist: Option<String>,
    year: Option<i64>,
    genre: Option<String>,
    format: Option<String>,
    duration: Option<i64>,
    artwork_url: Option<String>,
    cover_art: Option<String>,
    track_id: Option<String>,
    album_id: Option<String>,
    artist_id: Option<String>,
    lyrics: String,
    music_brainz_id: Option<String>,
}

impl IndexDoc {
    fn from_album(album: &crate::integrations::navidrome::Album) -> Self {
        Self {
            kind: "album".to_string(),
            ref_id: album.id.clone(),
            title: album.name.clone(),
            album: Some(album.name.clone()),
            artist: album.artist.clone(),
            year: album.year,
            genre: album.genre.clone(),
            format: None,
            duration: album.duration,
            artwork_url: album.artwork_url.clone(),
            cover_art: album.cover_art.clone(),
            track_id: None,
            album_id: Some(album.id.clone()),
            artist_id: album.artist_id.clone(),
            lyrics: String::new(),
            music_brainz_id: album.music_brainz_id.clone(),
        }
    }

    fn from_track(track: &Track, lyrics: String) -> Self {
        Self {
            kind: "track".to_string(),
            ref_id: track.id.clone(),
            title: track.title.clone(),
            album: track.album.clone(),
            artist: track.artist.clone(),
            year: track.year,
            genre: track.genre.clone(),
            format: track
                .suffix
                .as_deref()
                .map(|value| value.trim().to_ascii_lowercase())
                .filter(|value| !value.is_empty()),
            duration: track.duration,
            artwork_url: track.artwork_url.clone(),
            cover_art: track.cover_art.clone(),
            track_id: Some(track.id.clone()),
            album_id: track.album_id.clone(),
            artist_id: track.artist_id.clone(),
            lyrics,
            music_brainz_id: track.music_brainz_id.clone(),
        }
    }
}

pub fn validate_query(raw: &str) -> Result<String, ApiError> {
    let term = raw.trim();
    if term.chars().count() > MAX_QUERY_CHARS {
        return Err(ApiError::bad_request(
            "query_too_long",
            "Search query is limited to 100 characters",
        ));
    }
    Ok(term.to_string())
}

pub async fn search_local(
    state: &AppState,
    user_id: &str,
    raw_query: &str,
    limit: i64,
) -> Result<Vec<SearchItem>, ApiError> {
    let parsed = parse_query(raw_query);
    let limit = limit.clamp(1, 100);

    let mut rows = if parsed.text_tokens.is_empty() {
        let mut qb = QueryBuilder::<Sqlite>::new(
            "SELECT m.id, m.kind, m.ref_id, m.title, m.album, m.artist, m.year, m.genre, \
                    m.format, m.duration, m.artwork_url, m.cover_art, m.track_id, m.album_id, \
                    m.artist_id, m.lyrics, m.music_brainz_id, m.updated_at \
             FROM search_items m WHERE 1 = 1",
        );
        apply_sql_filters(&mut qb, &parsed, user_id);
        qb.push(" ORDER BY CASE m.kind WHEN 'artist' THEN 0 WHEN 'album' THEN 1 ELSE 2 END, m.ref_id LIMIT ");
        qb.push_bind(limit);
        qb.build_query_as::<SearchMeta>()
            .fetch_all(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("recherche locale", error))?
    } else {
        let fts = parsed
            .text_tokens
            .iter()
            .map(|token| format!("{token}*"))
            .collect::<Vec<_>>()
            .join(" AND ");
        let mut qb = QueryBuilder::<Sqlite>::new(
            "SELECT m.id, m.kind, m.ref_id, m.title, m.album, m.artist, m.year, m.genre, \
                    m.format, m.duration, m.artwork_url, m.cover_art, m.track_id, m.album_id, \
                    m.artist_id, m.lyrics, m.music_brainz_id, m.updated_at \
             FROM search_fts f JOIN search_items m ON m.id = f.rowid \
             WHERE search_fts MATCH ",
        );
        qb.push_bind(fts);
        apply_sql_filters(&mut qb, &parsed, user_id);
        qb.push(
            " ORDER BY CASE m.kind WHEN 'artist' THEN 0 WHEN 'album' THEN 1 ELSE 2 END, \
              bm25(search_fts), m.ref_id LIMIT ",
        );
        qb.push_bind(limit);
        match qb.build_query_as::<SearchMeta>().fetch_all(&state.db).await {
            Ok(rows) => rows,
            Err(error) => {
                tracing::debug!(%error, query = raw_query, "requête FTS invalide — repli");
                Vec::new()
            }
        }
    };

    if rows.is_empty() && !parsed.text_tokens.is_empty() {
        rows = fuzzy_fallback(state, user_id, &parsed, limit).await?;
    }

    Ok(rows.into_iter().map(SearchItem::from).collect())
}

fn apply_sql_filters(qb: &mut QueryBuilder<Sqlite>, parsed: &ParsedQuery, user_id: &str) {
    for artist in &parsed.artists {
        qb.push(" AND m.artist LIKE ");
        qb.push_bind(like_pattern(artist));
        qb.push(" ESCAPE '\\'");
    }
    for album in &parsed.albums {
        qb.push(" AND m.album LIKE ");
        qb.push_bind(like_pattern(album));
        qb.push(" ESCAPE '\\'");
    }
    for title in &parsed.titles {
        qb.push(" AND m.title LIKE ");
        qb.push_bind(like_pattern(title));
        qb.push(" ESCAPE '\\'");
    }
    for genre in &parsed.genres {
        qb.push(" AND m.genre LIKE ");
        qb.push_bind(like_pattern(genre));
        qb.push(" ESCAPE '\\'");
    }
    for format in &parsed.formats {
        qb.push(" AND LOWER(COALESCE(m.format, '')) = ");
        qb.push_bind(format);
    }
    if !parsed.kinds.is_empty() {
        qb.push(" AND m.kind IN (");
        let mut separated = qb.separated(", ");
        for kind in &parsed.kinds {
            separated.push_bind(kind.clone());
        }
        separated.push_unseparated(")");
    }
    for year in &parsed.years {
        match year {
            YearFilter::Exact(value) => {
                qb.push(" AND m.year = ");
                qb.push_bind(*value);
            }
            YearFilter::Range(from, to) => {
                qb.push(" AND m.year BETWEEN ");
                qb.push_bind(*from);
                qb.push(" AND ");
                qb.push_bind(*to);
            }
            YearFilter::Gte(value) => {
                qb.push(" AND m.year >= ");
                qb.push_bind(*value);
            }
            YearFilter::Lte(value) => {
                qb.push(" AND m.year <= ");
                qb.push_bind(*value);
            }
            YearFilter::Gt(value) => {
                qb.push(" AND m.year > ");
                qb.push_bind(*value);
            }
            YearFilter::Lt(value) => {
                qb.push(" AND m.year < ");
                qb.push_bind(*value);
            }
        }
    }
    if parsed.liked {
        qb.push(" AND EXISTS (SELECT 1 FROM favorites fav WHERE fav.user_id = ");
        qb.push_bind(user_id.to_string());
        qb.push(" AND fav.item_kind = m.kind AND fav.item_id = m.ref_id)");
    }
}

fn like_pattern(value: &str) -> String {
    let escaped = value
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    format!("%{escaped}%")
}

async fn fuzzy_fallback(
    state: &AppState,
    user_id: &str,
    parsed: &ParsedQuery,
    limit: i64,
) -> Result<Vec<SearchMeta>, ApiError> {
    let candidates: Vec<SearchMeta> = sqlx::query_as(
        "SELECT m.id, m.kind, m.ref_id, m.title, m.album, m.artist, m.year, m.genre, \
                m.format, m.duration, m.artwork_url, m.cover_art, m.track_id, m.album_id, \
                m.artist_id, m.lyrics, m.music_brainz_id, m.updated_at \
         FROM search_items m ORDER BY m.id LIMIT 2000",
    )
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("repli recherche floue", error))?;

    let liked: HashSet<(String, String)> = if parsed.liked {
        sqlx::query_as::<_, (String, String)>(
            "SELECT item_kind, item_id FROM favorites WHERE user_id = ?",
        )
        .bind(user_id)
        .fetch_all(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("favoris recherche floue", error))?
        .into_iter()
        .collect()
    } else {
        HashSet::new()
    };

    let mut scored: Vec<(usize, usize, SearchMeta)> = Vec::new();
    for meta in candidates {
        if !matches_rust_filters(&meta, parsed, &liked) {
            continue;
        }
        let words: Vec<String> = format!(
            "{} {} {} {} {}",
            meta.title,
            meta.artist.clone().unwrap_or_default(),
            meta.album.clone().unwrap_or_default(),
            meta.genre.clone().unwrap_or_default(),
            meta.lyrics
        )
        .split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .map(|word| word.to_lowercase())
        .collect();
        let mut total_distance = 0usize;
        let mut matched = true;
        for token in &parsed.text_tokens {
            let token = token.to_lowercase();
            let best = words
                .iter()
                .map(|word| {
                    if word == &token || word.starts_with(&token) || token.starts_with(word) {
                        0
                    } else {
                        edit_distance(&token, word)
                    }
                })
                .min()
                .unwrap_or(usize::MAX);
            let threshold = if token.chars().count() <= 3 { 0 } else { 2 };
            if best > threshold {
                matched = false;
                break;
            }
            total_distance += best;
        }
        if matched {
            let kind_rank = match meta.kind.as_str() {
                "artist" => 0,
                "album" => 1,
                _ => 2,
            };
            scored.push((total_distance, kind_rank, meta));
        }
    }
    scored.sort_by(|left, right| {
        left.0
            .cmp(&right.0)
            .then_with(|| left.1.cmp(&right.1))
            .then_with(|| left.2.ref_id.cmp(&right.2.ref_id))
    });
    Ok(scored
        .into_iter()
        .take(limit as usize)
        .map(|(_, _, meta)| meta)
        .collect())
}

fn matches_rust_filters(
    meta: &SearchMeta,
    parsed: &ParsedQuery,
    liked: &HashSet<(String, String)>,
) -> bool {
    if parsed.liked && !liked.contains(&(meta.kind.clone(), meta.ref_id.clone())) {
        return false;
    }
    if !parsed.kinds.is_empty() && !parsed.kinds.iter().any(|kind| kind == &meta.kind) {
        return false;
    }
    let contains_ci = |haystack: &Option<String>, needle: &str| {
        haystack
            .as_deref()
            .map(|value| value.to_lowercase().contains(&needle.to_lowercase()))
            .unwrap_or(false)
    };
    if !parsed
        .artists
        .iter()
        .all(|needle| contains_ci(&meta.artist, needle))
    {
        return false;
    }
    if !parsed
        .albums
        .iter()
        .all(|needle| contains_ci(&meta.album, needle))
    {
        return false;
    }
    if !parsed
        .titles
        .iter()
        .all(|needle| contains_ci(&Some(meta.title.clone()), needle))
    {
        return false;
    }
    if !parsed
        .genres
        .iter()
        .all(|needle| contains_ci(&meta.genre, needle))
    {
        return false;
    }
    if !parsed.formats.is_empty() {
        let format = meta.format.clone().unwrap_or_default().to_lowercase();
        if !parsed.formats.iter().any(|candidate| candidate == &format) {
            return false;
        }
    }
    for filter in &parsed.years {
        let Some(year) = meta.year else {
            return false;
        };
        let ok = match filter {
            YearFilter::Exact(value) => year == *value,
            YearFilter::Range(from, to) => year >= *from && year <= *to,
            YearFilter::Gte(value) => year >= *value,
            YearFilter::Lte(value) => year <= *value,
            YearFilter::Gt(value) => year > *value,
            YearFilter::Lt(value) => year < *value,
        };
        if !ok {
            return false;
        }
    }
    true
}

/// Distance de Levenshtein simple (suffisante pour de petites fautes de frappe).
fn edit_distance(left: &str, right: &str) -> usize {
    let left: Vec<char> = left.chars().collect();
    let right: Vec<char> = right.chars().collect();
    let mut previous: Vec<usize> = (0..=right.len()).collect();
    let mut current = vec![0usize; right.len() + 1];
    for (i, lch) in left.iter().enumerate() {
        current[0] = i + 1;
        for (j, rch) in right.iter().enumerate() {
            let cost = usize::from(lch != rch);
            current[j + 1] = (previous[j + 1] + 1)
                .min(current[j] + 1)
                .min(previous[j] + cost);
        }
        std::mem::swap(&mut previous, &mut current);
    }
    previous[right.len()]
}

pub async fn update_track_lyrics(
    state: &AppState,
    track_id: &str,
    lyrics: &str,
) -> Result<(), sqlx::Error> {
    let row: Option<i64> =
        sqlx::query_scalar("SELECT id FROM search_items WHERE kind = 'track' AND ref_id = ?")
            .bind(track_id)
            .fetch_optional(&state.db)
            .await?;
    let Some(id) = row else {
        return Ok(());
    };
    sqlx::query("UPDATE search_items SET lyrics = ?, updated_at = ? WHERE id = ?")
        .bind(lyrics)
        .bind(now_unix())
        .bind(id)
        .execute(&state.db)
        .await?;
    sqlx::query("UPDATE search_fts SET lyrics = ? WHERE rowid = ?")
        .bind(lyrics)
        .bind(id)
        .execute(&state.db)
        .await?;
    Ok(())
}

/// Convertit une ligne de métadonnées en `Track` (utilisé par les mixes).
pub async fn track_meta_by_id(
    state: &AppState,
    track_id: &str,
) -> Result<Option<SearchMeta>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, kind, ref_id, title, album, artist, year, genre, format, duration, \
                artwork_url, cover_art, track_id, album_id, artist_id, lyrics, \
                music_brainz_id, updated_at \
         FROM search_items WHERE kind = 'track' AND ref_id = ?",
    )
    .bind(track_id)
    .fetch_optional(&state.db)
    .await
}

/// Toutes les pistes indexées (limité pour garder les mixes réactifs).
pub async fn indexed_tracks(state: &AppState, limit: i64) -> Result<Vec<SearchMeta>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, kind, ref_id, title, album, artist, year, genre, format, duration, \
                artwork_url, cover_art, track_id, album_id, artist_id, lyrics, \
                music_brainz_id, updated_at \
         FROM search_items WHERE kind = 'track' ORDER BY ref_id LIMIT ?",
    )
    .bind(limit)
    .fetch_all(&state.db)
    .await
}

pub async fn index_stats(state: &AppState) -> Result<serde_json::Value, ApiError> {
    let rows: Vec<(String, i64)> =
        sqlx::query_as("SELECT kind, COUNT(*) FROM search_items GROUP BY kind")
            .fetch_all(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("statistiques index", error))?;
    let mut artists = 0i64;
    let mut albums = 0i64;
    let mut tracks = 0i64;
    for (kind, count) in rows {
        match kind.as_str() {
            "artist" => artists = count,
            "album" => albums = count,
            "track" => tracks = count,
            _ => {}
        }
    }
    let updated_at: Option<i64> = sqlx::query_scalar("SELECT MAX(updated_at) FROM search_items")
        .fetch_one(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("date index", error))?;
    Ok(serde_json::json!({
        "items": artists + albums + tracks,
        "artists": artists,
        "albums": albums,
        "tracks": tracks,
        "indexed": artists + albums + tracks > 0,
        "updated_at": updated_at,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_filters_and_free_text() {
        let parsed =
            parse_query("daft punk artist:daft year:1990-2005 format:FLAC is:liked kind:track");
        assert_eq!(parsed.text_tokens, vec!["daft", "punk"]);
        assert_eq!(parsed.artists, vec!["daft"]);
        assert_eq!(parsed.formats, vec!["flac"]);
        assert!(parsed.liked);
        assert_eq!(parsed.kinds, vec!["track"]);
        assert_eq!(parsed.years, vec![YearFilter::Range(1990, 2005)]);
    }

    #[test]
    fn parses_year_operators() {
        assert_eq!(parse_query("year:>2020").years, vec![YearFilter::Gt(2020)]);
        assert_eq!(
            parse_query("year:>=2020").years,
            vec![YearFilter::Gte(2020)]
        );
        assert_eq!(
            parse_query("year:2001").years,
            vec![YearFilter::Exact(2001)]
        );
    }

    #[test]
    fn edit_distance_handles_typos() {
        assert_eq!(edit_distance("punk", "punx"), 1);
        assert_eq!(edit_distance("daft", "daft"), 0);
        assert_eq!(edit_distance("discovery", "discoery"), 1);
    }

    #[test]
    fn escapes_like_wildcards() {
        assert_eq!(like_pattern("100%_x"), "%100\\%\\_x%");
    }
}
