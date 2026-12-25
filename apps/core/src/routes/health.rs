use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::{Json, extract::State, http::StatusCode, response::IntoResponse};
use serde::Serialize;

use crate::{integrations::subsonic_client, state::AppState};

#[derive(Serialize)]
pub struct HealthResponse {
    pub status: &'static str,
    pub service: &'static str,
    pub version: &'static str,
    pub uptime_seconds: u64,
    pub timestamp: u64,
    pub checks: HealthChecks,
}

#[derive(Serialize)]
pub struct HealthChecks {
    pub database: &'static str,
    pub navidrome: &'static str,
    pub lidarr: &'static str,
}

pub async fn health(State(state): State<AppState>) -> impl IntoResponse {
    let db_ok = sqlx::query_scalar::<_, i64>("SELECT 1")
        .fetch_one(&state.db)
        .await
        .is_ok();

    let navidrome = if state.config.navidrome_url.is_none() {
        "not_configured"
    } else if let Ok(client) = subsonic_client(&state).await {
        match tokio::time::timeout(Duration::from_secs(2), client.ping()).await {
            Ok(Ok(())) => "ok",
            _ => "error",
        }
    } else {
        "not_configured"
    };

    let status = if db_ok {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or_default();

    let body = HealthResponse {
        status: if db_ok { "ok" } else { "degraded" },
        service: "7mi-core",
        version: env!("CARGO_PKG_VERSION"),
        uptime_seconds: state.started_at.elapsed().as_secs(),
        timestamp,
        checks: HealthChecks {
            database: if db_ok { "ok" } else { "error" },
            navidrome,
            lidarr: if state.config.lidarr_url.is_some() {
                "configured"
            } else {
                "not_configured"
            },
        },
    };

    (status, Json(body))
}
