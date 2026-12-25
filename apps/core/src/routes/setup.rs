use axum::{
    Json,
    extract::State,
    http::{HeaderMap, StatusCode},
};
use serde::Deserialize;

use crate::{
    audit,
    auth::{User, find_user_by_id, normalize_display_name, normalize_username, user_count},
    crypto::{constant_time_eq, hash_password_async, new_id, now_unix, validate_password},
    error::ApiError,
    state::AppState,
};

#[derive(Deserialize)]
pub struct SetupRequest {
    pub setup_token: String,
    pub username: String,
    pub password: String,
    #[serde(default)]
    pub display_name: Option<String>,
}

/// Crée le premier compte administrateur, uniquement si aucun utilisateur n'existe.
pub async fn setup(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<SetupRequest>,
) -> Result<(StatusCode, Json<User>), ApiError> {
    if user_count(&state.db).await? > 0 {
        return Err(ApiError::conflict(
            "setup_already_completed",
            "Initial setup has already been completed",
        ));
    }

    let Some(expected_token) = state.config.setup_token.as_deref() else {
        return Err(ApiError::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "setup_unavailable",
            "Initial setup is disabled (APP_SETUP_TOKEN is not configured)",
        ));
    };

    let ip = audit::client_ip(&headers);
    let rate_key = format!("setup:{ip}");
    {
        let mut limiter = state.login_limiter.lock().await;
        if !limiter.check(&rate_key) {
            return Err(ApiError::too_many_requests());
        }
    }

    if !constant_time_eq(payload.setup_token.trim(), expected_token) {
        state.login_limiter.lock().await.record(&rate_key);
        audit::record(
            &state.db,
            None,
            "setup.invalid_token",
            None,
            None,
            Some(&ip),
        )
        .await;
        return Err(ApiError::forbidden("Invalid setup token"));
    }

    let username = normalize_username(&payload.username)?;
    let display_name = normalize_display_name(payload.display_name);
    validate_password(&payload.password)
        .map_err(|message| ApiError::bad_request("invalid_password", message))?;

    let password_hash = hash_password_async(payload.password)
        .await
        .map_err(|error| ApiError::internal_from("hachage mot de passe setup", error))?;
    let user_id = new_id();
    let now = now_unix();

    let result = sqlx::query(
        "INSERT INTO users \
         (id, username, display_name, password_hash, role, is_active, must_change_password, \
          request_quota, created_at, updated_at, last_login_at) \
         SELECT ?, ?, ?, ?, 'admin', 1, 0, NULL, ?, ?, NULL \
         WHERE NOT EXISTS (SELECT 1 FROM users)",
    )
    .bind(&user_id)
    .bind(&username)
    .bind(&display_name)
    .bind(&password_hash)
    .bind(now)
    .bind(now)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("création admin initial", error))?;

    if result.rows_affected() == 0 {
        return Err(ApiError::conflict(
            "setup_already_completed",
            "Initial setup has already been completed",
        ));
    }

    state.login_limiter.lock().await.reset(&rate_key);
    audit::record(
        &state.db,
        Some(&user_id),
        "setup.admin",
        Some(&username),
        None,
        Some(&ip),
    )
    .await;

    let user = find_user_by_id(&state.db, &user_id)
        .await?
        .ok_or_else(ApiError::internal)?;
    Ok((StatusCode::CREATED, Json(user)))
}
