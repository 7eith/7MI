use std::{net::SocketAddr, path::PathBuf};

use thiserror::Error;

use crate::crypto::decode_key;

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("variable d'environnement manquante : {name}")]
    Missing { name: &'static str },
    #[error("variable d'environnement invalide {name}={value:?}: {reason}")]
    Invalid {
        name: &'static str,
        value: String,
        reason: String,
    },
}

#[derive(Clone, Debug)]
pub struct Config {
    /// development | production
    pub env: String,
    pub bind: SocketAddr,
    pub base_url: String,
    pub database_url: String,
    /// Clé AES-256 encodée en base64 (32 octets), obligatoire en Phase 1.
    pub secret_key: String,
    pub secure_cookies: bool,
    pub allowed_origins: Vec<String>,
    pub web_dist_dir: Option<PathBuf>,
    pub cache_dir: PathBuf,
    pub setup_token: Option<String>,
    pub registration_enabled: bool,
    pub requests_admin_only: bool,
    pub session_ttl_days: i64,
    pub navidrome_url: Option<String>,
    pub navidrome_service_username: String,
    pub navidrome_service_password: Option<String>,
    pub navidrome_client_name: String,
    pub lidarr_url: Option<String>,
    pub lidarr_api_key: Option<String>,
    pub musicbrainz_url: String,
    pub musicbrainz_user_agent: String,
    pub coverart_url: String,
    pub itunes_url: String,
    pub deezer_url: String,
    pub lrclib_url: String,
    /// Dossier de dépôt (uploads + boîte surveillée) pour l'import vers la bibliothèque.
    pub staging_dir: PathBuf,
    /// Dossier musique partagé avec Navidrome (destination finale sans beets).
    pub music_dir: Option<PathBuf>,
    /// Exécutable beets optionnel pour taguer/ranger les fichiers importés.
    pub beets_binary: Option<String>,
    /// Configuration beets passée via `-c` quand elle est renseignée.
    pub beets_config: Option<PathBuf>,
    /// Taille maximale d'un fichier importé (Mo).
    pub import_max_file_mb: u64,
}

impl Config {
    pub fn from_env() -> Result<Self, ConfigError> {
        let env = string_env("APP_ENV").unwrap_or_else(|| "development".to_string());
        let is_production = env.eq_ignore_ascii_case("production");
        let bind = parse_env::<SocketAddr>("APP_BIND", "127.0.0.1:8080")?;
        let base_url = string_env("APP_BASE_URL")
            .unwrap_or_else(|| "http://localhost:8080".to_string())
            .trim_end_matches('/')
            .to_string();
        let database_url =
            string_env("APP_DATABASE_URL").unwrap_or_else(|| "sqlite://data/7mi.db".to_string());

        let secret_key = string_env("APP_SECRET_KEY").ok_or(ConfigError::Missing {
            name: "APP_SECRET_KEY",
        })?;
        decode_key(&secret_key).map_err(|reason| ConfigError::Invalid {
            name: "APP_SECRET_KEY",
            value: "<masked>".to_string(),
            reason,
        })?;

        let secure_cookies = parse_bool_env("APP_SECURE_COOKIES", is_production)?;
        let registration_enabled = parse_bool_env("APP_REGISTRATION_ENABLED", false)?;
        let requests_admin_only = parse_bool_env("APP_REQUESTS_ADMIN_ONLY", false)?;

        let allowed_origins = string_env("APP_ALLOWED_ORIGINS")
            .map(|raw| {
                raw.split(',')
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(|value| value.trim_end_matches('/').to_string())
                    .collect::<Vec<_>>()
            })
            .unwrap_or_else(|| {
                vec![
                    "http://localhost:5173".to_string(),
                    "tauri://localhost".to_string(),
                    "http://tauri.localhost".to_string(),
                ]
            });

        let web_dist_dir = string_env("WEB_DIST_DIR")
            .filter(|value| !value.trim().is_empty())
            .map(PathBuf::from);
        let cache_dir = string_env("APP_CACHE_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("cache"));
        let setup_token = string_env("APP_SETUP_TOKEN");
        let session_ttl_days = parse_env::<i64>("APP_SESSION_TTL_DAYS", "30")?;
        if session_ttl_days <= 0 {
            return Err(ConfigError::Invalid {
                name: "APP_SESSION_TTL_DAYS",
                value: session_ttl_days.to_string(),
                reason: "must be greater than 0".to_string(),
            });
        }

        let navidrome_url =
            string_env("NAVIDROME_URL").map(|value| value.trim_end_matches('/').to_string());
        let navidrome_service_username =
            string_env("NAVIDROME_SERVICE_USERNAME").unwrap_or_else(|| "7mi-service".to_string());
        let navidrome_service_password = string_env("NAVIDROME_SERVICE_PASSWORD");
        let navidrome_client_name =
            string_env("NAVIDROME_CLIENT_NAME").unwrap_or_else(|| "7mi".to_string());
        let lidarr_url =
            string_env("LIDARR_URL").map(|value| value.trim_end_matches('/').to_string());
        let lidarr_api_key = string_env("LIDARR_API_KEY");
        let musicbrainz_url = string_env("MUSICBRAINZ_URL")
            .unwrap_or_else(|| "https://musicbrainz.org".to_string())
            .trim_end_matches('/')
            .to_string();
        let musicbrainz_user_agent = string_env("MUSICBRAINZ_USER_AGENT")
            .unwrap_or_else(|| "7MI/0.1 (contact@example.com)".to_string());
        let coverart_url = string_env("COVERART_URL")
            .unwrap_or_else(|| "https://coverartarchive.org".to_string())
            .trim_end_matches('/')
            .to_string();
        let itunes_url = string_env("ITUNES_URL")
            .unwrap_or_else(|| "https://itunes.apple.com".to_string())
            .trim_end_matches('/')
            .to_string();
        let deezer_url = string_env("DEEZER_URL")
            .unwrap_or_else(|| "https://api.deezer.com".to_string())
            .trim_end_matches('/')
            .to_string();
        let lrclib_url =
            string_env("LRCLIB_URL").unwrap_or_else(|| "https://lrclib.net".to_string());
        let staging_dir = string_env("STAGING_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("data/staging"));
        let music_dir = string_env("MUSIC_DIR")
            .filter(|value| !value.trim().is_empty())
            .map(PathBuf::from);
        let beets_binary = string_env("BEETS_BINARY");
        let beets_config = string_env("BEETS_CONFIG")
            .filter(|value| !value.trim().is_empty())
            .map(PathBuf::from);
        let import_max_file_mb = parse_env::<u64>("IMPORT_MAX_FILE_MB", "500")?;
        if import_max_file_mb == 0 || import_max_file_mb > 10_000 {
            return Err(ConfigError::Invalid {
                name: "IMPORT_MAX_FILE_MB",
                value: import_max_file_mb.to_string(),
                reason: "must be between 1 and 10000".to_string(),
            });
        }

        Ok(Self {
            env,
            bind,
            base_url,
            database_url,
            secret_key,
            secure_cookies,
            allowed_origins,
            web_dist_dir,
            cache_dir,
            setup_token,
            registration_enabled,
            requests_admin_only,
            session_ttl_days,
            navidrome_url,
            navidrome_service_username,
            navidrome_service_password,
            navidrome_client_name,
            lidarr_url,
            lidarr_api_key,
            musicbrainz_url,
            musicbrainz_user_agent,
            coverart_url,
            itunes_url,
            deezer_url,
            lrclib_url,
            staging_dir,
            music_dir,
            beets_binary,
            beets_config,
            import_max_file_mb,
        })
    }

    pub fn is_production(&self) -> bool {
        self.env.eq_ignore_ascii_case("production")
    }

    pub fn base_origin(&self) -> String {
        origin_of(&self.base_url).unwrap_or_else(|| self.base_url.clone())
    }

    /// Origines autorisées pour le CORS et la vérification CSRF.
    pub fn is_allowed_origin(&self, origin: &str) -> bool {
        let origin = origin.trim_end_matches('/');
        origin == self.base_origin() || self.allowed_origins.iter().any(|item| item == origin)
    }
}

fn origin_of(url: &str) -> Option<String> {
    let parsed = reqwest::Url::parse(url).ok()?;
    let host = parsed.host_str()?;
    let port = parsed
        .port()
        .map(|port| format!(":{port}"))
        .unwrap_or_default();
    Some(format!("{}://{}{}", parsed.scheme(), host, port))
}

fn string_env(name: &'static str) -> Option<String> {
    std::env::var(name)
        .ok()
        .filter(|value| !value.trim().is_empty())
}

fn parse_bool_env(name: &'static str, default: bool) -> Result<bool, ConfigError> {
    let Some(raw) = string_env(name) else {
        return Ok(default);
    };
    match raw.trim().to_ascii_lowercase().as_str() {
        "1" | "true" | "yes" | "on" => Ok(true),
        "0" | "false" | "no" | "off" => Ok(false),
        _ => Err(ConfigError::Invalid {
            name,
            value: raw,
            reason: "expected boolean (true/false)".to_string(),
        }),
    }
}

fn parse_env<T>(name: &'static str, default: &str) -> Result<T, ConfigError>
where
    T: std::str::FromStr,
    T::Err: std::fmt::Display,
{
    let raw = string_env(name).unwrap_or_else(|| default.to_string());
    raw.parse::<T>().map_err(|error| ConfigError::Invalid {
        name,
        value: raw,
        reason: error.to_string(),
    })
}
