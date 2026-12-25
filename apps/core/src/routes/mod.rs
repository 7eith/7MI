pub mod config;
pub mod health;

use axum::http::StatusCode;

use crate::error::ApiError;

/// Fallback JSON 404 pour les routes inconnues (API et SPA absente).
pub async fn not_found() -> ApiError {
    ApiError::new(StatusCode::NOT_FOUND, "not_found", "Route not found")
}
