use axum::{
    Json,
    body::Body,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{
    audit,
    auth::AdminUser,
    crypto::{new_id, now_unix},
    error::ApiError,
    imports::{self, COMPLETED, FAILED, PROCESSING, QUEUED},
    state::AppState,
};

#[derive(Deserialize)]
pub struct UploadQuery {
    pub filename: String,
}

pub async fn list(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<Json<Value>, ApiError> {
    let jobs = imports::list_jobs(&state).await?;
    let counts: Vec<(String, i64)> =
        sqlx::query_as("SELECT state, COUNT(*) FROM import_jobs GROUP BY state")
            .fetch_all(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("comptage imports", error))?;
    let mut summary = serde_json::Map::new();
    for state_name in [QUEUED, PROCESSING, COMPLETED, FAILED] {
        summary.insert(state_name.to_string(), json!(0));
    }
    for (state_name, count) in counts {
        summary.insert(state_name, json!(count));
    }
    let config = &state.config;
    Ok(Json(json!({
        "jobs": jobs,
        "summary": summary,
        "config": {
            "staging_dir": std::path::absolute(&config.staging_dir)
                .unwrap_or_else(|_| config.staging_dir.clone())
                .display()
                .to_string(),
            "inbox_dir": std::path::absolute(&config.staging_dir)
                .unwrap_or_else(|_| config.staging_dir.clone())
                .join("inbox")
                .display()
                .to_string(),
            "music_dir": config.music_dir.as_ref().map(|path| {
                std::path::absolute(path).unwrap_or_else(|_| path.clone()).display().to_string()
            }),
            "beets_configured": config.beets_binary.is_some(),
            "beets_config_configured": config.beets_config.is_some(),
            "import_max_file_mb": config.import_max_file_mb,
        },
    })))
}

pub async fn upload(
    State(state): State<AppState>,
    admin: AdminUser,
    headers: HeaderMap,
    Query(query): Query<UploadQuery>,
    body: Body,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let filename = imports::sanitize_filename(&query.filename)?;
    let job_id = new_id();
    let (source_path, size_bytes) =
        imports::write_upload_stream(&state, &job_id, &filename, body).await?;
    let job = imports::enqueue(
        &state,
        Some(&admin.0.user.id),
        &filename,
        &source_path,
        "upload",
        size_bytes,
    )
    .await?;
    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "import.upload",
        Some(&filename),
        Some(json!({ "job_id": job.id, "size_bytes": size_bytes })),
        Some(&ip),
    )
    .await;
    Ok((StatusCode::CREATED, Json(json!({ "job": job }))))
}

pub async fn scan(
    State(state): State<AppState>,
    admin: AdminUser,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let queued = imports::scan_watch_folder(&state).await?;
    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "import.scan",
        None,
        Some(json!({ "queued": queued })),
        Some(&ip),
    )
    .await;
    Ok(Json(json!({ "ok": true, "queued": queued })))
}

pub async fn retry(
    State(state): State<AppState>,
    admin: AdminUser,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let job = imports::find_job(&state, &id)
        .await?
        .ok_or_else(|| ApiError::not_found("import_not_found", "Import job not found"))?;
    if job.state != FAILED {
        return Err(ApiError::conflict(
            "not_failed",
            "Only a failed import can be retried",
        ));
    }
    let now = now_unix();
    sqlx::query(
        "UPDATE import_jobs SET state = 'queued', error = NULL, dest_path = NULL, beets = 0, \
           started_at = NULL, finished_at = NULL, updated_at = ? WHERE id = ?",
    )
    .bind(now)
    .bind(&job.id)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("relance import", error))?;
    state.imports_wake.notify_one();
    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "import.retry",
        Some(&job.filename),
        Some(json!({ "job_id": job.id })),
        Some(&ip),
    )
    .await;
    let updated = imports::find_job(&state, &job.id)
        .await?
        .ok_or_else(ApiError::internal)?;
    Ok(Json(json!({ "ok": true, "job": updated })))
}

pub async fn delete(
    State(state): State<AppState>,
    admin: AdminUser,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let job = imports::find_job(&state, &id)
        .await?
        .ok_or_else(|| ApiError::not_found("import_not_found", "Import job not found"))?;
    if job.state == PROCESSING {
        return Err(ApiError::conflict(
            "import_processing",
            "This import is currently running",
        ));
    }
    sqlx::query("DELETE FROM import_jobs WHERE id = ?")
        .bind(&job.id)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("suppression import", error))?;
    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "import.delete",
        Some(&job.filename),
        Some(json!({ "job_id": job.id })),
        Some(&ip),
    )
    .await;
    Ok(Json(json!({ "ok": true })))
}
