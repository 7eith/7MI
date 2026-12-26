pub mod audit;
pub mod auth;
pub mod config;
pub mod crypto;
pub mod db;
pub mod error;
pub mod imports;
pub mod integrations;
pub mod lyrics;
pub mod mixes;
pub mod notifications;
pub mod rate_limit;
pub mod requests;
pub mod routes;
pub mod search;
pub mod state;

use axum::{
    Router,
    extract::{DefaultBodyLimit, Request, State},
    http::{
        HeaderValue, Method, StatusCode,
        header::{
            self, ACCEPT, AUTHORIZATION, CACHE_CONTROL, CONTENT_RANGE, CONTENT_TYPE, ORIGIN, RANGE,
        },
    },
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{delete, get, patch, post},
};
use std::path::PathBuf;
use tower_http::{
    cors::{AllowOrigin, CorsLayer},
    services::{ServeDir, ServeFile},
    trace::TraceLayer,
};

use crate::{error::ApiError, state::AppState};

const CONTENT_SECURITY_POLICY: &str = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

/// Construit le routeur complet de l'application.
pub fn build_app(state: AppState) -> Router {
    let api = Router::new()
        .route("/health", get(routes::health::health))
        .route("/config", get(routes::config::get_config))
        .route("/setup", post(routes::setup::setup))
        .route("/auth/login", post(routes::auth::login))
        .route("/auth/logout", post(routes::auth::logout))
        .route("/auth/me", get(routes::auth::me))
        .route("/auth/password", post(routes::auth::change_password))
        .route("/home", get(routes::music::home))
        .route("/albums", get(routes::music::albums))
        .route("/albums/{id}", get(routes::music::album_detail))
        .route("/artists", get(routes::music::artists))
        .route("/artists/{id}", get(routes::music::artist_detail))
        .route("/songs/{id}", get(routes::music::song_detail))
        .route("/search", get(routes::music::search))
        .route("/genres", get(routes::music::genres))
        .route("/stream/{id}", get(routes::music::stream))
        .route("/cover/{id}", get(routes::music::cover))
        .route("/lyrics/{id}", get(routes::music::lyrics))
        .route("/scrobble", post(routes::music::scrobble))
        .route("/history", get(routes::music::history))
        .route("/mixes", get(routes::mixes::list_mixes))
        .route("/mixes/refresh", post(routes::mixes::refresh_mixes))
        .route("/mixes/{id}", get(routes::mixes::get_mix))
        .route(
            "/follows",
            get(routes::follows::list_follows).post(routes::follows::toggle_follow),
        )
        .route("/follows/releases", get(routes::follows::follow_releases))
        .route("/follows/{artist_id}", delete(routes::follows::unfollow))
        .route(
            "/favorites",
            get(routes::favorites::list_favorites).post(routes::favorites::toggle_favorite),
        )
        .route("/ratings", get(routes::favorites::list_ratings))
        .route("/rating", post(routes::favorites::set_rating))
        .route(
            "/playlists",
            get(routes::playlists::list_playlists).post(routes::playlists::create_playlist),
        )
        .route(
            "/playlists/{id}",
            get(routes::playlists::get_playlist)
                .patch(routes::playlists::update_playlist)
                .delete(routes::playlists::delete_playlist),
        )
        .route(
            "/preferences",
            get(routes::preferences::get_preferences).put(routes::preferences::put_preference),
        )
        .route(
            "/notifications",
            get(routes::notifications::list).delete(routes::notifications::clear),
        )
        .route(
            "/notifications/read-all",
            post(routes::notifications::mark_all_read),
        )
        .route(
            "/notifications/{id}/read",
            post(routes::notifications::mark_read),
        )
        .route("/notifications/{id}", delete(routes::notifications::delete))
        .route("/admin/imports", get(routes::imports::list))
        .route("/admin/imports/upload", post(routes::imports::upload))
        .route("/admin/imports/scan", post(routes::imports::scan))
        .route("/admin/imports/{id}/retry", post(routes::imports::retry))
        .route("/admin/imports/{id}", delete(routes::imports::delete))
        .route(
            "/requests",
            get(routes::requests::list_requests).post(routes::requests::create_request),
        )
        .route("/requests/search", get(routes::requests::search_remote))
        .route(
            "/requests/cover/{mbid}",
            get(routes::requests::remote_cover),
        )
        .route(
            "/requests/{id}",
            get(routes::requests::get_request).delete(routes::requests::cancel_request),
        )
        .route(
            "/requests/{id}/retry",
            post(routes::requests::retry_request),
        )
        .route(
            "/admin/requests",
            get(routes::requests::admin_list_requests),
        )
        .route(
            "/admin/requests/settings",
            get(routes::requests::admin_get_settings).put(routes::requests::admin_put_settings),
        )
        .route(
            "/admin/requests/lidarr",
            get(routes::requests::admin_lidarr_status),
        )
        .route(
            "/admin/requests/{id}/{action}",
            post(routes::requests::admin_request_action),
        )
        .route(
            "/admin/users",
            get(routes::admin::list_users).post(routes::admin::create_user),
        )
        .route(
            "/admin/users/{id}",
            patch(routes::admin::update_user).delete(routes::admin::delete_user),
        )
        .route(
            "/admin/users/{id}/reset-password",
            post(routes::admin::reset_password),
        )
        .route(
            "/admin/users/{id}/revoke-sessions",
            post(routes::admin::revoke_sessions),
        )
        .route("/admin/sessions", get(routes::admin::list_sessions))
        .route(
            "/admin/sessions/{id}",
            delete(routes::admin::revoke_session),
        )
        .route("/admin/system", get(routes::admin::system))
        .route("/admin/cache/clear", post(routes::admin::clear_cache))
        .route("/admin/scan", post(routes::admin::scan))
        .route("/admin/search/reindex", post(routes::admin::reindex_search))
        .route("/admin/search/status", get(routes::admin::search_status))
        .route("/admin/audit", get(routes::admin::audit_log))
        .fallback(routes::not_found)
        .layer(DefaultBodyLimit::max(64 * 1024))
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

    app.layer(TraceLayer::new_for_http())
        .layer(middleware::from_fn_with_state(
            state.clone(),
            security_headers,
        ))
        .layer(middleware::from_fn_with_state(state.clone(), origin_guard))
        .layer(cors_layer(&state.config.allowed_origins))
}

fn spa_service(dist: PathBuf) -> ServeDir<ServeFile> {
    let index = dist.join("index.html");
    ServeDir::new(dist).fallback(ServeFile::new(index))
}

/// Vérifie l'en-tête Origin sur les mutations (CSRF pour l'auth par cookie).
async fn origin_guard(State(state): State<AppState>, request: Request, next: Next) -> Response {
    let method = request.method().clone();
    if matches!(
        method,
        Method::POST | Method::PUT | Method::PATCH | Method::DELETE
    ) && let Some(origin) = request
        .headers()
        .get(ORIGIN)
        .and_then(|value| value.to_str().ok())
        && !state.config.is_allowed_origin(origin)
    {
        return ApiError::new(
            StatusCode::FORBIDDEN,
            "invalid_origin",
            "Origin not allowed",
        )
        .into_response();
    }
    next.run(request).await
}

async fn security_headers(State(state): State<AppState>, request: Request, next: Next) -> Response {
    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    headers.insert(
        axum::http::HeaderName::from_static("permissions-policy"),
        HeaderValue::from_static("camera=(), microphone=(), geolocation=()"),
    );
    headers.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static(CONTENT_SECURITY_POLICY),
    );
    if state.config.is_production() {
        headers.insert(
            header::STRICT_TRANSPORT_SECURITY,
            HeaderValue::from_static("max-age=31536000; includeSubDomains"),
        );
    }
    response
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
            ORIGIN,
            CACHE_CONTROL,
            header::IF_NONE_MATCH,
        ])
        .expose_headers([
            CONTENT_RANGE,
            header::ACCEPT_RANGES,
            header::CONTENT_LENGTH,
            CONTENT_TYPE,
            header::ETAG,
        ])
}
