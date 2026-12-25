use std::{net::SocketAddr, path::PathBuf};

use thiserror::Error;

#[derive(Debug, Error)]
pub enum ConfigError {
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
    pub secret_key: Option<String>,
    pub allowed_origins: Vec<String>,
    pub web_dist_dir: Option<PathBuf>,
    pub navidrome_url: Option<String>,
    pub lidarr_url: Option<String>,
}

impl Config {
    pub fn from_env() -> Result<Self, ConfigError> {
        let env = string_env("APP_ENV").unwrap_or_else(|| "development".to_string());
        let bind = parse_env::<SocketAddr>("APP_BIND", "127.0.0.1:8080")?;
        let base_url =
            string_env("APP_BASE_URL").unwrap_or_else(|| "http://localhost:8080".to_string());
        let database_url =
            string_env("APP_DATABASE_URL").unwrap_or_else(|| "sqlite://data/7mi.db".to_string());

        let secret_key = string_env("APP_SECRET_KEY").filter(|value| !value.trim().is_empty());

        let allowed_origins = string_env("APP_ALLOWED_ORIGINS")
            .map(|raw| {
                raw.split(',')
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(ToOwned::to_owned)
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
        let navidrome_url = string_env("NAVIDROME_URL").filter(|value| !value.trim().is_empty());
        let lidarr_url = string_env("LIDARR_URL").filter(|value| !value.trim().is_empty());

        Ok(Self {
            env,
            bind,
            base_url,
            database_url,
            secret_key,
            allowed_origins,
            web_dist_dir,
            navidrome_url,
            lidarr_url,
        })
    }

    pub fn is_production(&self) -> bool {
        self.env.eq_ignore_ascii_case("production")
    }
}

fn string_env(name: &'static str) -> Option<String> {
    std::env::var(name)
        .ok()
        .filter(|value| !value.trim().is_empty())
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
