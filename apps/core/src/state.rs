use std::{
    sync::Arc,
    time::{Duration, Instant},
};

use sqlx::SqlitePool;
use tokio::sync::{Mutex, Notify, RwLock};

use crate::{
    config::Config,
    integrations::{
        metadata::Refreshing, musicbrainz::KnownAlbums, navidrome::NavidromeCredentials,
    },
    rate_limit::RateLimiter,
};

#[derive(Clone)]
pub struct AppState {
    pub db: SqlitePool,
    pub config: Arc<Config>,
    pub http: reqwest::Client,
    pub started_at: Instant,
    /// Identifiants du compte de service Navidrome (jeton chiffré en base, déchiffré en mémoire).
    pub navidrome: Arc<RwLock<Option<NavidromeCredentials>>>,
    pub login_limiter: Arc<Mutex<RateLimiter>>,
    /// Limiteur global des appels LRCLIB (paroles).
    pub lrclib_limiter: Arc<Mutex<RateLimiter>>,
    /// Dernier appel MusicBrainz (respecte la limite 1 requête/seconde).
    pub musicbrainz_gate: Arc<Mutex<Instant>>,
    /// Albums déjà vus dans une recherche ou une liste de sorties, par MBID.
    pub musicbrainz_albums: KnownAlbums,
    /// Rafraîchissements de cache métadonnées en cours (clés de fichiers).
    pub metadata_refreshing: Refreshing,
    /// Recherches distantes par utilisateur.
    pub remote_search_limiter: Arc<Mutex<RateLimiter>>,
    /// Sérialise les changements d'état des demandes (quota, doublons, suivi).
    pub requests_lock: Arc<Mutex<()>>,
    /// Réveille le suivi des demandes sans attendre le prochain passage.
    pub requests_wake: Arc<Notify>,
    /// Réveille la file d'import (upload ou dossier surveillé).
    pub imports_wake: Arc<Notify>,
}

impl AppState {
    pub fn new(db: SqlitePool, config: Config) -> Self {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .user_agent(format!("7MI/{}", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("client HTTP reqwest valide");

        Self {
            db,
            config: Arc::new(config),
            http,
            started_at: Instant::now(),
            navidrome: Arc::new(RwLock::new(None)),
            login_limiter: Arc::new(Mutex::new(RateLimiter::new(Duration::from_secs(300), 10))),
            lrclib_limiter: Arc::new(Mutex::new(RateLimiter::new(Duration::from_secs(60), 30))),
            musicbrainz_albums: KnownAlbums::default(),
            metadata_refreshing: Refreshing::default(),
            musicbrainz_gate: Arc::new(Mutex::new(Instant::now() - Duration::from_secs(2))),
            remote_search_limiter: Arc::new(Mutex::new(RateLimiter::new(
                Duration::from_secs(60),
                20,
            ))),
            requests_lock: Arc::new(Mutex::new(())),
            requests_wake: Arc::new(Notify::new()),
            imports_wake: Arc::new(Notify::new()),
        }
    }
}
