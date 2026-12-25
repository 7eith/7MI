use std::{
    sync::Arc,
    time::{Duration, Instant},
};

use sqlx::SqlitePool;
use tokio::sync::{Mutex, RwLock};

use crate::{
    config::Config, integrations::navidrome::NavidromeCredentials, rate_limit::RateLimiter,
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
            musicbrainz_gate: Arc::new(Mutex::new(Instant::now() - Duration::from_secs(2))),
        }
    }
}
