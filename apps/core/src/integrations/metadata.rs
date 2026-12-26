use std::{
    collections::HashSet,
    path::PathBuf,
    sync::{Arc, Mutex},
};

use serde::{Deserialize, Serialize, de::DeserializeOwned};

use crate::{
    crypto::{now_unix, sha256_hex},
    integrations::{
        lidarr::{LidarrClient, lidarr_client},
        musicbrainz::{
            MbAlbum, MbReleaseGroup, MusicBrainzClient, MusicBrainzError, musicbrainz_client,
            rank_albums,
        },
    },
    state::AppState,
};

/// Durée de fraîcheur des recherches d'albums.
const SEARCH_FRESH_SECS: i64 = 15 * 60;
/// Les sorties d'artistes changent rarement : cache plus long, rafraîchi en arrière-plan.
const ARTIST_FRESH_SECS: i64 = 6 * 3600;
/// Métadonnées d'un album par MBID : quasi immuables.
const ALBUM_FRESH_SECS: i64 = 30 * 24 * 3600;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CachedSearch {
    fetched_at: i64,
    albums: Vec<MbAlbum>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CachedArtistReleases {
    fetched_at: i64,
    release_groups: Vec<MbReleaseGroup>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CachedAlbum {
    fetched_at: i64,
    album: MbAlbum,
}

/// Clés de rafraîchissement déjà en cours (évite d'empiler les tâches de fond).
#[derive(Clone, Default)]
pub struct Refreshing(Arc<Mutex<HashSet<String>>>);

impl Refreshing {
    fn start(&self, key: &str) -> bool {
        self.0
            .lock()
            .map(|mut keys| keys.insert(key.to_string()))
            .unwrap_or(false)
    }

    fn finish(&self, key: &str) {
        if let Ok(mut keys) = self.0.lock() {
            keys.remove(key);
        }
    }
}

enum RefreshJob {
    Search(Vec<String>),
    Artist(String),
    Album(String),
}

/// Métadonnées musicales : Lidarr d'abord quand il est configuré, MusicBrainz en repli,
/// avec un cache disque qui sert immédiatement les entrées expirées et les rafraîchit
/// en arrière-plan.
#[derive(Clone)]
pub struct MetadataClient {
    lidarr: Option<LidarrClient>,
    musicbrainz: MusicBrainzClient,
    cache_dir: PathBuf,
    refreshing: Refreshing,
}

fn is_fresh(fetched_at: i64, ttl_secs: i64) -> bool {
    fetched_at + ttl_secs > now_unix()
}

fn valid_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

impl MetadataClient {
    pub async fn search_albums(&self, words: &[String]) -> Result<Vec<MbAlbum>, MusicBrainzError> {
        if words.is_empty() {
            return Ok(Vec::new());
        }
        let key = sha256_hex(&words.join(" ").to_lowercase());
        let file = format!("search-{}.json", &key[..32]);
        match self.read_cache::<CachedSearch>(&file) {
            Some(cached) if is_fresh(cached.fetched_at, SEARCH_FRESH_SECS) => {
                self.musicbrainz
                    .remember_albums(cached.albums.iter().cloned());
                return Ok(cached.albums);
            }
            Some(stale) => {
                self.musicbrainz
                    .remember_albums(stale.albums.iter().cloned());
                self.spawn_refresh(&file, RefreshJob::Search(words.to_vec()));
                return Ok(stale.albums);
            }
            None => {}
        }
        self.fetch_search(words, &file).await
    }

    async fn fetch_search(
        &self,
        words: &[String],
        file: &str,
    ) -> Result<Vec<MbAlbum>, MusicBrainzError> {
        let albums = if let Some(lidarr) = &self.lidarr {
            let term = words.join(" ");
            match lidarr.search_albums(&term).await {
                Ok(found) if !found.is_empty() => {
                    let mut found = found;
                    rank_albums(&mut found, words);
                    found
                }
                Ok(_) => {
                    tracing::debug!(%term, "aucun résultat Lidarr, repli sur MusicBrainz");
                    self.musicbrainz.search_release_groups(words).await?
                }
                Err(error) => {
                    tracing::warn!(%error, "recherche Lidarr en échec, repli sur MusicBrainz");
                    self.musicbrainz.search_release_groups(words).await?
                }
            }
        } else {
            self.musicbrainz.search_release_groups(words).await?
        };
        self.musicbrainz.remember_albums(albums.iter().cloned());
        self.write_cache(
            file,
            &CachedSearch {
                fetched_at: now_unix(),
                albums: albums.clone(),
            },
        );
        Ok(albums)
    }

    pub async fn artist_release_groups(
        &self,
        mbid: &str,
        refresh: bool,
    ) -> Result<Vec<MbReleaseGroup>, MusicBrainzError> {
        let mbid = mbid.trim();
        if !valid_id(mbid) {
            return Err(MusicBrainzError::Decode("invalid MBID".to_string()));
        }
        let file = format!("artist-{mbid}.json");
        let cached = self.read_cache::<CachedArtistReleases>(&file);
        if refresh {
            return match self.musicbrainz.artist_release_groups(mbid).await {
                Ok(groups) => {
                    self.store_artist(&file, &groups);
                    Ok(groups)
                }
                Err(error) => match cached {
                    Some(stale) => {
                        tracing::warn!(
                            %error,
                            mbid,
                            "rafraîchissement MusicBrainz en échec, cache conservé"
                        );
                        Ok(stale.release_groups)
                    }
                    None => Err(error),
                },
            };
        }
        match cached {
            Some(cached) if is_fresh(cached.fetched_at, ARTIST_FRESH_SECS) => {
                Ok(cached.release_groups)
            }
            Some(stale) => {
                self.spawn_refresh(&file, RefreshJob::Artist(mbid.to_string()));
                Ok(stale.release_groups)
            }
            None => {
                let groups = self.musicbrainz.artist_release_groups(mbid).await?;
                self.store_artist(&file, &groups);
                Ok(groups)
            }
        }
    }

    async fn fetch_artist_releases(
        &self,
        mbid: &str,
        file: &str,
    ) -> Result<Vec<MbReleaseGroup>, MusicBrainzError> {
        let groups = self.musicbrainz.artist_release_groups(mbid).await?;
        self.store_artist(file, &groups);
        Ok(groups)
    }

    fn store_artist(&self, file: &str, groups: &[MbReleaseGroup]) {
        self.write_cache(
            file,
            &CachedArtistReleases {
                fetched_at: now_unix(),
                release_groups: groups.to_vec(),
            },
        );
    }

    pub async fn release_group(&self, mbid: &str) -> Result<Option<MbAlbum>, MusicBrainzError> {
        let mbid = mbid.trim();
        if let Some(album) = self.musicbrainz.known_album(mbid) {
            return Ok(Some(album));
        }
        if !valid_id(mbid) {
            return Ok(None);
        }
        let file = format!("release-group-{mbid}.json");
        match self.read_cache::<CachedAlbum>(&file) {
            Some(cached) if is_fresh(cached.fetched_at, ALBUM_FRESH_SECS) => {
                self.musicbrainz.remember_albums([cached.album.clone()]);
                Ok(Some(cached.album))
            }
            Some(stale) => {
                self.musicbrainz.remember_albums([stale.album.clone()]);
                self.spawn_refresh(&file, RefreshJob::Album(mbid.to_string()));
                Ok(Some(stale.album))
            }
            None => self.fetch_album(mbid, &file).await,
        }
    }

    async fn fetch_album(
        &self,
        mbid: &str,
        file: &str,
    ) -> Result<Option<MbAlbum>, MusicBrainzError> {
        if let Some(lidarr) = &self.lidarr {
            match lidarr.lookup_album_info(mbid).await {
                Ok(Some(album)) => {
                    self.store_album(file, &album);
                    return Ok(Some(album));
                }
                Ok(None) => {
                    tracing::debug!(%mbid, "album inconnu de Lidarr, repli sur MusicBrainz");
                }
                Err(error) => {
                    tracing::warn!(%error, "lookup Lidarr en échec, repli sur MusicBrainz");
                }
            }
        }
        let album = self.musicbrainz.release_group(mbid).await?;
        if let Some(album) = &album {
            self.store_album(file, album);
        }
        Ok(album)
    }

    fn store_album(&self, file: &str, album: &MbAlbum) {
        self.musicbrainz.remember_albums([album.clone()]);
        self.write_cache(
            file,
            &CachedAlbum {
                fetched_at: now_unix(),
                album: album.clone(),
            },
        );
    }

    pub async fn lookup_artist_mbid(
        &self,
        artist_name: &str,
    ) -> Result<Option<String>, MusicBrainzError> {
        let name = artist_name.trim();
        if name.is_empty() {
            return Ok(None);
        }
        if let Some(lidarr) = &self.lidarr {
            match lidarr.lookup_artist_mbid(name).await {
                Ok(Some(mbid)) => return Ok(Some(mbid)),
                Ok(None) => {
                    tracing::debug!(%name, "artiste inconnu de Lidarr, repli sur MusicBrainz");
                }
                Err(error) => {
                    tracing::warn!(%error, "recherche artiste Lidarr en échec, repli sur MusicBrainz");
                }
            }
        }
        self.musicbrainz.lookup_artist_mbid(name).await
    }

    fn spawn_refresh(&self, file: &str, job: RefreshJob) {
        if !self.refreshing.start(file) {
            return;
        }
        let client = self.clone();
        let key = file.to_string();
        tokio::spawn(async move {
            let result = match &job {
                RefreshJob::Search(words) => client.fetch_search(words, &key).await.map(|_| ()),
                RefreshJob::Artist(mbid) => {
                    client.fetch_artist_releases(mbid, &key).await.map(|_| ())
                }
                RefreshJob::Album(mbid) => client.fetch_album(mbid, &key).await.map(|_| ()),
            };
            if let Err(error) = result {
                tracing::warn!(
                    %error,
                    key = %key,
                    "rafraîchissement du cache métadonnées en échec"
                );
            }
            client.refreshing.finish(&key);
        });
    }

    fn cache_path(&self, file: &str) -> PathBuf {
        self.cache_dir.join("metadata").join(file)
    }

    fn read_cache<T: DeserializeOwned>(&self, file: &str) -> Option<T> {
        let raw = std::fs::read_to_string(self.cache_path(file)).ok()?;
        serde_json::from_str(&raw).ok()
    }

    fn write_cache<T: Serialize>(&self, file: &str, value: &T) {
        let path = self.cache_path(file);
        if let Some(parent) = path.parent()
            && let Err(error) = std::fs::create_dir_all(parent)
        {
            tracing::warn!(%error, "création dossier cache métadonnées impossible");
            return;
        }
        match serde_json::to_vec(value) {
            Ok(serialized) => {
                if let Err(error) = std::fs::write(&path, serialized) {
                    tracing::warn!(%error, "écriture cache métadonnées impossible");
                }
            }
            Err(error) => tracing::warn!(%error, "sérialisation cache métadonnées impossible"),
        }
    }
}

/// Client métadonnées : Lidarr si configuré, sinon MusicBrainz, avec cache disque partagé.
pub fn metadata_client(state: &AppState) -> MetadataClient {
    MetadataClient {
        lidarr: lidarr_client(state),
        musicbrainz: musicbrainz_client(state),
        cache_dir: state.config.cache_dir.clone(),
        refreshing: state.metadata_refreshing.clone(),
    }
}
