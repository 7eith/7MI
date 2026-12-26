use axum::{Json, extract::State};
use serde::Serialize;

use crate::{auth::user_count, error::ApiError, state::AppState};

#[derive(Serialize)]
pub struct PublicConfig {
    pub name: &'static str,
    pub version: &'static str,
    pub api_version: &'static str,
    pub environment: String,
    pub phase: u8,
    pub setup_required: bool,
    pub registration_enabled: bool,
    pub features: Features,
}

#[derive(Serialize)]
pub struct Features {
    pub auth: &'static str,
    pub multi_user: bool,
    pub pwa: bool,
    pub tauri: bool,
    pub library_backend: &'static str,
    pub lyrics: bool,
    pub gapless: bool,
    pub equalizer: bool,
    pub media_session: bool,
    pub offline_cache: bool,
    pub tauri_embedded_spa: bool,
    pub mixes: bool,
    pub fts_search: bool,
    pub followed_artists: bool,
    pub pioneer_theme: bool,
    pub music_requests: bool,
    pub notifications: bool,
    pub offline_downloads: bool,
    pub staging_import: bool,
    pub navidrome_link: bool,
}

pub async fn get_config(State(state): State<AppState>) -> Result<Json<PublicConfig>, ApiError> {
    let setup_required = user_count(&state.db).await? == 0;
    Ok(Json(PublicConfig {
        name: "7MI",
        version: env!("CARGO_PKG_VERSION"),
        api_version: "v1",
        environment: state.config.env.clone(),
        phase: 5,
        setup_required,
        registration_enabled: state.config.registration_enabled,
        features: Features {
            auth: "local",
            multi_user: true,
            pwa: true,
            tauri: true,
            library_backend: "navidrome_service_account",
            lyrics: true,
            gapless: true,
            equalizer: true,
            media_session: true,
            offline_cache: true,
            tauri_embedded_spa: true,
            mixes: true,
            fts_search: true,
            followed_artists: true,
            pioneer_theme: true,
            music_requests: state.config.lidarr_url.is_some()
                && state.config.lidarr_api_key.is_some(),
            notifications: true,
            offline_downloads: true,
            staging_import: state.config.music_dir.is_some() || state.config.beets_binary.is_some(),
            navidrome_link: false,
        },
    }))
}
