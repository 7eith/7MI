use std::time::Duration;

use bytes::Bytes;
use reqwest::{
    Client, Response, StatusCode,
    header::{CONTENT_TYPE, RANGE},
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::Value;
use sqlx::Row;

use crate::{
    crypto::{decode_key, decrypt_secret, encrypt_secret, generate_salt, now_unix, subsonic_token},
    error::ApiError,
    state::AppState,
};

const SUBSONIC_VERSION: &str = "1.16.1";
const REGULAR_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Clone, Debug)]
pub struct NavidromeCredentials {
    pub base_url: String,
    pub username: String,
    pub token: String,
    pub salt: String,
    pub client_name: String,
}

#[derive(Debug, thiserror::Error)]
pub enum SubsonicError {
    #[error("Navidrome service account is not configured")]
    NotConfigured,
    #[error("Navidrome request: {0}")]
    Http(#[from] reqwest::Error),
    #[error("Invalid Navidrome response: {0}")]
    Decode(String),
    #[error("Navidrome returned error {code}: {message}")]
    Api { code: i64, message: String },
}

impl From<SubsonicError> for ApiError {
    fn from(error: SubsonicError) -> Self {
        match error {
            SubsonicError::NotConfigured => ApiError::new(
                StatusCode::SERVICE_UNAVAILABLE,
                "navidrome_not_configured",
                "Navidrome service account is not configured",
            ),
            SubsonicError::Api { code: 70, .. } => {
                ApiError::not_found("not_found", "Not found in music library")
            }
            SubsonicError::Api { code, message } => {
                tracing::warn!(code, %message, "erreur API Navidrome");
                ApiError::upstream("navidrome_error", format!("Navidrome error: {message}"))
            }
            SubsonicError::Http(error) => {
                tracing::warn!(%error, "Navidrome injoignable");
                ApiError::upstream("navidrome_unreachable", "Navidrome is unreachable")
            }
            SubsonicError::Decode(error) => {
                tracing::warn!(%error, "réponse Navidrome illisible");
                ApiError::upstream("navidrome_invalid_response", "Invalid Navidrome response")
            }
        }
    }
}

#[derive(Clone)]
pub struct SubsonicClient {
    http: Client,
    credentials: NavidromeCredentials,
}

impl SubsonicClient {
    pub fn new(http: Client, credentials: NavidromeCredentials) -> Self {
        Self { http, credentials }
    }

    fn endpoint_url(&self, endpoint: &str) -> String {
        format!(
            "{}/rest/{}.view",
            self.credentials.base_url.trim_end_matches('/'),
            endpoint
        )
    }

    fn base_query(&self) -> Vec<(&'static str, String)> {
        vec![
            ("u", self.credentials.username.clone()),
            ("t", self.credentials.token.clone()),
            ("s", self.credentials.salt.clone()),
            ("v", SUBSONIC_VERSION.to_string()),
            ("c", self.credentials.client_name.clone()),
            ("f", "json".to_string()),
        ]
    }

    async fn get_value(
        &self,
        endpoint: &str,
        params: &[(&str, String)],
    ) -> Result<Value, SubsonicError> {
        let mut query = self.base_query();
        query.extend(params.iter().cloned());
        let response = self
            .http
            .get(self.endpoint_url(endpoint))
            .query(&query)
            .timeout(REGULAR_TIMEOUT)
            .send()
            .await?;
        parse_root(response).await
    }

    async fn get<T: DeserializeOwned>(
        &self,
        endpoint: &str,
        params: &[(&str, String)],
    ) -> Result<T, SubsonicError> {
        let root = self.get_value(endpoint, params).await?;
        serde_json::from_value(root).map_err(|error| SubsonicError::Decode(error.to_string()))
    }

    pub async fn ping(&self) -> Result<(), SubsonicError> {
        let _: Empty = self.get("ping", &[]).await?;
        Ok(())
    }

    pub async fn search3(
        &self,
        query: &str,
        artist_count: u32,
        album_count: u32,
        song_count: u32,
    ) -> Result<SearchResults, SubsonicError> {
        let raw: SearchResult3Response = self
            .get(
                "search3",
                &[
                    ("query", query.to_string()),
                    ("artistCount", artist_count.to_string()),
                    ("albumCount", album_count.to_string()),
                    ("songCount", song_count.to_string()),
                ],
            )
            .await?;
        let result = raw.search_result3.unwrap_or_default();
        Ok(SearchResults {
            artists: result
                .artist
                .unwrap_or_default()
                .into_iter()
                .map(Into::into)
                .collect(),
            albums: result
                .album
                .unwrap_or_default()
                .into_iter()
                .map(Into::into)
                .collect(),
            tracks: result
                .song
                .unwrap_or_default()
                .into_iter()
                .map(Into::into)
                .collect(),
        })
    }

    pub async fn get_album_list2(
        &self,
        list_type: &str,
        size: u32,
        offset: u32,
    ) -> Result<Vec<Album>, SubsonicError> {
        let raw: AlbumList2Response = self
            .get(
                "getAlbumList2",
                &[
                    ("type", list_type.to_string()),
                    ("size", size.to_string()),
                    ("offset", offset.to_string()),
                ],
            )
            .await?;
        Ok(raw
            .album_list2
            .and_then(|list| list.album)
            .unwrap_or_default()
            .into_iter()
            .map(Into::into)
            .collect())
    }

    pub async fn get_album(&self, id: &str) -> Result<(Album, Vec<Track>), SubsonicError> {
        let raw: AlbumResponse = self.get("getAlbum", &[("id", id.to_string())]).await?;
        let raw_album = raw
            .album
            .ok_or_else(|| SubsonicError::Decode("album missing from response".to_string()))?;
        let mut tracks: Vec<Track> = raw_album
            .song
            .clone()
            .unwrap_or_default()
            .into_iter()
            .map(Into::into)
            .collect();
        tracks.sort_by_key(|track| {
            (
                track.disc_number.unwrap_or(1),
                track.track_number.unwrap_or(0),
            )
        });
        Ok((raw_album.into(), tracks))
    }

    pub async fn get_artist(&self, id: &str) -> Result<(Artist, Vec<Album>), SubsonicError> {
        let raw: ArtistResponse = self.get("getArtist", &[("id", id.to_string())]).await?;
        let raw_artist = raw
            .artist
            .ok_or_else(|| SubsonicError::Decode("artist missing from response".to_string()))?;
        let albums = raw_artist
            .album
            .clone()
            .unwrap_or_default()
            .into_iter()
            .map(Into::into)
            .collect();
        Ok((raw_artist.into(), albums))
    }

    pub async fn get_artists(&self) -> Result<Vec<Artist>, SubsonicError> {
        let raw: ArtistsResponse = self.get("getArtists", &[]).await?;
        let mut artists: Vec<Artist> = raw
            .artists
            .and_then(|index| index.index)
            .unwrap_or_default()
            .into_iter()
            .flat_map(|index| index.artist.unwrap_or_default())
            .map(Into::into)
            .collect();
        artists.sort_by_key(|a| a.name.to_lowercase());
        Ok(artists)
    }

    pub async fn get_song(&self, id: &str) -> Result<Track, SubsonicError> {
        let raw: SongResponse = self.get("getSong", &[("id", id.to_string())]).await?;
        raw.song
            .map(Into::into)
            .ok_or_else(|| SubsonicError::Decode("track missing from response".to_string()))
    }

    /// Métadonnées minimales d'un morceau pour la recherche de paroles (LRCLIB).
    pub async fn get_song_meta(&self, id: &str) -> Result<NavidromeTrackMeta, SubsonicError> {
        let track = self.get_song(id).await?;
        Ok(NavidromeTrackMeta {
            title: track.title,
            artist: track.artist.unwrap_or_default(),
            album: track.album,
            duration: track.duration,
        })
    }

    pub async fn get_genres(&self) -> Result<Vec<Genre>, SubsonicError> {
        let raw: GenresResponse = self.get("getGenres", &[]).await?;
        Ok(raw
            .genres
            .map(|genres| {
                genres
                    .genre
                    .into_iter()
                    .map(|genre| Genre {
                        value: genre.value,
                        song_count: genre.song_count,
                        album_count: genre.album_count,
                    })
                    .collect()
            })
            .unwrap_or_default())
    }

    pub async fn get_random_songs(
        &self,
        size: u32,
        genre: Option<&str>,
    ) -> Result<Vec<Track>, SubsonicError> {
        let mut params = vec![("size", size.to_string())];
        if let Some(genre) = genre.map(str::trim).filter(|value| !value.is_empty()) {
            params.push(("genre", genre.to_string()));
        }
        let raw: RandomSongsResponse = self.get("getRandomSongs", &params).await?;
        Ok(raw
            .random_songs
            .and_then(|result| result.song)
            .unwrap_or_default()
            .into_iter()
            .map(Into::into)
            .collect())
    }

    pub async fn get_similar_songs2(
        &self,
        id: &str,
        count: u32,
    ) -> Result<Vec<Track>, SubsonicError> {
        let raw: SimilarSongs2Response = self
            .get(
                "getSimilarSongs2",
                &[("id", id.to_string()), ("count", count.to_string())],
            )
            .await?;
        Ok(raw
            .similar_songs2
            .and_then(|result| result.song)
            .unwrap_or_default()
            .into_iter()
            .map(Into::into)
            .collect())
    }

    pub async fn get_cover_art(
        &self,
        id: &str,
        size: u32,
    ) -> Result<(Bytes, Option<String>), SubsonicError> {
        let mut query = self.base_query();
        query.push(("id", id.to_string()));
        query.push(("size", size.to_string()));
        let response = self
            .http
            .get(self.endpoint_url("getCoverArt"))
            .query(&query)
            .timeout(REGULAR_TIMEOUT)
            .send()
            .await?;
        let status = response.status();
        let content_type = response
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .map(ToOwned::to_owned);
        let bytes = response.bytes().await?;
        if !status.is_success() {
            return Err(SubsonicError::Decode(format!("HTTP {status}")));
        }
        if content_type
            .as_deref()
            .is_some_and(|value| value.contains("application/json"))
        {
            return Err(parse_json_error(&bytes));
        }
        Ok((bytes, content_type))
    }

    /// Requête de streaming : aucun timeout global, en-tête Range transmis tel quel.
    pub async fn stream(
        &self,
        id: &str,
        format: Option<&str>,
        max_bit_rate: Option<u32>,
        range: Option<&str>,
    ) -> Result<Response, SubsonicError> {
        let mut query = self.base_query();
        query.push(("id", id.to_string()));
        if let Some(format) = format {
            query.push(("format", format.to_string()));
        }
        if let Some(max_bit_rate) = max_bit_rate {
            query.push(("maxBitRate", max_bit_rate.to_string()));
        }
        let mut request = self.http.get(self.endpoint_url("stream")).query(&query);
        if let Some(range) = range {
            request = request.header(RANGE, range);
        }
        let response = request.send().await?;
        let status = response.status();
        let content_type = response
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .map(ToOwned::to_owned);

        if content_type
            .as_deref()
            .is_some_and(|value| value.contains("application/json"))
            && (status.is_success() || status == StatusCode::RANGE_NOT_SATISFIABLE)
        {
            let bytes = response.bytes().await?;
            return Err(parse_json_error(&bytes));
        }

        if !(status.is_success()
            || status == StatusCode::PARTIAL_CONTENT
            || status == StatusCode::RANGE_NOT_SATISFIABLE)
        {
            let bytes = response.bytes().await.unwrap_or_default();
            let parsed = parse_json_error(&bytes);
            if matches!(parsed, SubsonicError::Api { .. }) {
                return Err(parsed);
            }
            return Err(SubsonicError::Decode(format!("HTTP {status}")));
        }
        Ok(response)
    }

    pub async fn scrobble(
        &self,
        id: &str,
        submission: bool,
        time_ms: Option<i64>,
    ) -> Result<(), SubsonicError> {
        let mut params = vec![
            ("id", id.to_string()),
            ("submission", submission.to_string()),
        ];
        if let Some(time_ms) = time_ms {
            params.push(("time", time_ms.to_string()));
        }
        let _: Empty = self.get("scrobble", &params).await?;
        Ok(())
    }

    pub async fn get_lyrics_by_song_id(&self, id: &str) -> Result<Value, SubsonicError> {
        let root = self
            .get_value("getLyricsBySongId", &[("id", id.to_string())])
            .await?;
        Ok(root.get("lyricsList").cloned().unwrap_or(Value::Null))
    }

    pub async fn start_scan(&self) -> Result<Option<ScanStatus>, SubsonicError> {
        let raw: ScanStatusResponse = self.get("startScan", &[]).await?;
        Ok(raw.scan_status)
    }
}

async fn parse_root(response: Response) -> Result<Value, SubsonicError> {
    let status = response.status();
    if !status.is_success() {
        return Err(SubsonicError::Decode(format!("HTTP {status}")));
    }
    let value: Value = response.json().await?;
    let root = value
        .get("subsonic-response")
        .cloned()
        .ok_or_else(|| SubsonicError::Decode("subsonic-response manquant".to_string()))?;
    if root.get("status").and_then(Value::as_str) != Some("ok") {
        let code = root
            .pointer("/error/code")
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let message = root
            .pointer("/error/message")
            .and_then(Value::as_str)
            .unwrap_or("unknown error")
            .to_string();
        return Err(SubsonicError::Api { code, message });
    }
    Ok(root)
}

fn parse_json_error(bytes: &Bytes) -> SubsonicError {
    let Ok(value) = serde_json::from_slice::<Value>(bytes) else {
        return SubsonicError::Decode("unreadable error response".to_string());
    };
    let root = value.get("subsonic-response");
    let code = root
        .and_then(|root| root.pointer("/error/code"))
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let message = root
        .and_then(|root| root.pointer("/error/message"))
        .and_then(Value::as_str)
        .unwrap_or("unknown error")
        .to_string();
    SubsonicError::Api { code, message }
}

fn artwork_url(cover_art: Option<&str>, size: u32) -> Option<String> {
    cover_art.map(|cover| format!("/api/cover/{}?size={size}", encode_segment(cover)))
}

fn encode_segment(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

#[derive(Debug, Deserialize)]
struct Empty {}

// ── Modèles normalisés exposés par l'API Core ──────────────────────────────

#[derive(Debug, Clone, Serialize)]
pub struct Track {
    pub id: String,
    pub title: String,
    pub artist: Option<String>,
    pub artist_id: Option<String>,
    pub album: Option<String>,
    pub album_id: Option<String>,
    pub album_artist: Option<String>,
    pub track_number: Option<i64>,
    pub disc_number: Option<i64>,
    pub year: Option<i64>,
    pub genre: Option<String>,
    pub duration: Option<i64>,
    pub bit_rate: Option<i64>,
    pub size: Option<i64>,
    pub content_type: Option<String>,
    pub suffix: Option<String>,
    pub cover_art: Option<String>,
    pub artwork_url: Option<String>,
    pub play_count: Option<i64>,
    pub replay_gain: Option<ReplayGain>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub music_brainz_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplayGain {
    #[serde(rename = "track_gain")]
    pub track_gain: Option<f64>,
    #[serde(rename = "album_gain")]
    pub album_gain: Option<f64>,
    #[serde(rename = "track_peak")]
    pub track_peak: Option<f64>,
    #[serde(rename = "album_peak")]
    pub album_peak: Option<f64>,
}

/// Métadonnées transmises au fournisseur de paroles de repli.
#[derive(Debug, Clone)]
pub struct NavidromeTrackMeta {
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub duration: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Album {
    pub id: String,
    pub name: String,
    pub artist: Option<String>,
    pub artist_id: Option<String>,
    pub cover_art: Option<String>,
    pub artwork_url: Option<String>,
    pub song_count: Option<i64>,
    pub duration: Option<i64>,
    pub year: Option<i64>,
    pub genre: Option<String>,
    pub play_count: Option<i64>,
    pub created: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub music_brainz_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Artist {
    pub id: String,
    pub name: String,
    pub cover_art: Option<String>,
    pub artwork_url: Option<String>,
    pub image_url: Option<String>,
    pub album_count: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub music_brainz_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Genre {
    pub value: String,
    pub song_count: Option<i64>,
    pub album_count: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchResults {
    pub artists: Vec<Artist>,
    pub albums: Vec<Album>,
    pub tracks: Vec<Track>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanStatus {
    #[serde(default)]
    pub scanning: bool,
    #[serde(default)]
    pub count: Option<i64>,
}

// ── Réponses brutes OpenSubsonic ────────────────────────────────────────────

#[derive(Debug, Clone, Deserialize)]
struct RawChild {
    id: String,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    album: Option<String>,
    #[serde(default)]
    artist: Option<String>,
    #[serde(rename = "artistId", default)]
    artist_id: Option<String>,
    #[serde(rename = "albumArtist", default)]
    album_artist: Option<String>,
    #[serde(rename = "albumId", default)]
    album_id: Option<String>,
    #[serde(default)]
    parent: Option<String>,
    #[serde(default)]
    track: Option<i64>,
    #[serde(rename = "discNumber", default)]
    disc_number: Option<i64>,
    #[serde(default)]
    year: Option<i64>,
    #[serde(default)]
    genre: Option<String>,
    #[serde(default)]
    duration: Option<i64>,
    #[serde(rename = "bitRate", default)]
    bit_rate: Option<i64>,
    #[serde(default)]
    size: Option<i64>,
    #[serde(rename = "contentType", default)]
    content_type: Option<String>,
    #[serde(default)]
    suffix: Option<String>,
    #[serde(rename = "coverArt", default)]
    cover_art: Option<String>,
    #[serde(rename = "playCount", default)]
    play_count: Option<i64>,
    #[serde(rename = "replayGain", default)]
    replay_gain: Option<RawReplayGain>,
    #[serde(rename = "musicBrainzId", default, alias = "musicbrainz_id")]
    music_brainz_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct RawReplayGain {
    #[serde(rename = "trackGain", default)]
    track_gain: Option<f64>,
    #[serde(rename = "albumGain", default)]
    album_gain: Option<f64>,
    #[serde(rename = "trackPeak", default)]
    track_peak: Option<f64>,
    #[serde(rename = "albumPeak", default)]
    album_peak: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
struct RawAlbum {
    id: String,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    artist: Option<String>,
    #[serde(rename = "artistId", default)]
    artist_id: Option<String>,
    #[serde(rename = "coverArt", default)]
    cover_art: Option<String>,
    #[serde(rename = "songCount", default)]
    song_count: Option<i64>,
    #[serde(default)]
    duration: Option<i64>,
    #[serde(default)]
    year: Option<i64>,
    #[serde(default)]
    genre: Option<String>,
    #[serde(rename = "playCount", default)]
    play_count: Option<i64>,
    #[serde(default)]
    created: Option<String>,
    #[serde(default)]
    song: Option<Vec<RawChild>>,
    #[serde(rename = "musicBrainzId", default, alias = "musicbrainz_id")]
    music_brainz_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct RawArtist {
    id: String,
    #[serde(default)]
    name: Option<String>,
    #[serde(rename = "coverArt", default)]
    cover_art: Option<String>,
    #[serde(rename = "albumCount", default)]
    album_count: Option<i64>,
    #[serde(rename = "artistImageUrl", default)]
    image_url: Option<String>,
    #[serde(default)]
    album: Option<Vec<RawAlbum>>,
    #[serde(rename = "musicBrainzId", default, alias = "musicbrainz_id")]
    music_brainz_id: Option<String>,
}

impl From<RawChild> for Track {
    fn from(raw: RawChild) -> Self {
        let artwork_url = artwork_url(raw.cover_art.as_deref(), 300);
        Self {
            id: raw.id,
            title: raw.title.unwrap_or_else(|| "Unknown title".to_string()),
            artist: raw.artist,
            artist_id: raw.artist_id,
            album: raw.album,
            album_id: raw.album_id.or(raw.parent),
            album_artist: raw.album_artist,
            track_number: raw.track,
            disc_number: raw.disc_number,
            year: raw.year,
            genre: raw.genre,
            duration: raw.duration,
            bit_rate: raw.bit_rate,
            size: raw.size,
            content_type: raw.content_type,
            suffix: raw.suffix,
            cover_art: raw.cover_art,
            artwork_url,
            play_count: raw.play_count,
            replay_gain: raw.replay_gain.map(|gain| ReplayGain {
                track_gain: gain.track_gain,
                album_gain: gain.album_gain,
                track_peak: gain.track_peak,
                album_peak: gain.album_peak,
            }),
            music_brainz_id: raw.music_brainz_id,
        }
    }
}

impl From<RawAlbum> for Album {
    fn from(raw: RawAlbum) -> Self {
        let artwork_url = artwork_url(raw.cover_art.as_deref(), 600);
        Self {
            id: raw.id,
            name: raw.name.unwrap_or_else(|| "Unknown album".to_string()),
            artist: raw.artist,
            artist_id: raw.artist_id,
            cover_art: raw.cover_art,
            artwork_url,
            song_count: raw.song_count,
            duration: raw.duration,
            year: raw.year,
            genre: raw.genre,
            play_count: raw.play_count,
            created: raw.created,
            music_brainz_id: raw.music_brainz_id,
        }
    }
}

impl From<RawArtist> for Artist {
    fn from(raw: RawArtist) -> Self {
        let artwork_url = artwork_url(raw.cover_art.as_deref(), 300);
        Self {
            id: raw.id,
            name: raw.name.unwrap_or_else(|| "Unknown artist".to_string()),
            cover_art: raw.cover_art,
            artwork_url,
            image_url: raw.image_url,
            album_count: raw.album_count,
            music_brainz_id: raw.music_brainz_id,
        }
    }
}

#[derive(Debug, Default, Deserialize)]
struct RawSearchResult3 {
    #[serde(default)]
    artist: Option<Vec<RawArtist>>,
    #[serde(default)]
    album: Option<Vec<RawAlbum>>,
    #[serde(default)]
    song: Option<Vec<RawChild>>,
}

#[derive(Debug, Deserialize)]
struct SearchResult3Response {
    #[serde(rename = "searchResult3", default)]
    search_result3: Option<RawSearchResult3>,
}

#[derive(Debug, Deserialize)]
struct RawAlbumList2 {
    #[serde(default)]
    album: Option<Vec<RawAlbum>>,
}

#[derive(Debug, Deserialize)]
struct AlbumList2Response {
    #[serde(rename = "albumList2", default)]
    album_list2: Option<RawAlbumList2>,
}

#[derive(Debug, Deserialize)]
struct AlbumResponse {
    #[serde(default)]
    album: Option<RawAlbum>,
}

#[derive(Debug, Deserialize)]
struct ArtistResponse {
    #[serde(default)]
    artist: Option<RawArtist>,
}

#[derive(Debug, Deserialize)]
struct RawArtistIndex {
    #[serde(default)]
    artist: Option<Vec<RawArtist>>,
}

#[derive(Debug, Deserialize)]
struct RawArtistsIndex {
    #[serde(default)]
    index: Option<Vec<RawArtistIndex>>,
}

#[derive(Debug, Deserialize)]
struct ArtistsResponse {
    #[serde(default)]
    artists: Option<RawArtistsIndex>,
}

#[derive(Debug, Deserialize)]
struct RandomSongsResponse {
    #[serde(rename = "randomSongs", default)]
    random_songs: Option<RawRandomSongs>,
}

#[derive(Debug, Deserialize)]
struct RawRandomSongs {
    #[serde(default)]
    song: Option<Vec<RawChild>>,
}

#[derive(Debug, Deserialize)]
struct SimilarSongs2Response {
    #[serde(rename = "similarSongs2", default)]
    similar_songs2: Option<RawSimilarSongs2>,
}

#[derive(Debug, Deserialize)]
struct RawSimilarSongs2 {
    #[serde(default)]
    song: Option<Vec<RawChild>>,
}

#[derive(Debug, Deserialize)]
struct SongResponse {
    #[serde(default)]
    song: Option<RawChild>,
}

#[derive(Debug, Deserialize)]
struct RawGenre {
    #[serde(default)]
    value: String,
    #[serde(rename = "songCount", default)]
    song_count: Option<i64>,
    #[serde(rename = "albumCount", default)]
    album_count: Option<i64>,
}

#[derive(Debug, Deserialize)]
struct RawGenres {
    #[serde(default)]
    genre: Vec<RawGenre>,
}

#[derive(Debug, Deserialize)]
struct GenresResponse {
    #[serde(default)]
    genres: Option<RawGenres>,
}

#[derive(Debug, Deserialize)]
struct ScanStatusResponse {
    #[serde(rename = "scanStatus", default)]
    scan_status: Option<ScanStatus>,
}

// ── Compte de service ───────────────────────────────────────────────────────

/// Charge le compte de service stocké et/ou l'initialise depuis les variables
/// d'environnement. Le mot de passe en clair n'est jamais conservé.
pub async fn init_service_account(state: &AppState) -> anyhow::Result<()> {
    let Some(base_url) = state.config.navidrome_url.clone() else {
        return Ok(());
    };
    let key = decode_key(&state.config.secret_key).map_err(anyhow::Error::msg)?;
    let client_name = state.config.navidrome_client_name.clone();

    if let Some(password) = state.config.navidrome_service_password.clone() {
        let username = state.config.navidrome_service_username.clone();
        let salt = generate_salt();
        let token = subsonic_token(&password, &salt);
        let credentials = NavidromeCredentials {
            base_url: base_url.clone(),
            username: username.clone(),
            token: token.clone(),
            salt: salt.clone(),
            client_name: client_name.clone(),
        };
        let client = SubsonicClient::new(state.http.clone(), credentials.clone());
        match client.ping().await {
            Ok(()) => {
                let encrypted = encrypt_secret(&key, &token).map_err(anyhow::Error::msg)?;
                sqlx::query(
                    "INSERT INTO service_accounts (id, username, token_enc, salt, updated_at) \
                     VALUES ('navidrome', ?, ?, ?, ?) \
                     ON CONFLICT(id) DO UPDATE SET \
                       username = excluded.username, \
                       token_enc = excluded.token_enc, \
                       salt = excluded.salt, \
                       updated_at = excluded.updated_at",
                )
                .bind(&username)
                .bind(encrypted)
                .bind(&salt)
                .bind(now_unix())
                .execute(&state.db)
                .await?;
                *state.navidrome.write().await = Some(credentials);
                tracing::info!("compte de service Navidrome vérifié et enregistré");
                return Ok(());
            }
            Err(error) => {
                tracing::warn!(
                    %error,
                    "ping Navidrome impossible — tentative avec le compte de service déjà enregistré"
                );
            }
        }
    }

    let row = sqlx::query(
        "SELECT username, token_enc, salt FROM service_accounts WHERE id = 'navidrome'",
    )
    .fetch_optional(&state.db)
    .await?;

    if let Some(row) = row {
        let username: String = row.get("username");
        let token_enc: Vec<u8> = row.get("token_enc");
        let salt: String = row.get("salt");
        match decrypt_secret(&key, &token_enc) {
            Ok(token) => {
                *state.navidrome.write().await = Some(NavidromeCredentials {
                    base_url,
                    username,
                    token,
                    salt,
                    client_name,
                });
                tracing::info!("compte de service Navidrome chargé depuis la base");
            }
            Err(error) => {
                tracing::error!(%error, "impossible de déchiffrer le jeton du compte de service Navidrome");
            }
        }
    }

    Ok(())
}

/// Helper utilisé par les tests d'intégration pour injecter le compte courant.
pub async fn set_service_account_for_tests(state: &AppState, credentials: NavidromeCredentials) {
    *state.navidrome.write().await = Some(credentials);
}
