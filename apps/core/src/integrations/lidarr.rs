use std::{collections::HashMap, time::Duration};

use reqwest::Method;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};

use crate::{error::ApiError, integrations::musicbrainz::MbAlbum, state::AppState};

const TIMEOUT: Duration = Duration::from_secs(15);
/// `album/lookup` et l'ajout d'album interrogent le serveur de métadonnées de Lidarr.
const SLOW_TIMEOUT: Duration = Duration::from_secs(60);
const QUEUE_PAGE_SIZE: usize = 200;
const MAX_QUEUE_PAGES: usize = 20;

#[derive(Debug, thiserror::Error)]
pub enum LidarrError {
    #[error("Lidarr request failed: {0}")]
    Http(#[from] reqwest::Error),
    #[error("Lidarr returned HTTP {status}: {message}")]
    Status { status: u16, message: String },
    #[error("Invalid Lidarr response: {0}")]
    Decode(String),
}

impl LidarrError {
    /// Panne passagère : la demande est gardée et retentée plus tard.
    pub fn is_transient(&self) -> bool {
        match self {
            Self::Http(_) | Self::Decode(_) => true,
            // 401/403 : clé API à corriger côté serveur, la demande n'y est pour rien.
            Self::Status { status, .. } => {
                *status >= 500 || matches!(status, 401 | 403 | 408 | 429)
            }
        }
    }
}

impl From<LidarrError> for ApiError {
    fn from(error: LidarrError) -> Self {
        tracing::warn!(%error, "Lidarr indisponible");
        ApiError::upstream("lidarr_unreachable", "Lidarr is unreachable")
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Profile {
    pub id: i64,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RootFolder {
    pub path: String,
    #[serde(default = "accessible_by_default")]
    pub accessible: bool,
    #[serde(default, rename(deserialize = "freeSpace"))]
    pub free_space: Option<i64>,
}

fn accessible_by_default() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LidarrAlbum {
    pub id: i64,
    #[serde(default)]
    pub monitored: bool,
    #[serde(default)]
    pub statistics: Option<AlbumStatistics>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AlbumStatistics {
    pub track_file_count: i64,
    pub total_track_count: i64,
}

impl LidarrAlbum {
    pub fn is_complete(&self) -> bool {
        self.statistics.as_ref().is_some_and(|stats| {
            stats.track_file_count > 0 && stats.track_file_count >= stats.total_track_count
        })
    }
}

/// État d'un album dans la file de téléchargement de Lidarr.
#[derive(Debug, Clone, PartialEq)]
pub enum QueueState {
    Downloading {
        progress: i64,
    },
    Failed {
        message: String,
    },
    /// Téléchargé, mais Lidarr attend une décision manuelle.
    Blocked {
        message: String,
    },
}

#[derive(Debug, Deserialize)]
struct QueuePage {
    #[serde(default, rename = "totalRecords")]
    total_records: usize,
    #[serde(default)]
    records: Vec<QueueRecord>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct QueueRecord {
    album_id: Option<i64>,
    size: f64,
    sizeleft: f64,
    status: Option<String>,
    tracked_download_state: Option<String>,
    error_message: Option<String>,
    status_messages: Vec<QueueMessage>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct QueueMessage {
    title: Option<String>,
    messages: Vec<String>,
}

impl QueueRecord {
    fn message(&self) -> String {
        self.error_message
            .clone()
            .filter(|message| !message.trim().is_empty())
            .or_else(|| {
                self.status_messages
                    .iter()
                    .find_map(|entry| entry.messages.first().cloned().or(entry.title.clone()))
            })
            .unwrap_or_default()
    }

    fn state(&self) -> QueueState {
        let tracked = self.tracked_download_state.as_deref().unwrap_or_default();
        let status = self.status.as_deref().unwrap_or_default();
        if tracked.eq_ignore_ascii_case("downloadFailed")
            || tracked.eq_ignore_ascii_case("downloadFailedPending")
            || status.eq_ignore_ascii_case("failed")
        {
            return QueueState::Failed {
                message: self.message(),
            };
        }
        if tracked.eq_ignore_ascii_case("importBlocked")
            || tracked.eq_ignore_ascii_case("importFailed")
        {
            return QueueState::Blocked {
                message: self.message(),
            };
        }
        let progress = if self.size > 0.0 {
            ((self.size - self.sizeleft) / self.size * 100.0).clamp(0.0, 100.0) as i64
        } else {
            0
        };
        QueueState::Downloading { progress }
    }
}

/// Album renvoyé par `album/lookup` (métadonnées servies par le proxy MusicBrainz de Lidarr).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LookupAlbum {
    #[serde(default)]
    foreign_album_id: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    release_date: Option<String>,
    #[serde(default)]
    album_type: Option<String>,
    #[serde(default)]
    secondary_types: Option<Vec<String>>,
    #[serde(default)]
    artist: Option<LookupArtist>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LookupArtist {
    #[serde(default)]
    artist_name: String,
    #[serde(default)]
    foreign_artist_id: String,
}

impl LookupAlbum {
    fn into_mb_album(self, score: i64) -> Option<MbAlbum> {
        let artist = self
            .artist
            .map(|artist| artist.artist_name)
            .unwrap_or_default();
        let year = self
            .release_date
            .as_deref()
            .and_then(|date| date.get(..4))
            .and_then(|year| year.parse().ok());
        MbAlbum::new(
            self.foreign_album_id,
            self.title,
            artist,
            year,
            self.album_type,
            self.secondary_types.unwrap_or_default(),
            score,
        )
    }
}

/// Réglages appliqués à un artiste que 7MI ajoute dans Lidarr.
#[derive(Debug, Clone)]
pub struct AddOptions {
    pub quality_profile_id: i64,
    pub metadata_profile_id: i64,
    pub root_folder: String,
}

#[derive(Clone)]
pub struct LidarrClient {
    http: reqwest::Client,
    base_url: String,
    api_key: String,
}

impl LidarrClient {
    async fn send<T: DeserializeOwned>(
        &self,
        method: Method,
        path: &str,
        query: &[(&str, String)],
        body: Option<Value>,
        timeout: Duration,
    ) -> Result<T, LidarrError> {
        let mut request = self
            .http
            .request(method, format!("{}/api/v1/{path}", self.base_url))
            .header("X-Api-Key", &self.api_key)
            .query(query)
            .timeout(timeout);
        if let Some(body) = body {
            request = request.json(&body);
        }
        let response = request.send().await?;
        let status = response.status();
        let text = response.text().await?;
        if !status.is_success() {
            return Err(LidarrError::Status {
                status: status.as_u16(),
                message: error_message(&text),
            });
        }
        serde_json::from_str(&text).map_err(|error| LidarrError::Decode(error.to_string()))
    }

    async fn get<T: DeserializeOwned>(
        &self,
        path: &str,
        query: &[(&str, String)],
    ) -> Result<T, LidarrError> {
        self.send(Method::GET, path, query, None, TIMEOUT).await
    }

    pub async fn version(&self) -> Result<String, LidarrError> {
        let status: Value = self.get("system/status", &[]).await?;
        status
            .get("version")
            .and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| LidarrError::Decode("missing version".to_string()))
    }

    pub async fn quality_profiles(&self) -> Result<Vec<Profile>, LidarrError> {
        self.get("qualityprofile", &[]).await
    }

    pub async fn metadata_profiles(&self) -> Result<Vec<Profile>, LidarrError> {
        self.get("metadataprofile", &[]).await
    }

    pub async fn root_folders(&self) -> Result<Vec<RootFolder>, LidarrError> {
        self.get("rootfolder", &[]).await
    }

    pub async fn find_album(&self, mbid: &str) -> Result<Option<LidarrAlbum>, LidarrError> {
        let albums: Vec<LidarrAlbum> = self
            .get("album", &[("foreignAlbumId", mbid.to_string())])
            .await?;
        Ok(albums.into_iter().next())
    }

    /// `None` quand l'album a été retiré de Lidarr.
    pub async fn album(&self, id: i64) -> Result<Option<LidarrAlbum>, LidarrError> {
        match self.get(&format!("album/{id}"), &[]).await {
            Ok(album) => Ok(Some(album)),
            Err(LidarrError::Status { status: 404, .. }) => Ok(None),
            Err(error) => Err(error),
        }
    }

    pub async fn lookup_album(&self, mbid: &str) -> Result<Option<Value>, LidarrError> {
        let results: Vec<Value> = self
            .send(
                Method::GET,
                "album/lookup",
                &[("term", format!("lidarr:{mbid}"))],
                None,
                SLOW_TIMEOUT,
            )
            .await?;
        Ok(results
            .into_iter()
            .find(|album| album.get("foreignAlbumId").and_then(Value::as_str) == Some(mbid)))
    }

    /// Recherche libre d'albums : Lidarr interroge son proxy MusicBrainz (mis en cache côté serveur).
    pub async fn search_albums(&self, term: &str) -> Result<Vec<MbAlbum>, LidarrError> {
        let results: Vec<LookupAlbum> = self
            .send(
                Method::GET,
                "album/lookup",
                &[("term", term.to_string())],
                None,
                TIMEOUT,
            )
            .await?;
        let total = results.len() as i64;
        Ok(results
            .into_iter()
            .enumerate()
            .filter_map(|(index, album)| album.into_mb_album((total - index as i64).max(1)))
            .collect())
    }

    /// Métadonnées normalisées d'un album Lidarr désigné par son MBID de release-group.
    /// Délai court : sert aussi aux recherches et pochettes interactives.
    pub async fn lookup_album_info(&self, mbid: &str) -> Result<Option<MbAlbum>, LidarrError> {
        let results: Vec<LookupAlbum> = self
            .send(
                Method::GET,
                "album/lookup",
                &[("term", format!("lidarr:{mbid}"))],
                None,
                TIMEOUT,
            )
            .await?;
        Ok(results
            .into_iter()
            .find(|album| album.foreign_album_id.trim() == mbid)
            .and_then(|album| album.into_mb_album(100)))
    }

    /// MBID MusicBrainz d'un artiste cherché par son nom.
    pub async fn lookup_artist_mbid(&self, name: &str) -> Result<Option<String>, LidarrError> {
        let results: Vec<LookupArtist> = self
            .send(
                Method::GET,
                "artist/lookup",
                &[("term", name.to_string())],
                None,
                TIMEOUT,
            )
            .await?;
        Ok(results
            .into_iter()
            .map(|artist| artist.foreign_artist_id.trim().to_string())
            .find(|id| !id.is_empty()))
    }

    /// Ajoute l'album (et son artiste si besoin), le surveille et lance sa recherche.
    pub async fn add_album(
        &self,
        mbid: &str,
        lookup: Value,
        options: &AddOptions,
    ) -> Result<LidarrAlbum, LidarrError> {
        self.send(
            Method::POST,
            "album",
            &[],
            Some(new_album_payload(mbid, lookup, options)),
            SLOW_TIMEOUT,
        )
        .await
    }

    pub async fn set_monitored(&self, album_id: i64, monitored: bool) -> Result<(), LidarrError> {
        let _: Value = self
            .send(
                Method::PUT,
                "album/monitor",
                &[],
                Some(json!({ "albumIds": [album_id], "monitored": monitored })),
                TIMEOUT,
            )
            .await?;
        Ok(())
    }

    pub async fn search_album(&self, album_id: i64) -> Result<(), LidarrError> {
        let _: Value = self
            .send(
                Method::POST,
                "command",
                &[],
                Some(json!({ "name": "AlbumSearch", "albumIds": [album_id] })),
                TIMEOUT,
            )
            .await?;
        Ok(())
    }

    /// File de téléchargement, par identifiant d'album Lidarr.
    pub async fn queue(&self) -> Result<HashMap<i64, QueueState>, LidarrError> {
        let mut states: HashMap<i64, QueueState> = HashMap::new();
        for page in 1..=MAX_QUEUE_PAGES {
            let result: QueuePage = self
                .get(
                    "queue",
                    &[
                        ("page", page.to_string()),
                        ("pageSize", QUEUE_PAGE_SIZE.to_string()),
                    ],
                )
                .await?;
            for record in &result.records {
                let Some(album_id) = record.album_id else {
                    continue;
                };
                let state = record.state();
                // Un album peut avoir plusieurs entrées : un téléchargement actif
                // l'emporte sur une tentative précédente en échec.
                if matches!(state, QueueState::Downloading { .. })
                    || !states.contains_key(&album_id)
                {
                    states.insert(album_id, state);
                }
            }
            if result.records.is_empty() || page * QUEUE_PAGE_SIZE >= result.total_records {
                break;
            }
        }
        Ok(states)
    }
}

fn new_album_payload(mbid: &str, mut album: Value, options: &AddOptions) -> Value {
    album["monitored"] = json!(true);
    album["addOptions"] = json!({ "searchForNewAlbum": true });
    let known_artist = album
        .pointer("/artist/id")
        .and_then(Value::as_i64)
        .is_some_and(|id| id > 0);
    if !known_artist {
        if !album["artist"].is_object() {
            album["artist"] = json!({});
        }
        let artist = &mut album["artist"];
        artist["monitored"] = json!(true);
        artist["monitorNewItems"] = json!("none");
        artist["qualityProfileId"] = json!(options.quality_profile_id);
        artist["metadataProfileId"] = json!(options.metadata_profile_id);
        artist["rootFolderPath"] = json!(options.root_folder);
        // `monitor: none` seul désactiverait aussi l'album demandé : après l'ajout d'un
        // artiste, Lidarr applique ces options à toute sa discographie.
        artist["addOptions"] = json!({
            "monitor": "none",
            "albumsToMonitor": [mbid],
            "searchForMissingAlbums": false,
        });
    }
    album
}

/// Lidarr renvoie `{message}` ou une liste `[{errorMessage}]` selon l'erreur.
fn error_message(body: &str) -> String {
    let parsed: Option<Value> = serde_json::from_str(body).ok();
    let message = parsed.as_ref().and_then(|value| {
        value
            .get("message")
            .or_else(|| value.pointer("/0/errorMessage"))
            .and_then(Value::as_str)
    });
    message
        .unwrap_or("unexpected error")
        .chars()
        .take(300)
        .collect()
}

/// `None` tant que LIDARR_URL et LIDARR_API_KEY ne sont pas renseignés.
pub fn lidarr_client(state: &AppState) -> Option<LidarrClient> {
    Some(LidarrClient {
        http: state.http.clone(),
        base_url: state.config.lidarr_url.clone()?,
        api_key: state.config.lidarr_api_key.clone()?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn options() -> AddOptions {
        AddOptions {
            quality_profile_id: 2,
            metadata_profile_id: 3,
            root_folder: "/music".to_string(),
        }
    }

    #[test]
    fn new_artist_only_monitors_the_requested_album() {
        let payload = new_album_payload(
            "rg-1",
            json!({ "foreignAlbumId": "rg-1", "artist": { "artistName": "A" } }),
            &options(),
        );
        assert_eq!(payload["monitored"], true);
        assert_eq!(payload["addOptions"]["searchForNewAlbum"], true);
        assert_eq!(payload["artist"]["artistName"], "A");
        assert_eq!(payload["artist"]["rootFolderPath"], "/music");
        assert_eq!(payload["artist"]["monitorNewItems"], "none");
        assert_eq!(
            payload["artist"]["addOptions"]["albumsToMonitor"],
            json!(["rg-1"])
        );
    }

    #[test]
    fn existing_artist_settings_are_left_alone() {
        let payload = new_album_payload(
            "rg-1",
            json!({ "artist": { "id": 7, "qualityProfileId": 9 } }),
            &options(),
        );
        assert_eq!(payload["artist"], json!({ "id": 7, "qualityProfileId": 9 }));
    }

    #[test]
    fn queue_records_map_to_states() {
        let record = |value: Value| {
            serde_json::from_value::<QueueRecord>(value)
                .unwrap()
                .state()
        };
        assert_eq!(
            record(json!({ "size": 200, "sizeleft": 50, "trackedDownloadState": "downloading" })),
            QueueState::Downloading { progress: 75 }
        );
        assert_eq!(
            record(json!({ "trackedDownloadState": "downloadFailed", "errorMessage": "dead" })),
            QueueState::Failed {
                message: "dead".to_string()
            }
        );
        assert_eq!(
            record(json!({
                "trackedDownloadState": "importBlocked",
                "statusMessages": [{ "title": "x", "messages": ["No match"] }]
            })),
            QueueState::Blocked {
                message: "No match".to_string()
            }
        );
    }

    #[test]
    fn lookup_albums_map_to_musicbrainz_metadata() {
        let value = json!({
            "foreignAlbumId": " rg-1 ",
            "title": " Discovery ",
            "releaseDate": "2001-03-12T00:00:00Z",
            "albumType": "Album",
            "secondaryTypes": [],
            "artist": { "artistName": "Daft Punk", "foreignArtistId": "artist-1" }
        });
        let raw: LookupAlbum = serde_json::from_value(value).unwrap();
        let album = raw.into_mb_album(1000).unwrap();
        assert_eq!(album.mbid, "rg-1");
        assert_eq!(album.title, "Discovery");
        assert_eq!(album.artist, "Daft Punk");
        assert_eq!(album.year, Some(2001));
        assert_eq!(album.release_type.as_deref(), Some("Album"));
        assert_eq!(album.score, 1000);
    }

    #[test]
    fn reads_both_error_shapes() {
        assert_eq!(error_message(r#"{"message":"NotFound"}"#), "NotFound");
        assert_eq!(
            error_message(r#"[{"errorMessage":"Bad path"}]"#),
            "Bad path"
        );
        assert_eq!(error_message("<html>"), "unexpected error");
    }
}
