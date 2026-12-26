use axum::{
    Json,
    extract::{Path, Query, State},
};
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::FromRow;

use crate::{auth::CurrentUser, error::ApiError, state::AppState};

#[derive(Deserialize)]
pub struct ListQuery {
    pub limit: Option<i64>,
    pub offset: Option<i64>,
    pub unread: Option<String>,
}

#[derive(FromRow)]
struct NotificationRow {
    id: String,
    kind: String,
    title: String,
    body: Option<String>,
    link: Option<String>,
    data: Option<String>,
    read_at: Option<i64>,
    created_at: i64,
}

pub async fn list(
    State(state): State<AppState>,
    current: CurrentUser,
    Query(query): Query<ListQuery>,
) -> Result<Json<Value>, ApiError> {
    let limit = query.limit.unwrap_or(30).clamp(1, 100);
    let offset = query.offset.unwrap_or(0).max(0);
    let unread_only = matches!(query.unread.as_deref(), Some("1" | "true" | "yes" | "on"));

    let rows: Vec<NotificationRow> = if unread_only {
        sqlx::query_as(
            "SELECT id, kind, title, body, link, data, read_at, created_at \
             FROM notifications WHERE user_id = ? AND read_at IS NULL \
             ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?",
        )
        .bind(&current.user.id)
        .bind(limit)
        .bind(offset)
        .fetch_all(&state.db)
        .await
    } else {
        sqlx::query_as(
            "SELECT id, kind, title, body, link, data, read_at, created_at \
             FROM notifications WHERE user_id = ? \
             ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?",
        )
        .bind(&current.user.id)
        .bind(limit)
        .bind(offset)
        .fetch_all(&state.db)
        .await
    }
    .map_err(|error| ApiError::internal_from("liste notifications", error))?;

    let unread_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL",
    )
    .bind(&current.user.id)
    .fetch_one(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("comptage notifications", error))?;
    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM notifications WHERE user_id = ?")
        .bind(&current.user.id)
        .fetch_one(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("comptage notifications", error))?;

    let notifications: Vec<Value> = rows
        .into_iter()
        .map(|row| {
            let data = row
                .data
                .as_deref()
                .and_then(|raw| serde_json::from_str::<Value>(raw).ok());
            json!({
                "id": row.id,
                "kind": row.kind,
                "title": row.title,
                "body": row.body,
                "link": row.link,
                "data": data,
                "read_at": row.read_at,
                "created_at": row.created_at,
            })
        })
        .collect();

    Ok(Json(json!({
        "notifications": notifications,
        "unread_count": unread_count,
        "total": total,
        "limit": limit,
        "offset": offset,
    })))
}

pub async fn mark_read(
    State(state): State<AppState>,
    current: CurrentUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let result = sqlx::query(
        "UPDATE notifications SET read_at = COALESCE(read_at, strftime('%s', 'now')) \
         WHERE id = ? AND user_id = ?",
    )
    .bind(&id)
    .bind(&current.user.id)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("marquage notification lue", error))?;
    if result.rows_affected() == 0 {
        return Err(ApiError::not_found(
            "notification_not_found",
            "Notification not found",
        ));
    }
    Ok(Json(json!({ "ok": true })))
}

pub async fn mark_all_read(
    State(state): State<AppState>,
    current: CurrentUser,
) -> Result<Json<Value>, ApiError> {
    let result = sqlx::query(
        "UPDATE notifications SET read_at = strftime('%s', 'now') \
         WHERE user_id = ? AND read_at IS NULL",
    )
    .bind(&current.user.id)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("marquage notifications lues", error))?;
    Ok(Json(
        json!({ "ok": true, "updated": result.rows_affected() }),
    ))
}

pub async fn delete(
    State(state): State<AppState>,
    current: CurrentUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let result = sqlx::query("DELETE FROM notifications WHERE id = ? AND user_id = ?")
        .bind(&id)
        .bind(&current.user.id)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("suppression notification", error))?;
    if result.rows_affected() == 0 {
        return Err(ApiError::not_found(
            "notification_not_found",
            "Notification not found",
        ));
    }
    Ok(Json(json!({ "ok": true })))
}

pub async fn clear(
    State(state): State<AppState>,
    current: CurrentUser,
) -> Result<Json<Value>, ApiError> {
    let result = sqlx::query("DELETE FROM notifications WHERE user_id = ?")
        .bind(&current.user.id)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("vidage notifications", error))?;
    Ok(Json(
        json!({ "ok": true, "deleted": result.rows_affected() }),
    ))
}
