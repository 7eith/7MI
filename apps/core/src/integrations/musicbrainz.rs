use std::{
    collections::HashMap,
    path::PathBuf,
    sync::Arc,
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize, de::DeserializeOwned};
use tokio::sync::Mutex;

use crate::{
    crypto::{now_unix, sha256_hex},
    error::ApiError,
    state::AppState,
};

const MB_TIMEOUT: Duration = Duration::from_secs(10);
const MIN_INTERVAL: Duration = Duration::from_millis(1000);
const CACHE_TTL_SECS: i64 = 15 * 60;
/// MusicBrainz refuse une partie des requêtes de tout le monde aux heures chargées (503,
/// `Retry-After: 1`), même sous la limite de débit. `wait_turn` espace déjà les essais.
const MAX_ATTEMPTS: u32 = 6;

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

/// Album MusicBrainz avec son artiste, tel que proposé à la demande.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MbAlbum {
    pub mbid: String,
    pub title: String,
    pub artist: String,
    pub year: Option<i64>,
    pub release_type: Option<String>,
    pub secondary_types: Vec<String>,
    #[serde(default)]
    score: i64,
}

impl MbAlbum {
    fn from_raw(raw: RawReleaseGroup) -> Option<Self> {
        let score = raw.score.unwrap_or_default();
        let artist: String = raw
            .artist_credit
            .iter()
            .flatten()
            .map(|credit| format!("{}{}", credit.name, credit.joinphrase))
            .collect();
        let group = MbReleaseGroup::from(raw);
        let artist = artist.trim().to_string();
        if group.id.is_empty() || group.title.is_empty() || artist.is_empty() {
            return None;
        }
        Some(Self {
            year: group
                .first_release_date
                .as_deref()
                .and_then(|date| date.get(..4))
                .and_then(|year| year.parse().ok()),
            mbid: group.id,
            title: group.title,
            artist,
            release_type: group.primary_type,
            secondary_types: group.secondary_types,
            score,
        })
    }

    /// Les albums studio passent avant les lives, remix et compilations, et l'artiste
    /// cherché avant les albums qui ne font que le citer dans leur titre.
    fn rank(&self, wanted: &str) -> i64 {
        let mut rank = self.score;
        if !self.secondary_types.is_empty() {
            rank -= 40;
        }
        if self.release_type.as_deref() != Some("Album") {
            rank -= 15;
        }
        if compact(&self.artist) == wanted || compact(&self.title) == wanted {
            rank += 25;
        }
        rank
    }
}

fn compact(value: &str) -> String {
    value
        .chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn search_query(words: &[String]) -> String {
    let clauses: Vec<String> = words
        .iter()
        .map(|word| {
            // Entre guillemets, un mot ne peut pas être lu comme un opérateur Lucene.
            let word: String = word.chars().filter(|c| !matches!(c, '"' | '\\')).collect();
            format!("(releasegroup:\"{word}\" OR artist:\"{word}\")")
        })
        .collect();
    format!(
        "{} AND (primarytype:album OR primarytype:ep OR primarytype:single)",
        clauses.join(" AND ")
    )
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CachedSearch {
    fetched_at: i64,
    albums: Vec<MbAlbum>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CachedReleaseGroups {
    fetched_at: i64,
    release_groups: Vec<MbReleaseGroup>,
}

const MAX_KNOWN_ALBUMS: usize = 5_000;

/// Évite de redemander à MusicBrainz, au moment d'une demande, un album qu'il vient de décrire.
#[derive(Clone, Default)]
pub struct KnownAlbums(Arc<std::sync::Mutex<HashMap<String, MbAlbum>>>);

impl KnownAlbums {
    fn remember(&self, albums: impl IntoIterator<Item = MbAlbum>) {
        let Ok(mut known) = self.0.lock() else { return };
        if known.len() > MAX_KNOWN_ALBUMS {
            known.clear();
        }
        known.extend(albums.into_iter().map(|album| (album.mbid.clone(), album)));
    }

    fn get(&self, mbid: &str) -> Option<MbAlbum> {
        self.0.lock().ok()?.get(mbid).cloned()
    }
}

#[derive(Clone)]
pub struct MusicBrainzClient {
    http: reqwest::Client,
    base_url: String,
    user_agent: String,
    cache_dir: PathBuf,
    gate: Arc<Mutex<Instant>>,
    known: KnownAlbums,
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

        let payload: RawReleaseGroupResponse = self
            .get(
                "release-group",
                &[
                    ("artist", mbid.to_string()),
                    ("limit", "25".to_string()),
                    ("inc", "artist-credits".to_string()),
                ],
            )
            .await?;

        let raw_groups = payload.release_groups.unwrap_or_default();
        self.known
            .remember(raw_groups.iter().cloned().filter_map(MbAlbum::from_raw));
        let mut groups: Vec<MbReleaseGroup> = raw_groups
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
        let payload: RawArtistSearchResponse = self
            .get(
                "artist",
                &[
                    ("query", format!("artist:\"{}\"", name.replace('"', ""))),
                    ("limit", "1".to_string()),
                ],
            )
            .await?;
        Ok(payload
            .artists
            .and_then(|artists| artists.into_iter().next())
            .map(|artist| artist.id)
            .filter(|id| !id.trim().is_empty()))
    }

    /// Recherche d'albums, EP et singles : chaque mot doit figurer dans le titre ou l'artiste.
    pub async fn search_release_groups(
        &self,
        words: &[String],
    ) -> Result<Vec<MbAlbum>, MusicBrainzError> {
        if words.is_empty() {
            return Ok(Vec::new());
        }
        let key = sha256_hex(&words.join(" ").to_lowercase());
        let cache_path = self
            .cache_dir
            .join("musicbrainz")
            .join(format!("search-{}.json", &key[..32]));
        if let Ok(raw) = std::fs::read_to_string(&cache_path)
            && let Ok(cached) = serde_json::from_str::<CachedSearch>(&raw)
            && cached.fetched_at + CACHE_TTL_SECS > now_unix()
        {
            self.known.remember(cached.albums.iter().cloned());
            return Ok(cached.albums);
        }

        let payload: RawReleaseGroupResponse = self
            .get(
                "release-group",
                &[("query", search_query(words)), ("limit", "50".to_string())],
            )
            .await?;
        let mut albums: Vec<MbAlbum> = payload
            .release_groups
            .unwrap_or_default()
            .into_iter()
            .filter_map(MbAlbum::from_raw)
            .collect();
        let wanted = compact(&words.concat());
        albums.sort_by_key(|album| std::cmp::Reverse(album.rank(&wanted)));

        self.known.remember(albums.iter().cloned());
        let cached = CachedSearch {
            fetched_at: now_unix(),
            albums: albums.clone(),
        };
        if let Some(parent) = cache_path.parent()
            && std::fs::create_dir_all(parent).is_ok()
            && let Ok(serialized) = serde_json::to_vec(&cached)
            && let Err(error) = std::fs::write(&cache_path, serialized)
        {
            tracing::warn!(%error, "écriture cache recherche MusicBrainz impossible");
        }
        Ok(albums)
    }

    pub async fn release_group(&self, mbid: &str) -> Result<Option<MbAlbum>, MusicBrainzError> {
        if let Some(album) = self.known.get(mbid) {
            return Ok(Some(album));
        }
        let result: Result<RawReleaseGroup, _> = self
            .get(
                &format!("release-group/{mbid}"),
                &[("inc", "artist-credits".to_string())],
            )
            .await;
        match result {
            Ok(raw) => Ok(MbAlbum::from_raw(raw)),
            Err(MusicBrainzError::Status(400 | 404)) => Ok(None),
            Err(error) => Err(error),
        }
    }

    async fn get<T: DeserializeOwned>(
        &self,
        path: &str,
        query: &[(&str, String)],
    ) -> Result<T, MusicBrainzError> {
        let mut attempt = 1;
        loop {
            self.wait_turn().await;
            let response = self
                .http
                .get(format!(
                    "{}/ws/2/{path}",
                    self.base_url.trim_end_matches('/')
                ))
                .query(query)
                .query(&[("fmt", "json")])
                .header(reqwest::header::USER_AGENT, &self.user_agent)
                .timeout(MB_TIMEOUT)
                .send()
                .await;
            let response = match response {
                Ok(response) => response,
                // Connexion coupée : même traitement qu'un refus. Un délai dépassé a déjà trop duré.
                Err(error) if !error.is_timeout() && attempt < MAX_ATTEMPTS => {
                    attempt += 1;
                    continue;
                }
                Err(error) => return Err(error.into()),
            };
            let status = response.status().as_u16();
            if matches!(status, 429 | 503) && attempt < MAX_ATTEMPTS {
                attempt += 1;
                continue;
            }
            if !response.status().is_success() {
                return Err(MusicBrainzError::Status(status));
            }
            return response
                .json()
                .await
                .map_err(|error| MusicBrainzError::Decode(error.to_string()));
        }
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

#[derive(Debug, Clone, Deserialize)]
struct RawReleaseGroup {
    id: String,
    title: String,
    #[serde(rename = "first-release-date", default)]
    first_release_date: Option<String>,
    #[serde(rename = "primary-type", default)]
    primary_type: Option<String>,
    #[serde(rename = "secondary-types", default)]
    secondary_types: Option<Vec<String>>,
    #[serde(rename = "artist-credit", default)]
    artist_credit: Option<Vec<RawArtistCredit>>,
    #[serde(default)]
    score: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
struct RawArtistCredit {
    name: String,
    #[serde(default)]
    joinphrase: String,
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
        known: state.musicbrainz_albums.clone(),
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
            artist_credit: None,
            score: None,
        };
        let group = MbReleaseGroup::from(raw);
        assert_eq!(group.id, "rg-1");
        assert_eq!(group.title, "Discovery");
        assert_eq!(group.primary_type.as_deref(), Some("Album"));
        assert_eq!(group.secondary_types, vec!["Electronic"]);
    }

    #[test]
    fn studio_albums_and_exact_matches_rank_first() {
        let album = |title: &str, kind: &str, secondary: &[&str], score: i64| MbAlbum {
            mbid: title.to_string(),
            title: title.to_string(),
            artist: "Daft Punk".to_string(),
            year: None,
            release_type: Some(kind.to_string()),
            secondary_types: secondary.iter().map(|value| value.to_string()).collect(),
            score,
        };
        let studio = album("Discovery", "Album", &[], 90);
        assert!(studio.rank("daftpunk") > album("Live", "Album", &["Live"], 95).rank("daftpunk"));
        assert!(studio.rank("daftpunk") > album("Single", "Single", &[], 95).rank("daftpunk"));
    }

    #[test]
    fn search_words_cannot_inject_lucene_operators() {
        let query = search_query(&["a\"b".to_string(), "OR".to_string()]);
        assert!(query.starts_with(
            "(releasegroup:\"ab\" OR artist:\"ab\") AND (releasegroup:\"OR\" OR artist:\"OR\")"
        ));
    }
}
