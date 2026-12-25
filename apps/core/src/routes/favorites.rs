use axum::{Json, extract::State};
use futures_util::future::join_all;
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::FromRow;

use crate::{
    auth::CurrentUser,
    crypto::now_unix,
    error::ApiError,
    integrations::{navidrome::Artist, subsonic_client},
    state::AppState,
};

const ITEM_KINDS: &[&str] = &["track", "album", "artist"];

#[derive(FromRow)]
struct FavoriteRow {
    item_kind: String,
    item_id: String,
    created_at: i64,
}

pub async fn list_favorites(
    State(state): State<AppState>,
    current: CurrentUser,
) -> Result<Json<Value>, ApiError> {
    let rows: Vec<FavoriteRow> = sqlx::query_as(
        "SELECT item_kind, item_id, created_at FROM favorites \
         WHERE user_id = ? ORDER BY created_at DESC LIMIT 200",
    )
    .bind(&current.user.id)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("liste favoris", error))?;

    let favorites: Vec<Value> = rows
        .iter()
        .map(|row| {
            json!({
                "kind": row.item_kind,
                "id": row.item_id,
                "created_at": row.created_at,
            })
        })
        .collect();

    let mut tracks = Vec::new();
    let mut albums = Vec::new();
    let mut artists: Vec<Artist> = Vec::new();

    if let Ok(client) = subsonic_client(&state).await {
        let track_ids: Vec<String> = rows
            .iter()
            .filter(|row| row.item_kind == "track")
            .map(|row| row.item_id.clone())
            .take(100)
            .collect();
        let album_ids: Vec<String> = rows
            .iter()
            .filter(|row| row.item_kind == "album")
            .map(|row| row.item_id.clone())
            .take(100)
            .collect();
        let artist_ids: Vec<String> = rows
            .iter()
            .filter(|row| row.item_kind == "artist")
            .map(|row| row.item_id.clone())
            .take(100)
            .collect();

        let track_results = join_all(track_ids.iter().map(|id| client.get_song(id))).await;
        tracks = track_results.into_iter().filter_map(Result::ok).collect();

        let album_results = join_all(album_ids.iter().map(|id| client.get_album(id))).await;
        albums = album_results
            .into_iter()
            .filter_map(Result::ok)
            .map(|(album, _)| album)
            .collect();

        let artist_results = join_all(artist_ids.iter().map(|id| client.get_artist(id))).await;
        artists = artist_results
            .into_iter()
            .filter_map(Result::ok)
            .map(|(artist, _)| artist)
            .collect();
    }

    Ok(Json(json!({
        "favorites": favorites,
        "tracks": tracks,
        "albums": albums,
        "artists": artists,
    })))
}

#[derive(Deserialize)]
pub struct FavoriteRequest {
    pub kind: String,
    pub id: String,
    #[serde(default)]
    pub favorite: Option<bool>,
}

pub async fn toggle_favorite(
    State(state): State<AppState>,
    current: CurrentUser,
    Json(payload): Json<FavoriteRequest>,
) -> Result<Json<Value>, ApiError> {
    let kind = validate_kind(&payload.kind)?;
    let id = validate_item_id(&payload.id)?;

    let existing: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM favorites WHERE user_id = ? AND item_kind = ? AND item_id = ?",
    )
    .bind(&current.user.id)
    .bind(kind)
    .bind(&id)
    .fetch_one(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("vérification favori", error))?;

    let favorited = payload.favorite.unwrap_or(existing == 0);
    if favorited {
        sqlx::query(
            "INSERT OR IGNORE INTO favorites (user_id, item_kind, item_id, created_at) \
             VALUES (?, ?, ?, ?)",
        )
        .bind(&current.user.id)
        .bind(kind)
        .bind(&id)
        .bind(now_unix())
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("ajout favori", error))?;
    } else {
        sqlx::query("DELETE FROM favorites WHERE user_id = ? AND item_kind = ? AND item_id = ?")
            .bind(&current.user.id)
            .bind(kind)
            .bind(&id)
            .execute(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("suppression favori", error))?;
    }

    Ok(Json(json!({
        "favorited": favorited,
        "kind": kind,
        "id": id,
    })))
}

pub async fn list_ratings(
    State(state): State<AppState>,
    current: CurrentUser,
) -> Result<Json<Value>, ApiError> {
    let rows: Vec<(String, String, i64, i64)> = sqlx::query_as(
        "SELECT item_kind, item_id, rating, updated_at FROM ratings \
         WHERE user_id = ? ORDER BY updated_at DESC LIMIT 500",
    )
    .bind(&current.user.id)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("liste notes", error))?;

    let ratings: Vec<Value> = rows
        .into_iter()
        .map(|(kind, id, rating, updated_at)| {
            json!({
                "kind": kind,
                "id": id,
                "rating": rating,
                "updated_at": updated_at,
            })
        })
        .collect();
    Ok(Json(json!({ "ratings": ratings })))
}

#[derive(Deserialize)]
pub struct RatingRequest {
    pub kind: String,
    pub id: String,
    pub rating: i64,
}

pub async fn set_rating(
    State(state): State<AppState>,
    current: CurrentUser,
    Json(payload): Json<RatingRequest>,
) -> Result<Json<Value>, ApiError> {
    let kind = validate_kind(&payload.kind)?;
    let id = validate_item_id(&payload.id)?;
    if !(0..=5).contains(&payload.rating) {
        return Err(ApiError::bad_request(
            "invalid_rating",
            "Rating must be between 0 and 5",
        ));
    }

    if payload.rating == 0 {
        sqlx::query("DELETE FROM ratings WHERE user_id = ? AND item_kind = ? AND item_id = ?")
            .bind(&current.user.id)
            .bind(kind)
            .bind(&id)
            .execute(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("suppression note", error))?;
    } else {
        sqlx::query(
            "INSERT INTO ratings (user_id, item_kind, item_id, rating, updated_at) \
             VALUES (?, ?, ?, ?, ?) \
             ON CONFLICT(user_id, item_kind, item_id) DO UPDATE SET \
               rating = excluded.rating, updated_at = excluded.updated_at",
        )
        .bind(&current.user.id)
        .bind(kind)
        .bind(&id)
        .bind(payload.rating)
        .bind(now_unix())
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("enregistrement note", error))?;
    }

    Ok(Json(json!({
        "kind": kind,
        "id": id,
        "rating": payload.rating,
    })))
}

fn validate_kind(kind: &str) -> Result<&'static str, ApiError> {
    ITEM_KINDS
        .iter()
        .copied()
        .find(|candidate| *candidate == kind)
        .ok_or_else(|| ApiError::bad_request("invalid_kind", "Kind must be track, album or artist"))
}

fn validate_item_id(id: &str) -> Result<String, ApiError> {
    let id = id.trim();
    if id.is_empty() || id.len() > 200 || id.chars().any(|c| c.is_control()) {
        return Err(ApiError::bad_request("invalid_id", "Invalid identifier"));
    }
    Ok(id.to_string())
}
