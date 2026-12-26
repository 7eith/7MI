use axum::{
    Json,
    extract::{Path, Query, State},
};
use futures_util::future::join_all;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::FromRow;

use crate::{
    auth::CurrentUser,
    crypto::now_unix,
    error::ApiError,
    integrations::{metadata::metadata_client, subsonic_client},
    requests,
    routes::requests::remote_artwork_url,
    state::AppState,
};

#[derive(Debug, Clone, FromRow, Serialize)]
pub struct FollowedArtist {
    pub artist_id: String,
    pub artist_name: String,
    pub mbid: Option<String>,
    pub cover_art: Option<String>,
    pub followed_at: i64,
}

#[derive(Deserialize)]
pub struct FollowRequest {
    pub artist_id: String,
    #[serde(default)]
    pub artist_name: Option<String>,
    #[serde(default)]
    pub mbid: Option<String>,
    #[serde(default)]
    pub following: Option<bool>,
}

#[derive(Serialize)]
pub struct FollowedRelease {
    pub id: String,
    pub artist_id: String,
    pub artist_name: String,
    pub title: String,
    pub year: Option<i64>,
    pub release_date: Option<String>,
    pub cover_art: Option<String>,
    pub artwork_url: Option<String>,
    pub album_id: Option<String>,
    pub mbid: Option<String>,
    pub source: &'static str,
    pub available: bool,
    pub release_type: Option<String>,
    pub request_state: Option<String>,
}

#[derive(Deserialize, Default)]
pub struct ReleasesQuery {
    pub limit: Option<usize>,
    #[serde(default)]
    pub refresh: Option<String>,
}

pub async fn list_follows(
    State(state): State<AppState>,
    current: CurrentUser,
) -> Result<Json<Value>, ApiError> {
    let rows: Vec<FollowedArtist> = sqlx::query_as(
        "SELECT artist_id, artist_name, mbid, cover_art, followed_at \
         FROM followed_artists WHERE user_id = ? ORDER BY followed_at DESC, artist_name ASC",
    )
    .bind(&current.user.id)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("liste artistes suivis", error))?;
    Ok(Json(json!({ "followed": rows })))
}

pub async fn toggle_follow(
    State(state): State<AppState>,
    current: CurrentUser,
    Json(payload): Json<FollowRequest>,
) -> Result<Json<Value>, ApiError> {
    let artist_id = validate_artist_id(&payload.artist_id)?;
    let existing: Option<FollowedArtist> = sqlx::query_as(
        "SELECT artist_id, artist_name, mbid, cover_art, followed_at \
         FROM followed_artists WHERE user_id = ? AND artist_id = ?",
    )
    .bind(&current.user.id)
    .bind(&artist_id)
    .fetch_optional(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("vérification suivi artiste", error))?;

    let following = payload.following.unwrap_or(existing.is_none());

    if !following {
        sqlx::query("DELETE FROM followed_artists WHERE user_id = ? AND artist_id = ?")
            .bind(&current.user.id)
            .bind(&artist_id)
            .execute(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("retrait artiste suivi", error))?;
        return Ok(Json(json!({ "following": false, "follow": Value::Null })));
    }

    let mut artist_name = payload
        .artist_name
        .map(|value| clean_text(&value))
        .filter(|value| !value.is_empty());
    let mut mbid = payload
        .mbid
        .map(|value| validate_mbid(&value))
        .transpose()?
        .flatten();
    let mut cover_art = existing.as_ref().and_then(|row| row.cover_art.clone());

    if (artist_name.is_none() || mbid.is_none() || cover_art.is_none())
        && let Ok(client) = subsonic_client(&state).await
        && let Ok((artist, _)) = client.get_artist(&artist_id).await
    {
        artist_name = artist_name.or(Some(clean_text(&artist.name)).filter(|v| !v.is_empty()));
        mbid = mbid.or(non_empty(artist.music_brainz_id));
        cover_art = cover_art.or(artist.cover_art);
    }

    let artist_name = artist_name
        .or_else(|| existing.as_ref().map(|row| row.artist_name.clone()))
        .ok_or_else(|| {
            ApiError::bad_request(
                "artist_name_required",
                "artist_name is required when following a new artist",
            )
        })?;
    if artist_name.chars().count() > 200 {
        return Err(ApiError::bad_request(
            "invalid_artist_name",
            "Artist name is limited to 200 characters",
        ));
    }
    let mbid = mbid.or_else(|| existing.as_ref().and_then(|row| row.mbid.clone()));
    let now = now_unix();

    sqlx::query(
        "INSERT INTO followed_artists (user_id, artist_id, artist_name, mbid, cover_art, followed_at) \
         VALUES (?, ?, ?, ?, ?, ?) \
         ON CONFLICT(user_id, artist_id) DO UPDATE SET \
           artist_name = excluded.artist_name, \
           mbid = COALESCE(excluded.mbid, followed_artists.mbid), \
           cover_art = COALESCE(excluded.cover_art, followed_artists.cover_art), \
           followed_at = CASE WHEN followed_artists.followed_at = excluded.followed_at \
                              THEN followed_artists.followed_at ELSE excluded.followed_at END",
    )
    .bind(&current.user.id)
    .bind(&artist_id)
    .bind(&artist_name)
    .bind(&mbid)
    .bind(&cover_art)
    .bind(existing.as_ref().map(|row| row.followed_at).unwrap_or(now))
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("enregistrement artiste suivi", error))?;

    let follow = FollowedArtist {
        artist_id,
        artist_name,
        mbid,
        cover_art,
        followed_at: existing.as_ref().map(|row| row.followed_at).unwrap_or(now),
    };
    Ok(Json(json!({ "following": true, "follow": follow })))
}

pub async fn unfollow(
    State(state): State<AppState>,
    current: CurrentUser,
    Path(artist_id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let artist_id = validate_artist_id(&artist_id)?;
    sqlx::query("DELETE FROM followed_artists WHERE user_id = ? AND artist_id = ?")
        .bind(&current.user.id)
        .bind(&artist_id)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("suppression artiste suivi", error))?;
    Ok(Json(json!({ "ok": true, "following": false })))
}

pub async fn follow_releases(
    State(state): State<AppState>,
    current: CurrentUser,
    Query(query): Query<ReleasesQuery>,
) -> Result<Json<Value>, ApiError> {
    let limit = query.limit.unwrap_or(30).clamp(1, 100);
    let refresh = matches!(query.refresh.as_deref(), Some("1" | "true" | "yes" | "on"));
    let follows: Vec<FollowedArtist> = sqlx::query_as(
        "SELECT artist_id, artist_name, mbid, cover_art, followed_at \
         FROM followed_artists WHERE user_id = ? ORDER BY followed_at DESC",
    )
    .bind(&current.user.id)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture artistes suivis", error))?;

    if follows.is_empty() {
        return Ok(Json(json!({
            "followed_count": 0,
            "releases": [],
            "warnings": [],
        })));
    }

    let mut releases: Vec<FollowedRelease> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut local_titles: std::collections::HashSet<(String, String)> =
        std::collections::HashSet::new();

    if let Ok(client) = subsonic_client(&state).await {
        let results = join_all(
            follows
                .iter()
                .map(|follow| client.get_artist(&follow.artist_id)),
        )
        .await;
        for (follow, result) in follows.iter().zip(results) {
            match result {
                Ok((_artist, albums)) => {
                    for album in albums {
                        local_titles
                            .insert((follow.artist_id.clone(), normalize_title(&album.name)));
                        releases.push(FollowedRelease {
                            id: format!("local:{}", album.id),
                            artist_id: follow.artist_id.clone(),
                            artist_name: follow.artist_name.clone(),
                            title: album.name,
                            year: album.year,
                            release_date: album.created.clone(),
                            cover_art: album.cover_art,
                            artwork_url: album.artwork_url,
                            album_id: Some(album.id),
                            mbid: album.music_brainz_id,
                            source: "library",
                            available: true,
                            release_type: Some("Album".to_string()),
                            request_state: None,
                        });
                    }
                }
                Err(error) => {
                    tracing::debug!(%error, artist_id = %follow.artist_id, "albums locaux indisponibles");
                }
            }
        }
    }

    let request_states = requests::states_by_mbid(&state).await?;
    let metadata = metadata_client(&state);
    for follow in &follows {
        let mut mbid = non_empty(follow.mbid.clone());
        if mbid.is_none() {
            match metadata.lookup_artist_mbid(&follow.artist_name).await {
                Ok(found) => {
                    if let Some(found) = found {
                        mbid = Some(found.clone());
                        let _ = sqlx::query(
                            "UPDATE followed_artists SET mbid = ? \
                             WHERE user_id = ? AND artist_id = ?",
                        )
                        .bind(&found)
                        .bind(&current.user.id)
                        .bind(&follow.artist_id)
                        .execute(&state.db)
                        .await;
                    }
                }
                Err(error) => {
                    warnings.push(format!(
                        "MusicBrainz lookup failed for {}: {error}",
                        follow.artist_name
                    ));
                }
            }
        }
        let Some(mbid) = mbid else {
            continue;
        };
        match metadata.artist_release_groups(&mbid, refresh).await {
            Ok(groups) => {
                for group in groups {
                    if local_titles
                        .contains(&(follow.artist_id.clone(), normalize_title(&group.title)))
                    {
                        continue;
                    }
                    let year = group
                        .first_release_date
                        .as_deref()
                        .and_then(|date| date.get(..4))
                        .and_then(|year| year.parse::<i64>().ok());
                    releases.push(FollowedRelease {
                        request_state: request_states.get(&group.id).cloned(),
                        id: format!("mb:{}", group.id),
                        artist_id: follow.artist_id.clone(),
                        artist_name: follow.artist_name.clone(),
                        title: group.title,
                        year,
                        release_date: group.first_release_date,
                        cover_art: None,
                        artwork_url: Some(remote_artwork_url(&group.id)),
                        album_id: None,
                        mbid: Some(group.id),
                        source: "musicbrainz",
                        available: false,
                        release_type: group.primary_type,
                    });
                }
            }
            Err(error) => warnings.push(format!(
                "MusicBrainz releases unavailable for {}: {error}",
                follow.artist_name
            )),
        }
    }

    releases.sort_by(|left, right| {
        right
            .release_date
            .cmp(&left.release_date)
            .then_with(|| right.year.cmp(&left.year))
            .then_with(|| left.title.to_lowercase().cmp(&right.title.to_lowercase()))
    });
    releases.truncate(limit);

    Ok(Json(json!({
        "followed_count": follows.len(),
        "releases": releases,
        "warnings": warnings,
    })))
}

fn validate_artist_id(value: &str) -> Result<String, ApiError> {
    let id = value.trim();
    if id.is_empty() || id.len() > 200 || id.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request("invalid_id", "Invalid identifier"));
    }
    Ok(id.to_string())
}

/// Navidrome renvoie un MBID vide pour les fichiers sans tag MusicBrainz.
fn non_empty(value: Option<String>) -> Option<String> {
    value.filter(|value| !value.trim().is_empty())
}

fn validate_mbid(value: &str) -> Result<Option<String>, ApiError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if trimmed.len() > 64
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(ApiError::bad_request(
            "invalid_mbid",
            "Invalid MusicBrainz identifier",
        ));
    }
    Ok(Some(trimmed.to_string()))
}

fn clean_text(value: &str) -> String {
    value
        .trim()
        .chars()
        .filter(|c| !c.is_control())
        .take(200)
        .collect()
}

fn normalize_title(value: &str) -> String {
    value
        .chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(|c| c.to_lowercase())
        .collect()
}
