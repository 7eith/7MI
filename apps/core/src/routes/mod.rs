pub mod admin;
pub mod auth;
pub mod config;
pub mod favorites;
pub mod follows;
pub mod health;
pub mod imports;
pub mod mixes;
pub mod music;
pub mod notifications;
pub mod playlists;
pub mod preferences;
pub mod requests;
pub mod setup;

use axum::{extract::rejection::JsonRejection, http::StatusCode};

use crate::error::ApiError;

/// Fallback JSON 404 pour les routes inconnues (API et SPA absente).
pub async fn not_found() -> ApiError {
    ApiError::new(StatusCode::NOT_FOUND, "not_found", "Route not found")
}

/// Convertit un rejet d'extraction JSON en erreur d'API uniforme.
pub fn json_error(rejection: JsonRejection) -> ApiError {
    ApiError::bad_request("invalid_json", rejection.body_text())
}
