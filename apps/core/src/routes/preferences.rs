use axum::{Json, extract::State};
use serde::Deserialize;
use serde_json::{Map, Value, json};

use crate::{auth::CurrentUser, crypto::now_unix, error::ApiError, state::AppState};

pub async fn get_preferences(
    State(state): State<AppState>,
    current: CurrentUser,
) -> Result<Json<Value>, ApiError> {
    let rows: Vec<(String, String)> = sqlx::query_as(
        "SELECT key, value FROM user_preferences WHERE user_id = ? ORDER BY key ASC",
    )
    .bind(&current.user.id)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture préférences", error))?;

    let mut preferences = Map::new();
    for (key, raw) in rows {
        let value = serde_json::from_str::<Value>(&raw).unwrap_or(Value::String(raw));
        preferences.insert(key, value);
    }

    Ok(Json(json!({ "preferences": preferences })))
}

#[derive(Deserialize)]
pub struct PutPreferenceRequest {
    pub key: String,
    pub value: Value,
}

pub async fn put_preference(
    State(state): State<AppState>,
    current: CurrentUser,
    Json(payload): Json<PutPreferenceRequest>,
) -> Result<Json<Value>, ApiError> {
    let key = payload.key.trim();
    if key.is_empty()
        || key.len() > 64
        || !key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
    {
        return Err(ApiError::bad_request(
            "invalid_preference_key",
            "Preference key is invalid",
        ));
    }
    let value = payload.value.to_string();
    if value.len() > 8192 {
        return Err(ApiError::bad_request(
            "preference_too_large",
            "Preference value is too large",
        ));
    }

    sqlx::query(
        "INSERT INTO user_preferences (user_id, key, value, updated_at) VALUES (?, ?, ?, ?) \
         ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
    .bind(&current.user.id)
    .bind(key)
    .bind(&value)
    .bind(now_unix())
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("écriture préférence", error))?;

    Ok(Json(json!({ "ok": true, "key": key })))
}
