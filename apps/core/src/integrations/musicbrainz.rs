use std::{
    path::PathBuf,
    sync::Arc,
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;

use crate::{crypto::now_unix, error::ApiError, state::AppState};

const MB_TIMEOUT: Duration = Duration::from_secs(10);
const MIN_INTERVAL: Duration = Duration::from_millis(1000);
const CACHE_TTL_SECS: i64 = 15 * 60;

#[derive(Debug, thiserror::Error)]
pub enum MusicBrainzError {
    #[error("MusicBrainz request failed: {0}")]
    Http(#[from] reqwest::Error),
    #[error("MusicBrainz returned HTTP {0}")]
    Status(u16),
    #[error("Invalid MusicBrainz response: {0}")]
    Decode(String),
}

impl From<MusicBrainzError> for ApiError {
    fn from(error: MusicBrainzError) -> Self {
        tracing::warn!(%error, "MusicBrainz indisponible");
        ApiError::upstream("musicbrainz_unreachable", "MusicBrainz is unreachable")
    }
}

/// Groupe de sorties MusicBrainz normalisé (album / EP / single).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MbReleaseGroup {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub first_release_date: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub primary_type: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub secondary_types: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CachedReleaseGroups {
    fetched_at: i64,
    release_groups: Vec<MbReleaseGroup>,
}

#[derive(Clone)]
pub struct MusicBrainzClient {
    http: reqwest::Client,
    base_url: String,
    user_agent: String,
    cache_dir: PathBuf,
    gate: Arc<Mutex<Instant>>,
}

impl MusicBrainzClient {
    pub async fn request_artist_release_groups(
        &self,
        mbid: &str,
        refresh: bool,
    ) -> Result<Vec<MbReleaseGroup>, MusicBrainzError> {
        let mbid = mbid.trim();
        if mbid.is_empty()
            || mbid.len() > 64
            || !mbid.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        {
            return Err(MusicBrainzError::Decode("invalid MBID".to_string()));
        }

        let cache_path = self
            .cache_dir
            .join("musicbrainz")
            .join(format!("artist-{mbid}.json"));
        if !refresh
            && let Ok(raw) = std::fs::read_to_string(&cache_path)
            && let Ok(cached) = serde_json::from_str::<CachedReleaseGroups>(&raw)
            && cached.fetched_at + CACHE_TTL_SECS > now_unix()
        {
            return Ok(cached.release_groups);
        }

        self.wait_turn().await;
        let response = self
            .http
            .get(format!(
                "{}/ws/2/release-group",
                self.base_url.trim_end_matches('/')
            ))
            .query(&[
                ("artist", mbid.to_string()),
                ("limit", "25".to_string()),
                ("fmt", "json".to_string()),
            ])
            .header(reqwest::header::USER_AGENT, &self.user_agent)
            .timeout(MB_TIMEOUT)
            .send()
            .await?;

        let status = response.status();
        if !status.is_success() {
            return Err(MusicBrainzError::Status(status.as_u16()));
        }
        let payload: RawReleaseGroupResponse = response
            .json()
            .await
            .map_err(|error| MusicBrainzError::Decode(error.to_string()))?;

        let mut groups: Vec<MbReleaseGroup> = payload
            .release_groups
            .unwrap_or_default()
            .into_iter()
            .filter(|group| !group.id.trim().is_empty() && !group.title.trim().is_empty())
            .map(MbReleaseGroup::from)
            .collect();
        groups.sort_by(|left, right| {
            right
                .first_release_date
                .cmp(&left.first_release_date)
                .then_with(|| left.title.to_lowercase().cmp(&right.title.to_lowercase()))
        });
        groups.dedup_by(|left, right| left.id == right.id);

        let cached = CachedReleaseGroups {
            fetched_at: now_unix(),
            release_groups: groups.clone(),
        };
        if let Some(parent) = cache_path.parent()
            && let Err(error) = std::fs::create_dir_all(parent)
        {
            tracing::warn!(%error, "création dossier cache MusicBrainz impossible");
        } else if let Ok(serialized) = serde_json::to_vec(&cached)
            && let Err(error) = std::fs::write(&cache_path, serialized)
        {
            tracing::warn!(%error, "écriture cache MusicBrainz impossible");
        }

        Ok(groups)
    }

    pub async fn lookup_artist_mbid(
        &self,
        artist_name: &str,
    ) -> Result<Option<String>, MusicBrainzError> {
        let name = artist_name.trim();
        if name.is_empty() {
            return Ok(None);
        }
        self.wait_turn().await;
        let response = self
            .http
            .get(format!(
                "{}/ws/2/artist",
                self.base_url.trim_end_matches('/')
            ))
            .query(&[
                ("query", format!("artist:\"{}\"", name.replace('"', ""))),
                ("limit", "1".to_string()),
                ("fmt", "json".to_string()),
            ])
            .header(reqwest::header::USER_AGENT, &self.user_agent)
            .timeout(MB_TIMEOUT)
            .send()
            .await?;
        let status = response.status();
        if !status.is_success() {
            return Err(MusicBrainzError::Status(status.as_u16()));
        }
        let payload: RawArtistSearchResponse = response
            .json()
            .await
            .map_err(|error| MusicBrainzError::Decode(error.to_string()))?;
        Ok(payload
            .artists
            .and_then(|artists| artists.into_iter().next())
            .map(|artist| artist.id)
            .filter(|id| !id.trim().is_empty()))
    }

    async fn wait_turn(&self) {
        let mut last = self.gate.lock().await;
        let elapsed = last.elapsed();
        if elapsed < MIN_INTERVAL {
            tokio::time::sleep(MIN_INTERVAL - elapsed).await;
        }
        *last = Instant::now();
    }
}

impl From<RawReleaseGroup> for MbReleaseGroup {
    fn from(raw: RawReleaseGroup) -> Self {
        Self {
            id: raw.id.trim().to_string(),
            title: raw.title.trim().to_string(),
            first_release_date: raw
                .first_release_date
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty()),
            primary_type: raw
                .primary_type
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty()),
            secondary_types: raw.secondary_types.unwrap_or_default(),
        }
    }
}

#[derive(Debug, Deserialize)]
struct RawReleaseGroup {
    id: String,
    title: String,
    #[serde(rename = "first-release-date", default)]
    first_release_date: Option<String>,
    #[serde(rename = "primary-type", default)]
    primary_type: Option<String>,
    #[serde(rename = "secondary-types", default)]
    secondary_types: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
struct RawReleaseGroupResponse {
    #[serde(rename = "release-groups", default)]
    release_groups: Option<Vec<RawReleaseGroup>>,
}

#[derive(Debug, Deserialize)]
struct RawArtistSearchResponse {
    #[serde(default)]
    artists: Option<Vec<RawArtistSearch>>,
}

#[derive(Debug, Deserialize)]
struct RawArtistSearch {
    id: String,
}

/// Construit un client MusicBrainz respectant la limite d'une requête par seconde.
pub fn musicbrainz_client(state: &AppState) -> MusicBrainzClient {
    MusicBrainzClient {
        http: state.http.clone(),
        base_url: state.config.musicbrainz_url.clone(),
        user_agent: state.config.musicbrainz_user_agent.clone(),
        cache_dir: state.config.cache_dir.clone(),
        gate: state.musicbrainz_gate.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_release_group_and_types() {
        let raw = RawReleaseGroup {
            id: " rg-1 ".to_string(),
            title: " Discovery ".to_string(),
            first_release_date: Some("2001-03-12".to_string()),
            primary_type: Some("Album".to_string()),
            secondary_types: Some(vec!["Electronic".to_string()]),
        };
        let group = MbReleaseGroup::from(raw);
        assert_eq!(group.id, "rg-1");
        assert_eq!(group.title, "Discovery");
        assert_eq!(group.primary_type.as_deref(), Some("Album"));
        assert_eq!(group.secondary_types, vec!["Electronic"]);
    }
}
