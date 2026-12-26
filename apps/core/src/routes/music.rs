use axum::{
    Json,
    body::Body,
    extract::{Path, Query, State},
    http::{
        HeaderMap, HeaderValue, StatusCode,
        header::{
            ACCEPT_RANGES, CACHE_CONTROL, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE, ETAG,
            IF_NONE_MATCH, RANGE,
        },
    },
    response::{IntoResponse, Response},
};
use futures_util::{StreamExt, future::join_all};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::FromRow;

use crate::{
    audit,
    auth::{CurrentUser, MediaUser},
    crypto::{now_unix, now_unix_millis, sha256_hex},
    error::ApiError,
    integrations::{
        navidrome::{Album, Track},
        subsonic_client,
    },
    lyrics::resolve_lyrics,
    search::{self, SearchItem},
    state::AppState,
};

#[derive(Serialize)]
pub struct HomeResponse {
    pub recently_played: Vec<Track>,
    pub recently_added: Vec<Album>,
    pub frequent: Vec<Album>,
}

pub async fn home(
    State(state): State<AppState>,
    current: CurrentUser,
) -> Result<Json<HomeResponse>, ApiError> {
    let client = subsonic_client(&state).await?;
    let (recently_added, frequent) = tokio::try_join!(
        client.get_album_list2("newest", 12, 0),
        client.get_album_list2("frequent", 12, 0)
    )?;

    let recent_ids: Vec<(String,)> = sqlx::query_as(
        "SELECT track_id FROM plays WHERE user_id = ? ORDER BY played_at DESC LIMIT 40",
    )
    .bind(&current.user.id)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture historique home", error))?;

    let mut unique_ids: Vec<String> = Vec::new();
    for (track_id,) in recent_ids {
        if !unique_ids.contains(&track_id) {
            unique_ids.push(track_id);
        }
        if unique_ids.len() >= 8 {
            break;
        }
    }

    let results = join_all(unique_ids.iter().map(|id| client.get_song(id))).await;
    let recently_played = results.into_iter().filter_map(Result::ok).collect();

    Ok(Json(HomeResponse {
        recently_played,
        recently_added,
        frequent,
    }))
}

#[derive(Deserialize)]
pub struct AlbumListQuery {
    #[serde(rename = "type", default)]
    pub kind: Option<String>,
    pub size: Option<u32>,
    pub offset: Option<u32>,
}

const ALBUM_LIST_TYPES: &[&str] = &[
    "newest",
    "recent",
    "frequent",
    "random",
    "alphabeticalByName",
    "alphabeticalByArtist",
    "starred",
    "byYear",
    "byGenre",
];

pub async fn albums(
    State(state): State<AppState>,
    _current: CurrentUser,
    Query(query): Query<AlbumListQuery>,
) -> Result<Json<Value>, ApiError> {
    let kind = query.kind.unwrap_or_else(|| "newest".to_string());
    if !ALBUM_LIST_TYPES.contains(&kind.as_str()) {
        return Err(ApiError::bad_request(
            "invalid_album_list_type",
            "Unsupported album list type",
        ));
    }
    let size = query.size.unwrap_or(24).clamp(1, 100);
    let offset = query.offset.unwrap_or(0).min(100_000);

    let client = subsonic_client(&state).await?;
    let albums = client.get_album_list2(&kind, size, offset).await?;
    Ok(Json(json!({
        "type": kind,
        "size": size,
        "offset": offset,
        "albums": albums,
    })))
}

pub async fn album_detail(
    State(state): State<AppState>,
    _current: CurrentUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let id = clean_id(&id)?;
    let client = subsonic_client(&state).await?;
    let (album, tracks) = client.get_album(&id).await?;
    Ok(Json(json!({ "album": album, "tracks": tracks })))
}

pub async fn artists(
    State(state): State<AppState>,
    _current: CurrentUser,
) -> Result<Json<Value>, ApiError> {
    let client = subsonic_client(&state).await?;
    let artists = client.get_artists().await?;
    Ok(Json(json!({ "artists": artists })))
}

pub async fn artist_detail(
    State(state): State<AppState>,
    _current: CurrentUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let id = clean_id(&id)?;
    let client = subsonic_client(&state).await?;
    let (artist, albums) = client.get_artist(&id).await?;
    Ok(Json(json!({ "artist": artist, "albums": albums })))
}

pub async fn song_detail(
    State(state): State<AppState>,
    _current: CurrentUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let id = clean_id(&id)?;
    let client = subsonic_client(&state).await?;
    let song = client.get_song(&id).await?;
    Ok(Json(json!({ "song": song })))
}

#[derive(Deserialize)]
pub struct SearchQuery {
    #[serde(default, alias = "query")]
    pub q: Option<String>,
}

pub async fn search(
    State(state): State<AppState>,
    current: CurrentUser,
    Query(query): Query<SearchQuery>,
) -> Result<Json<Value>, ApiError> {
    let term = search::validate_query(&query.q.unwrap_or_default())?;
    if term.is_empty() {
        return Ok(Json(json!({ "query": "", "local": [], "remote": [] })));
    }

    // Phase 3 : l'index FTS5 local prend le relais dès qu'il a été construit.
    // Tant qu'il est vide, on conserve le repli OpenSubsonic `search3`.
    if search::is_indexed(&state).await? {
        let local = search::search_local(&state, &current.user.id, &term, 50).await?;
        return Ok(Json(json!({
            "query": term,
            "source": "fts5",
            "local": local,
            "remote": [],
        })));
    }

    let client = subsonic_client(&state).await?;
    let results = client.search3(&term, 5, 10, 10).await?;

    let mut local: Vec<SearchItem> = Vec::new();
    for artist in results.artists {
        local.push(SearchItem {
            id: artist.id,
            kind: "artist".to_string(),
            title: artist.name,
            artist: None,
            album: None,
            genre: None,
            format: None,
            duration: None,
            year: None,
            artwork_url: artist.artwork_url,
            available: true,
            request_state: None,
            action: "play",
        });
    }
    for album in results.albums {
        let album_name = album.name.clone();
        local.push(SearchItem {
            id: album.id,
            kind: "album".to_string(),
            title: album.name,
            artist: album.artist,
            album: Some(album_name),
            genre: album.genre,
            format: None,
            duration: None,
            year: album.year,
            artwork_url: album.artwork_url,
            available: true,
            request_state: None,
            action: "play",
        });
    }
    for track in results.tracks {
        local.push(SearchItem {
            id: track.id,
            kind: "track".to_string(),
            title: track.title,
            artist: track.artist,
            album: track.album,
            genre: track.genre,
            format: track.suffix.map(|value| value.to_ascii_lowercase()),
            duration: track.duration,
            year: track.year,
            artwork_url: track.artwork_url,
            available: true,
            request_state: None,
            action: "play",
        });
    }

    Ok(Json(json!({
        "query": term,
        "source": "search3",
        "local": local,
        "remote": [],
    })))
}

pub async fn genres(
    State(state): State<AppState>,
    _current: CurrentUser,
) -> Result<Json<Value>, ApiError> {
    let client = subsonic_client(&state).await?;
    let genres = client.get_genres().await?;
    Ok(Json(json!({ "genres": genres })))
}

#[derive(Deserialize)]
pub struct StreamQuery {
    #[serde(default)]
    pub format: Option<String>,
    #[serde(rename = "maxBitRate", alias = "max_bit_rate", default)]
    pub max_bit_rate: Option<u32>,
}

pub async fn stream(
    State(state): State<AppState>,
    _current: MediaUser,
    Path(id): Path<String>,
    headers: HeaderMap,
    Query(query): Query<StreamQuery>,
) -> Result<Response, ApiError> {
    let id = clean_id(&id)?;
    let format = match query.format {
        Some(value) => {
            let value = value.trim().to_ascii_lowercase();
            if value.is_empty()
                || value.len() > 10
                || !value.chars().all(|c| c.is_ascii_alphanumeric())
            {
                return Err(ApiError::bad_request(
                    "invalid_format",
                    "Unsupported stream format",
                ));
            }
            Some(value)
        }
        None => None,
    };
    let max_bit_rate = match query.max_bit_rate {
        Some(0) => None,
        Some(rate) if (8..=2000).contains(&rate) => Some(rate),
        Some(_) => {
            return Err(ApiError::bad_request(
                "invalid_bitrate",
                "maxBitRate must be between 8 and 2000",
            ));
        }
        None => None,
    };
    let range = headers
        .get(RANGE)
        .and_then(|value| value.to_str().ok())
        .map(ToOwned::to_owned);

    let client = subsonic_client(&state).await?;
    let upstream = client
        .stream(&id, format.as_deref(), max_bit_rate, range.as_deref())
        .await?;

    let status = upstream.status();
    let upstream_headers = upstream.headers().clone();
    let body_stream = upstream
        .bytes_stream()
        .map(|item| item.map_err(std::io::Error::other));

    let mut builder = Response::builder().status(status);
    for name in [
        CONTENT_TYPE,
        CONTENT_LENGTH,
        CONTENT_RANGE,
        ACCEPT_RANGES,
        ETAG,
        axum::http::header::LAST_MODIFIED,
    ] {
        if let Some(value) = upstream_headers.get(&name) {
            builder = builder.header(name, value);
        }
    }
    if upstream_headers.get(ACCEPT_RANGES).is_none() {
        builder = builder.header(ACCEPT_RANGES, "bytes");
    }
    builder = builder.header(CACHE_CONTROL, "private, no-store");

    builder
        .body(Body::from_stream(body_stream))
        .map_err(|error| ApiError::internal_from("construction réponse stream", error))
}

#[derive(Deserialize)]
pub struct CoverQuery {
    pub size: Option<u32>,
}

pub async fn cover(
    State(state): State<AppState>,
    _current: MediaUser,
    Path(id): Path<String>,
    headers: HeaderMap,
    Query(query): Query<CoverQuery>,
) -> Result<Response, ApiError> {
    let id = clean_id(&id)?;
    let size = query.size.unwrap_or(300);
    if !(32..=1200).contains(&size) {
        return Err(ApiError::bad_request(
            "invalid_size",
            "Cover size must be between 32 and 1200",
        ));
    }

    let cache_key = sha256_hex(&format!("cover:{id}:{size}"));
    let etag = format!("\"{}\"", &cache_key[..16]);
    let cache_dir = state.config.cache_dir.join("artwork");
    let bin_path = cache_dir.join(format!("{cache_key}.bin"));
    let meta_path = cache_dir.join(format!("{cache_key}.meta"));

    if let Some(if_none_match) = headers
        .get(IF_NONE_MATCH)
        .and_then(|value| value.to_str().ok())
        && if_none_match.trim() == etag
    {
        let mut response = StatusCode::NOT_MODIFIED.into_response();
        response.headers_mut().insert(
            ETAG,
            HeaderValue::from_str(&etag).unwrap_or_else(|_| HeaderValue::from_static("\"0\"")),
        );
        response.headers_mut().insert(
            CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=31536000, immutable"),
        );
        return Ok(response);
    }

    if let Ok(bytes) = std::fs::read(&bin_path) {
        let content_type = std::fs::read_to_string(&meta_path)
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| "image/jpeg".to_string());
        return image_response(bytes, &content_type, &etag);
    }

    let client = subsonic_client(&state).await?;
    let (bytes, content_type) = client.get_cover_art(&id, size).await?;
    if bytes.is_empty() {
        return Err(ApiError::not_found(
            "cover_not_found",
            "Cover art not found",
        ));
    }
    let content_type = content_type.unwrap_or_else(|| "image/jpeg".to_string());

    if let Err(error) = write_cache_file(&cache_dir, &cache_key, &bytes, &content_type) {
        tracing::warn!(%error, "écriture cache pochette impossible");
    }

    image_response(bytes.to_vec(), &content_type, &etag)
}

pub(crate) fn write_cache_file(
    dir: &std::path::Path,
    key: &str,
    bytes: &[u8],
    content_type: &str,
) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let tmp_bin = dir.join(format!("{key}.{}.tmp", std::process::id()));
    let tmp_meta = dir.join(format!("{key}.{}.meta.tmp", std::process::id()));
    std::fs::write(&tmp_bin, bytes)?;
    std::fs::write(&tmp_meta, content_type)?;
    std::fs::rename(&tmp_bin, dir.join(format!("{key}.bin")))?;
    std::fs::rename(&tmp_meta, dir.join(format!("{key}.meta")))?;
    Ok(())
}

pub(crate) fn image_response(
    bytes: Vec<u8>,
    content_type: &str,
    etag: &str,
) -> Result<Response, ApiError> {
    Response::builder()
        .status(StatusCode::OK)
        .header(CONTENT_TYPE, content_type)
        .header(CACHE_CONTROL, "public, max-age=31536000, immutable")
        .header(ETAG, etag)
        .body(Body::from(bytes))
        .map_err(|error| ApiError::internal_from("construction réponse pochette", error))
}

pub async fn lyrics(
    State(state): State<AppState>,
    _current: CurrentUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let id = clean_id(&id)?;
    let lyrics = resolve_lyrics(&state, &id).await?;
    if !lyrics.is_empty() {
        let text = lyrics.plain.clone().unwrap_or_else(|| {
            lyrics
                .lines
                .iter()
                .map(|line| line.text.as_str())
                .collect::<Vec<_>>()
                .join("\n")
        });
        if !text.trim().is_empty()
            && let Err(error) = search::update_track_lyrics(&state, &id, &text).await
        {
            tracing::debug!(%error, "mise à jour des paroles dans l'index FTS impossible");
        }
    }
    Ok(Json(json!({ "lyrics": lyrics })))
}

#[derive(Deserialize)]
pub struct ScrobbleRequest {
    pub track_id: String,
    #[serde(default)]
    pub album_id: Option<String>,
    #[serde(default)]
    pub artist_id: Option<String>,
    #[serde(default)]
    pub position_seconds: Option<i64>,
    #[serde(default)]
    pub submission: Option<bool>,
    #[serde(default)]
    pub completed: Option<bool>,
}

pub async fn scrobble(
    State(state): State<AppState>,
    current: CurrentUser,
    headers: HeaderMap,
    Json(payload): Json<ScrobbleRequest>,
) -> Result<Json<Value>, ApiError> {
    let track_id = clean_id(&payload.track_id)?;
    let submission = payload.submission.unwrap_or(true);
    let position = payload.position_seconds.map(|value| value.max(0));
    let completed = payload.completed.unwrap_or(true);

    // L'historique Core est la source de vérité : il est enregistré même si
    // Navidrome (scrobble externe) est momentanément injoignable.
    let mut play_id: Option<i64> = None;
    if submission {
        let result = sqlx::query(
            "INSERT INTO plays \
             (user_id, track_id, album_id, artist_id, played_at, position_seconds, completed) \
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&current.user.id)
        .bind(&track_id)
        .bind(clean_optional_id(payload.album_id))
        .bind(clean_optional_id(payload.artist_id))
        .bind(now_unix())
        .bind(position)
        .bind(completed)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("enregistrement écoute", error))?;
        play_id = Some(result.last_insert_rowid());
    }

    // Notification best-effort à Navidrome (now playing ou scrobble).
    match subsonic_client(&state).await {
        Ok(client) => {
            let time_ms = submission.then(now_unix_millis);
            if let Err(error) = client.scrobble(&track_id, submission, time_ms).await {
                tracing::warn!(%error, track_id, "scrobble Navidrome impossible");
            }
        }
        Err(error) => {
            tracing::warn!(
                code = error.code,
                "scrobble Navidrome ignoré — compte de service absent"
            );
        }
    }

    let ip = audit::client_ip(&headers);
    if submission {
        audit::record(
            &state.db,
            Some(&current.user.id),
            "play.scrobble",
            Some(&track_id),
            None,
            Some(&ip),
        )
        .await;
    }

    Ok(Json(json!({ "ok": true, "play_id": play_id })))
}

#[derive(Deserialize)]
pub struct HistoryQuery {
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[derive(Serialize, FromRow)]
pub struct HistoryEntry {
    pub id: i64,
    pub track_id: String,
    pub album_id: Option<String>,
    pub artist_id: Option<String>,
    pub played_at: i64,
    pub position_seconds: Option<i64>,
    pub completed: bool,
}

pub async fn history(
    State(state): State<AppState>,
    current: CurrentUser,
    Query(query): Query<HistoryQuery>,
) -> Result<Json<Value>, ApiError> {
    let limit = query.limit.unwrap_or(30).clamp(1, 100);
    let offset = query.offset.unwrap_or(0).max(0);
    let rows: Vec<HistoryEntry> = sqlx::query_as(
        "SELECT id, track_id, album_id, artist_id, played_at, position_seconds, completed \
         FROM plays WHERE user_id = ? ORDER BY played_at DESC, id DESC LIMIT ? OFFSET ?",
    )
    .bind(&current.user.id)
    .bind(limit)
    .bind(offset)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture historique", error))?;
    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM plays WHERE user_id = ?")
        .bind(&current.user.id)
        .fetch_one(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("comptage historique", error))?;
    Ok(Json(json!({
        "history": rows,
        "limit": limit,
        "offset": offset,
        "total": total,
    })))
}

fn clean_id(id: &str) -> Result<String, ApiError> {
    let id = id.trim();
    if id.is_empty() || id.len() > 200 || id.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request("invalid_id", "Invalid identifier"));
    }
    Ok(id.to_string())
}

fn clean_optional_id(id: Option<String>) -> Option<String> {
    id.and_then(|value| {
        let value = value.trim().to_string();
        if value.is_empty() || value.len() > 200 {
            None
        } else {
            Some(value)
        }
    })
}
