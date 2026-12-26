use axum::{
    extract::{FromRequestParts, Query},
    http::{HeaderMap, HeaderValue, header, request::Parts},
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::{
    config::Config,
    crypto::{
        decode_key, decrypt_secret, encrypt_secret, generate_session_token, hash_token, now_unix,
    },
    error::ApiError,
    state::AppState,
};

pub const SESSION_COOKIE: &str = "sid";

#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
pub struct User {
    pub id: String,
    pub username: String,
    pub display_name: Option<String>,
    #[serde(skip_serializing)]
    pub password_hash: String,
    pub role: String,
    pub is_active: bool,
    pub must_change_password: bool,
    pub request_quota: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
    pub last_login_at: Option<i64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AuthMethod {
    Cookie,
    Bearer,
    /// Ticket média (lecture audio et pochettes uniquement).
    Ticket,
}

#[derive(Debug, Clone)]
pub struct CurrentUser {
    pub user: User,
    pub session_hash: String,
    pub auth_method: AuthMethod,
}

/// Extrait l'utilisateur authentifié depuis `Authorization: Bearer` ou le cookie `sid`.
impl FromRequestParts<AppState> for CurrentUser {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let (token, auth_method) = extract_session_token(&parts.headers)
            .ok_or_else(|| ApiError::unauthorized("Authentication required"))?;
        Self::from_session(state, hash_token(&token), auth_method).await
    }
}

impl CurrentUser {
    async fn from_session(
        state: &AppState,
        token_hash: String,
        auth_method: AuthMethod,
    ) -> Result<Self, ApiError> {
        let now = now_unix();

        let session: Option<(String, i64)> = sqlx::query_as(
            "SELECT user_id, last_seen_at FROM sessions WHERE token_hash = ? AND expires_at > ?",
        )
        .bind(&token_hash)
        .bind(now)
        .fetch_optional(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("lecture session", error))?;

        let Some((user_id, last_seen_at)) = session else {
            return Err(ApiError::unauthorized("Invalid or expired session"));
        };

        let user: Option<User> =
            sqlx::query_as("SELECT * FROM users WHERE id = ? AND is_active = 1")
                .bind(&user_id)
                .fetch_optional(&state.db)
                .await
                .map_err(|error| ApiError::internal_from("lecture utilisateur", error))?;

        let Some(user) = user else {
            // Compte désactivé ou supprimé : la session ne doit plus être acceptée.
            let _ = sqlx::query("DELETE FROM sessions WHERE token_hash = ?")
                .bind(&token_hash)
                .execute(&state.db)
                .await;
            return Err(ApiError::unauthorized("Invalid or expired session"));
        };

        // Mise à jour throttlée de last_seen_at (au plus une fois par minute).
        if now - last_seen_at >= 60 {
            let _ = sqlx::query("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?")
                .bind(now)
                .bind(&token_hash)
                .execute(&state.db)
                .await;
        }

        Ok(Self {
            user,
            session_hash: token_hash,
            auth_method,
        })
    }
}

/// Durée d'un ticket média : une longue file d'attente doit pouvoir se lire en entier.
const MEDIA_TICKET_TTL_SECS: i64 = 24 * 60 * 60;

/// Crée un ticket pour les lecteurs natifs, qui ne savent pas envoyer d'en-tête
/// `Authorization`. Il est chiffré, lié à la session (révoquée avec elle) et ne donne accès
/// qu'aux routes qui extraient `MediaUser`.
pub fn create_media_ticket(
    state: &AppState,
    current: &CurrentUser,
) -> Result<(String, i64), ApiError> {
    let expires_at = now_unix() + MEDIA_TICKET_TTL_SECS;
    let key = decode_key(&state.config.secret_key)
        .map_err(|error| ApiError::internal_from("lecture APP_SECRET_KEY", error))?;
    let blob = encrypt_secret(
        &key,
        &format!("media:{expires_at}:{}", current.session_hash),
    )
    .map_err(|error| ApiError::internal_from("création ticket média", error))?;
    Ok((URL_SAFE_NO_PAD.encode(blob), expires_at))
}

fn read_media_ticket(state: &AppState, ticket: &str) -> Option<String> {
    let blob = URL_SAFE_NO_PAD.decode(ticket).ok()?;
    let key = decode_key(&state.config.secret_key).ok()?;
    let plain = decrypt_secret(&key, &blob).ok()?;
    let (expires_at, session_hash) = plain.strip_prefix("media:")?.split_once(':')?;
    (expires_at.parse::<i64>().ok()? > now_unix()).then(|| session_hash.to_string())
}

/// Utilisateur d'une route média : session habituelle, ou `?ticket=`.
#[derive(Debug, Clone)]
pub struct MediaUser(pub CurrentUser);

#[derive(Deserialize)]
struct TicketQuery {
    ticket: Option<String>,
}

impl FromRequestParts<AppState> for MediaUser {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let ticket = Query::<TicketQuery>::try_from_uri(&parts.uri)
            .ok()
            .and_then(|query| query.0.ticket);
        let Some(ticket) = ticket else {
            return CurrentUser::from_request_parts(parts, state)
                .await
                .map(Self);
        };
        let session_hash = read_media_ticket(state, &ticket)
            .ok_or_else(|| ApiError::unauthorized("Invalid or expired ticket"))?;
        CurrentUser::from_session(state, session_hash, AuthMethod::Ticket)
            .await
            .map(Self)
    }
}

/// Extrait réservé aux administrateurs (`role == "admin"`).
#[derive(Debug, Clone)]
pub struct AdminUser(pub CurrentUser);

impl FromRequestParts<AppState> for AdminUser {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let current = CurrentUser::from_request_parts(parts, state).await?;
        if current.user.role != "admin" {
            return Err(ApiError::forbidden("Administrator access required"));
        }
        Ok(Self(current))
    }
}

pub fn extract_session_token(headers: &HeaderMap) -> Option<(String, AuthMethod)> {
    if let Some(value) = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        && let Some(token) = value.trim().strip_prefix("Bearer ")
    {
        let token = token.trim();
        if !token.is_empty() {
            return Some((token.to_string(), AuthMethod::Bearer));
        }
    }

    cookie_value(headers, SESSION_COOKIE).map(|token| (token, AuthMethod::Cookie))
}

pub fn cookie_value(headers: &HeaderMap, name: &str) -> Option<String> {
    for value in headers.get_all(header::COOKIE) {
        let Ok(raw) = value.to_str() else {
            continue;
        };
        for part in raw.split(';') {
            let Some((key, val)) = part.trim().split_once('=') else {
                continue;
            };
            if key.trim() == name {
                let val = val.trim();
                if !val.is_empty() {
                    return Some(val.to_string());
                }
            }
        }
    }
    None
}

fn cookie_attributes(config: &Config) -> String {
    let mut attributes = String::from("Path=/; HttpOnly; SameSite=Lax");
    if config.secure_cookies {
        attributes.push_str("; Secure");
    }
    attributes
}

pub fn session_cookie_header(config: &Config, token: &str, max_age_seconds: i64) -> String {
    format!(
        "{SESSION_COOKIE}={token}; Max-Age={max_age_seconds}; {}",
        cookie_attributes(config)
    )
}

pub fn clear_session_cookie_header(config: &Config) -> String {
    format!(
        "{SESSION_COOKIE}=; Max-Age=0; {}",
        cookie_attributes(config)
    )
}

/// Supprime les sessions expirées puis crée une nouvelle session (rotation de l'ancienne).
pub async fn create_session(
    state: &AppState,
    user_id: &str,
    headers: &HeaderMap,
) -> Result<(String, i64), ApiError> {
    let now = now_unix();
    let expires_at = now + state.config.session_ttl_days * 86_400;

    let _ = sqlx::query("DELETE FROM sessions WHERE expires_at <= ?")
        .bind(now)
        .execute(&state.db)
        .await;

    if let Some((previous_token, _)) = extract_session_token(headers) {
        let _ = sqlx::query("DELETE FROM sessions WHERE token_hash = ?")
            .bind(hash_token(&previous_token))
            .execute(&state.db)
            .await;
    }

    let token = generate_session_token();
    let token_hash = hash_token(&token);
    let ip = crate::audit::client_ip(headers);
    let user_agent = crate::audit::user_agent(headers);

    sqlx::query(
        "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, user_agent, ip) \
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&token_hash)
    .bind(user_id)
    .bind(now)
    .bind(expires_at)
    .bind(now)
    .bind(user_agent)
    .bind(ip)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("création session", error))?;

    Ok((token, expires_at))
}

pub async fn revoke_user_sessions(
    db: &SqlitePool,
    user_id: &str,
    keep_hash: Option<&str>,
) -> Result<u64, ApiError> {
    let result = if let Some(keep_hash) = keep_hash {
        sqlx::query("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?")
            .bind(user_id)
            .bind(keep_hash)
            .execute(db)
            .await
    } else {
        sqlx::query("DELETE FROM sessions WHERE user_id = ?")
            .bind(user_id)
            .execute(db)
            .await
    }
    .map_err(|error| ApiError::internal_from("révocation sessions", error))?;

    Ok(result.rows_affected())
}

pub async fn find_user_by_id(db: &SqlitePool, id: &str) -> Result<Option<User>, ApiError> {
    sqlx::query_as("SELECT * FROM users WHERE id = ?")
        .bind(id)
        .fetch_optional(db)
        .await
        .map_err(|error| ApiError::internal_from("lecture utilisateur", error))
}

pub async fn user_count(db: &SqlitePool) -> Result<i64, ApiError> {
    sqlx::query_scalar("SELECT COUNT(*) FROM users")
        .fetch_one(db)
        .await
        .map_err(|error| ApiError::internal_from("comptage utilisateurs", error))
}

pub fn normalize_username(raw: &str) -> Result<String, ApiError> {
    let username = raw.trim();
    if !(3..=32).contains(&username.len()) {
        return Err(ApiError::bad_request(
            "invalid_username",
            "Username must be 3 to 32 characters long",
        ));
    }
    if !username
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
    {
        return Err(ApiError::bad_request(
            "invalid_username",
            "Username may only contain letters, digits, dot, underscore or dash",
        ));
    }
    Ok(username.to_string())
}

pub fn normalize_display_name(raw: Option<String>) -> Option<String> {
    raw.map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .map(|value| value.chars().take(64).collect())
}

pub fn valid_role(role: &str) -> bool {
    matches!(role, "admin" | "member")
}

pub fn header_value(value: &str) -> HeaderValue {
    HeaderValue::from_str(value).unwrap_or_else(|_| HeaderValue::from_static(""))
}
