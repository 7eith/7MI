pub mod artwork;
pub mod lidarr;
pub mod metadata;
pub mod musicbrainz;
pub mod navidrome;

use crate::{error::ApiError, integrations::navidrome::SubsonicClient, state::AppState};

/// Construit un client OpenSubsonic avec le compte de service actif.
pub async fn subsonic_client(state: &AppState) -> Result<SubsonicClient, ApiError> {
    let credentials = state.navidrome.read().await.clone().ok_or_else(|| {
        ApiError::new(
            axum::http::StatusCode::SERVICE_UNAVAILABLE,
            "navidrome_not_configured",
            "Navidrome service account is not configured",
        )
    })?;
    Ok(SubsonicClient::new(state.http.clone(), credentials))
}
