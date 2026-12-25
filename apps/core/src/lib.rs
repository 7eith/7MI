pub mod config;
pub mod db;
pub mod error;
pub mod routes;
pub mod state;

use axum::{
    Router,
    http::{
        HeaderValue, Method, header,
        header::{ACCEPT, AUTHORIZATION, CONTENT_RANGE, CONTENT_TYPE, RANGE},
    },
    routing::get,
};
use std::path::PathBuf;
use tower_http::{
    cors::{AllowOrigin, CorsLayer},
    services::{ServeDir, ServeFile},
    trace::TraceLayer,
};

use crate::state::AppState;

/// Construit le routeur complet de l'application.
///
/// - `/api/*` : API JSON, avec un fallback JSON 404.
/// - `/` : SPA (si `WEB_DIST_DIR` pointe vers un dossier existant), sinon JSON 404.
pub fn build_app(state: AppState) -> Router {
    let api = Router::new()
        .route("/health", get(routes::health::health))
        .route("/config", get(routes::config::get_config))
        .fallback(routes::not_found)
        .with_state(state.clone());

    let mut app = Router::new().nest("/api", api);

    match state.config.web_dist_dir.clone() {
        Some(dist) if dist.is_dir() => {
            app = app.fallback_service(spa_service(dist));
        }
        Some(dist) => {
            tracing::warn!(path = %dist.display(), "WEB_DIST_DIR configuré mais introuvable — SPA non servie");
            app = app.fallback(routes::not_found);
        }
        None => {
            app = app.fallback(routes::not_found);
        }
    }

    app.layer(cors_layer(&state.config.allowed_origins))
        .layer(TraceLayer::new_for_http())
}

fn spa_service(dist: PathBuf) -> ServeDir<ServeFile> {
    let index = dist.join("index.html");
    ServeDir::new(dist).fallback(ServeFile::new(index))
}

/// Construit la couche CORS à partir de l'allowlist (PWA dev + origines Tauri).
fn cors_layer(origins: &[String]) -> CorsLayer {
    let allowed: Vec<HeaderValue> = origins
        .iter()
        .filter_map(|origin| match origin.parse::<HeaderValue>() {
            Ok(value) => Some(value),
            Err(error) => {
                tracing::warn!(%origin, %error, "origine CORS invalide ignorée");
                None
            }
        })
        .collect();

    CorsLayer::new()
        .allow_origin(AllowOrigin::list(allowed))
        .allow_credentials(true)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PATCH,
            Method::PUT,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([
            AUTHORIZATION,
            CONTENT_TYPE,
            ACCEPT,
            RANGE,
            header::ORIGIN,
            header::CACHE_CONTROL,
        ])
        .expose_headers([
            CONTENT_RANGE,
            header::ACCEPT_RANGES,
            header::CONTENT_LENGTH,
            CONTENT_TYPE,
            header::ETAG,
        ])
}
