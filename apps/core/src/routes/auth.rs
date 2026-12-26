use std::sync::OnceLock;

use axum::{
    Json,
    extract::State,
    http::{HeaderMap, HeaderValue, header},
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};

use crate::{
    audit,
    auth::{
        CurrentUser, User, clear_session_cookie_header, create_media_ticket, create_session,
        header_value, revoke_user_sessions, session_cookie_header,
    },
    crypto::{hash_password_async, now_unix, validate_password, verify_password_async},
    error::ApiError,
    routes::json_error,
    state::AppState,
};

#[derive(Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

#[derive(Serialize)]
pub struct LoginResponse {
    pub user: User,
    pub expires_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub token: Option<String>,
}

fn dummy_password_hash() -> &'static str {
    static HASH: OnceLock<String> = OnceLock::new();
    HASH.get_or_init(|| {
        crate::crypto::hash_password("dummy-password-for-timing")
            .unwrap_or_else(|_| "invalid".to_string())
    })
}

fn is_tauri_origin(state: &AppState, headers: &HeaderMap) -> bool {
    let Some(origin) = headers
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok())
    else {
        return false;
    };
    let origin = origin.trim_end_matches('/');
    let tauri_like = origin.starts_with("tauri://") || origin.contains("tauri.localhost");
    tauri_like && state.config.is_allowed_origin(origin)
}

/// App mobile. Un navigateur envoie toujours `Origin` sur un POST : une page web ne peut donc
/// pas se faire passer pour l'app et récupérer le jeton que le cookie httpOnly lui cache.
fn is_native_client(headers: &HeaderMap) -> bool {
    !headers.contains_key(header::ORIGIN)
        && headers
            .get("x-7mi-client")
            .is_some_and(|value| value == "native")
}

/// Login : cookie httpOnly pour la PWA, jeton Bearer pour Tauri et l'app mobile.
pub async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    payload: Result<Json<LoginRequest>, axum::extract::rejection::JsonRejection>,
) -> Result<Response, ApiError> {
    let Json(payload) = payload.map_err(json_error)?;

    let username = payload.username.trim().to_string();
    if username.is_empty() || payload.password.is_empty() {
        return Err(ApiError::invalid_credentials());
    }

    let ip = audit::client_ip(&headers);
    let rate_key = format!("login:{}:{}", ip, username.to_lowercase());
    {
        let mut limiter = state.login_limiter.lock().await;
        if !limiter.check(&rate_key) {
            return Err(ApiError::too_many_requests());
        }
    }

    let user: Option<User> =
        sqlx::query_as("SELECT * FROM users WHERE username = ? COLLATE NOCASE LIMIT 1")
            .bind(&username)
            .fetch_optional(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("lecture utilisateur login", error))?;

    let stored_hash = user
        .as_ref()
        .map(|user| user.password_hash.clone())
        .unwrap_or_else(|| dummy_password_hash().to_string());
    let password_ok = verify_password_async(payload.password.clone(), stored_hash).await;

    let valid_user = match user {
        Some(user) if password_ok && user.is_active => Some(user),
        _ => None,
    };
    let Some(mut user) = valid_user else {
        state.login_limiter.lock().await.record(&rate_key);
        audit::record(
            &state.db,
            None,
            "auth.login_failed",
            Some(&username),
            None,
            Some(&ip),
        )
        .await;
        return Err(ApiError::invalid_credentials());
    };

    state.login_limiter.lock().await.reset(&rate_key);
    let now = now_unix();
    sqlx::query("UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?")
        .bind(now)
        .bind(now)
        .bind(&user.id)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("mise à jour last_login", error))?;
    user.last_login_at = Some(now);

    let (token, expires_at) = create_session(&state, &user.id, &headers).await?;
    let bearer = is_tauri_origin(&state, &headers) || is_native_client(&headers);
    audit::record(
        &state.db,
        Some(&user.id),
        "auth.login",
        Some(&user.username),
        Some(serde_json::json!({
            "method": if bearer { "bearer" } else { "cookie" },
        })),
        Some(&ip),
    )
    .await;

    let body = LoginResponse {
        user,
        expires_at,
        token: bearer.then_some(token.clone()),
    };
    let mut response = Json(body).into_response();
    if !bearer {
        let max_age = state.config.session_ttl_days * 86_400;
        let cookie = session_cookie_header(&state.config, &token, max_age);
        response.headers_mut().insert(
            header::SET_COOKIE,
            HeaderValue::from_str(&cookie).map_err(|_| ApiError::internal())?,
        );
    }
    Ok(response)
}

pub async fn logout(
    State(state): State<AppState>,
    current: CurrentUser,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    sqlx::query("DELETE FROM sessions WHERE token_hash = ?")
        .bind(&current.session_hash)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("suppression session logout", error))?;

    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&current.user.id),
        "auth.logout",
        Some(&current.user.username),
        None,
        Some(&ip),
    )
    .await;

    let mut response = Json(serde_json::json!({ "ok": true })).into_response();
    response.headers_mut().insert(
        header::SET_COOKIE,
        header_value(&clear_session_cookie_header(&state.config)),
    );
    Ok(response)
}

/// Ticket à placer dans l'URL d'un flux ou d'une pochette (`?ticket=`).
pub async fn media_ticket(
    State(state): State<AppState>,
    current: CurrentUser,
) -> Result<Json<serde_json::Value>, ApiError> {
    let (ticket, expires_at) = create_media_ticket(&state, &current)?;
    Ok(Json(
        serde_json::json!({ "ticket": ticket, "expires_at": expires_at }),
    ))
}

pub async fn me(current: CurrentUser) -> Json<User> {
    Json(current.user)
}

#[derive(Deserialize)]
pub struct ChangePasswordRequest {
    pub current_password: String,
    pub new_password: String,
}

pub async fn change_password(
    State(state): State<AppState>,
    current: CurrentUser,
    headers: HeaderMap,
    Json(payload): Json<ChangePasswordRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let valid = verify_password_async(
        payload.current_password.clone(),
        current.user.password_hash.clone(),
    )
    .await;
    if !valid {
        return Err(ApiError::bad_request(
            "invalid_current_password",
            "Current password is incorrect",
        ));
    }
    validate_password(&payload.new_password)
        .map_err(|message| ApiError::bad_request("invalid_password", message))?;
    if payload.new_password == payload.current_password {
        return Err(ApiError::bad_request(
            "same_password",
            "New password must be different from the current password",
        ));
    }

    let password_hash = hash_password_async(payload.new_password)
        .await
        .map_err(|error| ApiError::internal_from("hachage nouveau mot de passe", error))?;
    let now = now_unix();
    sqlx::query(
        "UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?",
    )
    .bind(&password_hash)
    .bind(now)
    .bind(&current.user.id)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("changement mot de passe", error))?;

    revoke_user_sessions(&state.db, &current.user.id, Some(&current.session_hash)).await?;

    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&current.user.id),
        "auth.password_change",
        Some(&current.user.username),
        None,
        Some(&ip),
    )
    .await;

    Ok(Json(serde_json::json!({ "ok": true })))
}
