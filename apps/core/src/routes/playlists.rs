use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
};
use futures_util::future::join_all;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, SqlitePool};

use crate::{
    auth::CurrentUser,
    crypto::{new_id, now_unix},
    error::ApiError,
    integrations::{navidrome::Track, subsonic_client},
    state::AppState,
};

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Playlist {
    pub id: String,
    pub user_id: String,
    pub name: String,
    pub description: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    pub track_count: i64,
}

async fn load_playlist(
    db: &SqlitePool,
    user_id: &str,
    playlist_id: &str,
) -> Result<Option<Playlist>, ApiError> {
    sqlx::query_as(
        "SELECT p.id, p.user_id, p.name, p.description, p.created_at, p.updated_at, \
                (SELECT COUNT(*) FROM playlist_tracks pt WHERE pt.playlist_id = p.id) AS track_count \
         FROM playlists p WHERE p.id = ? AND p.user_id = ?",
    )
    .bind(playlist_id)
    .bind(user_id)
    .fetch_optional(db)
    .await
    .map_err(|error| ApiError::internal_from("lecture playlist", error))
}

async fn load_track_ids(db: &SqlitePool, playlist_id: &str) -> Result<Vec<String>, ApiError> {
    let rows: Vec<(String,)> = sqlx::query_as(
        "SELECT track_id FROM playlist_tracks WHERE playlist_id = ? ORDER BY position ASC",
    )
    .bind(playlist_id)
    .fetch_all(db)
    .await
    .map_err(|error| ApiError::internal_from("lecture pistes playlist", error))?;
    Ok(rows.into_iter().map(|(id,)| id).collect())
}

pub async fn list_playlists(
    State(state): State<AppState>,
    current: CurrentUser,
) -> Result<Json<Value>, ApiError> {
    let playlists: Vec<Playlist> = sqlx::query_as(
        "SELECT p.id, p.user_id, p.name, p.description, p.created_at, p.updated_at, \
                (SELECT COUNT(*) FROM playlist_tracks pt WHERE pt.playlist_id = p.id) AS track_count \
         FROM playlists p WHERE p.user_id = ? ORDER BY p.updated_at DESC",
    )
    .bind(&current.user.id)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("liste playlists", error))?;
    Ok(Json(json!({ "playlists": playlists })))
}

pub async fn get_playlist(
    State(state): State<AppState>,
    current: CurrentUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let playlist = load_playlist(&state.db, &current.user.id, &id)
        .await?
        .ok_or_else(|| ApiError::not_found("playlist_not_found", "Playlist not found"))?;
    let track_ids = load_track_ids(&state.db, &playlist.id).await?;

    let mut tracks: Vec<Track> = Vec::new();
    let mut tracks_unavailable = false;
    match subsonic_client(&state).await {
        Ok(client) => {
            let results =
                join_all(track_ids.iter().map(|track_id| client.get_song(track_id))).await;
            tracks = results.into_iter().filter_map(Result::ok).collect();
        }
        Err(_) => {
            tracks_unavailable = true;
        }
    }

    Ok(Json(json!({
        "playlist": playlist,
        "track_ids": track_ids,
        "tracks": tracks,
        "tracks_unavailable": tracks_unavailable,
    })))
}

#[derive(Deserialize)]
pub struct CreatePlaylistRequest {
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub track_ids: Option<Vec<String>>,
}

fn validate_name(name: &str) -> Result<String, ApiError> {
    let name = name.trim();
    if name.is_empty() {
        return Err(ApiError::bad_request(
            "invalid_playlist_name",
            "Playlist name cannot be empty",
        ));
    }
    if name.chars().count() > 100 {
        return Err(ApiError::bad_request(
            "invalid_playlist_name",
            "Playlist name is limited to 100 characters",
        ));
    }
    Ok(name.to_string())
}

fn validate_description(description: Option<String>) -> Result<Option<String>, ApiError> {
    match description {
        Some(value) => {
            let value = value.trim().to_string();
            if value.chars().count() > 500 {
                return Err(ApiError::bad_request(
                    "invalid_playlist_description",
                    "Playlist description is limited to 500 characters",
                ));
            }
            Ok(if value.is_empty() { None } else { Some(value) })
        }
        None => Ok(None),
    }
}

fn validate_track_ids(track_ids: Vec<String>) -> Result<Vec<String>, ApiError> {
    if track_ids.len() > 1000 {
        return Err(ApiError::bad_request(
            "too_many_tracks",
            "A playlist is limited to 1000 tracks",
        ));
    }
    track_ids
        .into_iter()
        .map(|track_id| {
            let track_id = track_id.trim().to_string();
            if track_id.is_empty()
                || track_id.len() > 200
                || track_id.chars().any(|c| c.is_control())
            {
                Err(ApiError::bad_request(
                    "invalid_track_id",
                    "Invalid track identifier",
                ))
            } else {
                Ok(track_id)
            }
        })
        .collect()
}

pub async fn create_playlist(
    State(state): State<AppState>,
    current: CurrentUser,
    Json(payload): Json<CreatePlaylistRequest>,
) -> Result<(StatusCode, Json<Playlist>), ApiError> {
    let name = validate_name(&payload.name)?;
    let description = validate_description(payload.description)?;
    let track_ids = validate_track_ids(payload.track_ids.unwrap_or_default())?;
    let playlist_id = new_id();
    let now = now_unix();

    let mut tx = state
        .db
        .begin()
        .await
        .map_err(|error| ApiError::internal_from("début transaction playlist", error))?;
    sqlx::query(
        "INSERT INTO playlists (id, user_id, name, description, created_at, updated_at) \
         VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(&playlist_id)
    .bind(&current.user.id)
    .bind(&name)
    .bind(&description)
    .bind(now)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(|error| ApiError::internal_from("création playlist", error))?;

    for (position, track_id) in track_ids.iter().enumerate() {
        sqlx::query(
            "INSERT INTO playlist_tracks (playlist_id, position, track_id, added_at) \
             VALUES (?, ?, ?, ?)",
        )
        .bind(&playlist_id)
        .bind(position as i64)
        .bind(track_id)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(|error| ApiError::internal_from("ajout piste playlist", error))?;
    }
    tx.commit()
        .await
        .map_err(|error| ApiError::internal_from("commit playlist", error))?;

    let playlist = load_playlist(&state.db, &current.user.id, &playlist_id)
        .await?
        .ok_or_else(ApiError::internal)?;
    Ok((StatusCode::CREATED, Json(playlist)))
}

fn double_option_string<'de, D>(deserializer: D) -> Result<Option<Option<String>>, D::Error>
where
    D: Deserializer<'de>,
{
    Option::<String>::deserialize(deserializer).map(Some)
}

#[derive(Deserialize)]
pub struct MoveOp {
    pub from: usize,
    pub to: usize,
}

#[derive(Deserialize)]
pub struct UpdatePlaylistRequest {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default, deserialize_with = "double_option_string")]
    pub description: Option<Option<String>>,
    #[serde(default)]
    pub add_track_ids: Option<Vec<String>>,
    #[serde(default)]
    pub remove_track_ids: Option<Vec<String>>,
    #[serde(default)]
    pub track_ids: Option<Vec<String>>,
    #[serde(default, rename = "move")]
    pub move_op: Option<MoveOp>,
}

pub async fn update_playlist(
    State(state): State<AppState>,
    current: CurrentUser,
    Path(id): Path<String>,
    Json(payload): Json<UpdatePlaylistRequest>,
) -> Result<Json<Playlist>, ApiError> {
    let existing = load_playlist(&state.db, &current.user.id, &id)
        .await?
        .ok_or_else(|| ApiError::not_found("playlist_not_found", "Playlist not found"))?;

    let new_name = match payload.name {
        Some(name) => Some(validate_name(&name)?),
        None => None,
    };
    let description_change = match payload.description {
        Some(description) => Some(validate_description(description)?),
        None => None,
    };
    let add_track_ids = match payload.add_track_ids {
        Some(ids) => Some(validate_track_ids(ids)?),
        None => None,
    };
    let remove_track_ids = match payload.remove_track_ids {
        Some(ids) => Some(validate_track_ids(ids)?),
        None => None,
    };
    let replace_track_ids = match payload.track_ids {
        Some(ids) => Some(validate_track_ids(ids)?),
        None => None,
    };

    let now = now_unix();
    let final_name = new_name.unwrap_or_else(|| existing.name.clone());
    let final_description = description_change.unwrap_or_else(|| existing.description.clone());

    let mut tx = state
        .db
        .begin()
        .await
        .map_err(|error| ApiError::internal_from("début transaction update playlist", error))?;

    sqlx::query(
        "UPDATE playlists SET name = ?, description = ?, updated_at = ? WHERE id = ? AND user_id = ?",
    )
    .bind(&final_name)
    .bind(&final_description)
    .bind(now)
    .bind(&existing.id)
    .bind(&current.user.id)
    .execute(&mut *tx)
    .await
    .map_err(|error| ApiError::internal_from("mise à jour playlist", error))?;

    if let Some(track_ids) = replace_track_ids {
        sqlx::query("DELETE FROM playlist_tracks WHERE playlist_id = ?")
            .bind(&existing.id)
            .execute(&mut *tx)
            .await
            .map_err(|error| ApiError::internal_from("remplacement pistes playlist", error))?;
        for (position, track_id) in track_ids.iter().enumerate() {
            sqlx::query(
                "INSERT INTO playlist_tracks (playlist_id, position, track_id, added_at) \
                 VALUES (?, ?, ?, ?)",
            )
            .bind(&existing.id)
            .bind(position as i64)
            .bind(track_id)
            .bind(now)
            .execute(&mut *tx)
            .await
            .map_err(|error| ApiError::internal_from("insertion piste playlist", error))?;
        }
    } else {
        if let Some(add_ids) = add_track_ids
            && !add_ids.is_empty()
        {
            let max_position: Option<i64> = sqlx::query_scalar(
                "SELECT MAX(position) FROM playlist_tracks WHERE playlist_id = ?",
            )
            .bind(&existing.id)
            .fetch_one(&mut *tx)
            .await
            .map_err(|error| ApiError::internal_from("position max playlist", error))?;
            let starting_position = max_position.map(|value| value + 1).unwrap_or(0);
            for (offset, track_id) in add_ids.into_iter().enumerate() {
                let position = starting_position + offset as i64;
                sqlx::query(
                    "INSERT INTO playlist_tracks (playlist_id, position, track_id, added_at) \
                     VALUES (?, ?, ?, ?)",
                )
                .bind(&existing.id)
                .bind(position)
                .bind(&track_id)
                .bind(now)
                .execute(&mut *tx)
                .await
                .map_err(|error| ApiError::internal_from("ajout piste playlist", error))?;
            }
        }
        if let Some(remove_ids) = remove_track_ids {
            for track_id in remove_ids {
                sqlx::query("DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?")
                    .bind(&existing.id)
                    .bind(&track_id)
                    .execute(&mut *tx)
                    .await
                    .map_err(|error| ApiError::internal_from("retrait piste playlist", error))?;
            }
        }
        if let Some(move_op) = payload.move_op {
            let mut ids: Vec<String> = sqlx::query_scalar(
                "SELECT track_id FROM playlist_tracks WHERE playlist_id = ? ORDER BY position ASC",
            )
            .bind(&existing.id)
            .fetch_all(&mut *tx)
            .await
            .map_err(|error| ApiError::internal_from("lecture ordre playlist", error))?;
            if move_op.from >= ids.len() || move_op.to >= ids.len() {
                return Err(ApiError::bad_request(
                    "invalid_move",
                    "Playlist move indices are out of range",
                ));
            }
            if move_op.from != move_op.to {
                let item = ids.remove(move_op.from);
                ids.insert(move_op.to, item);
                sqlx::query("DELETE FROM playlist_tracks WHERE playlist_id = ?")
                    .bind(&existing.id)
                    .execute(&mut *tx)
                    .await
                    .map_err(|error| ApiError::internal_from("réécriture ordre playlist", error))?;
                for (position, track_id) in ids.iter().enumerate() {
                    sqlx::query(
                        "INSERT INTO playlist_tracks (playlist_id, position, track_id, added_at) \
                         VALUES (?, ?, ?, ?)",
                    )
                    .bind(&existing.id)
                    .bind(position as i64)
                    .bind(track_id)
                    .bind(now)
                    .execute(&mut *tx)
                    .await
                    .map_err(|error| ApiError::internal_from("insertion ordre playlist", error))?;
                }
            }
        }
    }

    tx.commit()
        .await
        .map_err(|error| ApiError::internal_from("commit update playlist", error))?;

    let updated = load_playlist(&state.db, &current.user.id, &existing.id)
        .await?
        .ok_or_else(ApiError::internal)?;
    Ok(Json(updated))
}

pub async fn delete_playlist(
    State(state): State<AppState>,
    current: CurrentUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let result = sqlx::query("DELETE FROM playlists WHERE id = ? AND user_id = ?")
        .bind(&id)
        .bind(&current.user.id)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("suppression playlist", error))?;
    if result.rows_affected() == 0 {
        return Err(ApiError::not_found(
            "playlist_not_found",
            "Playlist not found",
        ));
    }
    Ok(Json(json!({ "ok": true })))
}
