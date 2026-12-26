use std::{
    path::Path,
    time::{Duration, Instant},
};

use axum::{
    Json,
    extract::{Path as AxumPath, Query, State},
    http::{HeaderMap, StatusCode},
};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Value, json};
use sqlx::FromRow;

use crate::{
    audit,
    auth::{
        AdminUser, User, find_user_by_id, normalize_display_name, normalize_username,
        revoke_user_sessions, user_count, valid_role,
    },
    crypto::{
        generate_temporary_password, hash_password_async, new_id, now_unix, validate_password,
    },
    error::ApiError,
    integrations::{lidarr::lidarr_client, subsonic_client},
    search,
    state::AppState,
};

// ── Utilisateurs ────────────────────────────────────────────────────────────

#[derive(FromRow)]
struct AdminUserRow {
    id: String,
    username: String,
    display_name: Option<String>,
    password_hash: String,
    role: String,
    is_active: bool,
    must_change_password: bool,
    request_quota: Option<i64>,
    created_at: i64,
    updated_at: i64,
    last_login_at: Option<i64>,
    session_count: i64,
}

#[derive(Serialize)]
struct AdminUserView {
    #[serde(flatten)]
    user: User,
    session_count: i64,
}

impl From<AdminUserRow> for AdminUserView {
    fn from(row: AdminUserRow) -> Self {
        Self {
            user: User {
                id: row.id,
                username: row.username,
                display_name: row.display_name,
                password_hash: row.password_hash,
                role: row.role,
                is_active: row.is_active,
                must_change_password: row.must_change_password,
                request_quota: row.request_quota,
                created_at: row.created_at,
                updated_at: row.updated_at,
                last_login_at: row.last_login_at,
            },
            session_count: row.session_count,
        }
    }
}

#[derive(Deserialize)]
pub struct ListUsersQuery {
    pub search: Option<String>,
    pub role: Option<String>,
    pub status: Option<String>,
}

pub async fn list_users(
    State(state): State<AppState>,
    _admin: AdminUser,
    Query(query): Query<ListUsersQuery>,
) -> Result<Json<Value>, ApiError> {
    let now = now_unix();
    let rows: Vec<AdminUserRow> = sqlx::query_as(
        "SELECT u.id, u.username, u.display_name, u.password_hash, u.role, u.is_active, \
                u.must_change_password, u.request_quota, u.created_at, u.updated_at, \
                u.last_login_at, \
                (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS session_count \
         FROM users u ORDER BY u.created_at ASC",
    )
    .bind(now)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("liste utilisateurs", error))?;

    let search = query
        .search
        .map(|value| value.trim().to_lowercase())
        .filter(|value| !value.is_empty());
    let role = query.role.filter(|value| !value.is_empty());
    let status = query.status.filter(|value| !value.is_empty());

    let users: Vec<AdminUserView> = rows
        .into_iter()
        .map(AdminUserView::from)
        .filter(|view| {
            if let Some(search) = &search {
                let haystack = format!(
                    "{} {}",
                    view.user.username.to_lowercase(),
                    view.user
                        .display_name
                        .as_deref()
                        .unwrap_or_default()
                        .to_lowercase()
                );
                if !haystack.contains(search) {
                    return false;
                }
            }
            if let Some(role) = &role
                && view.user.role != *role
            {
                return false;
            }
            if let Some(status) = &status {
                let active = status == "active";
                if view.user.is_active != active {
                    return false;
                }
            }
            true
        })
        .collect();

    Ok(Json(json!({ "users": users })))
}

#[derive(Deserialize)]
pub struct CreateUserRequest {
    pub username: String,
    #[serde(default)]
    pub display_name: Option<String>,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub role: Option<String>,
    #[serde(default)]
    pub request_quota: Option<i64>,
    #[serde(default)]
    pub is_active: Option<bool>,
    #[serde(default)]
    pub must_change_password: Option<bool>,
}

#[derive(Serialize)]
pub struct TemporaryPasswordResponse {
    pub user: User,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub temporary_password: Option<String>,
}

pub async fn create_user(
    State(state): State<AppState>,
    admin: AdminUser,
    headers: HeaderMap,
    Json(payload): Json<CreateUserRequest>,
) -> Result<(StatusCode, Json<TemporaryPasswordResponse>), ApiError> {
    let username = normalize_username(&payload.username)?;
    let display_name = normalize_display_name(payload.display_name);
    let role = payload.role.unwrap_or_else(|| "member".to_string());
    if !valid_role(&role) {
        return Err(ApiError::bad_request(
            "invalid_role",
            "Role must be 'admin' or 'member'",
        ));
    }
    if let Some(quota) = payload.request_quota
        && quota < 0
    {
        return Err(ApiError::bad_request(
            "invalid_quota",
            "Request quota must be positive or null",
        ));
    }

    let existing: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE username = ? COLLATE NOCASE")
            .bind(&username)
            .fetch_one(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("vérification username", error))?;
    if existing > 0 {
        return Err(ApiError::conflict(
            "username_taken",
            "This username is already in use",
        ));
    }

    let (plain_password, temporary_password, must_change_password) = match payload.password {
        Some(password) => {
            validate_password(&password)
                .map_err(|message| ApiError::bad_request("invalid_password", message))?;
            (
                password,
                None,
                payload.must_change_password.unwrap_or(false),
            )
        }
        None => {
            let generated = generate_temporary_password();
            (generated.clone(), Some(generated), true)
        }
    };

    let password_hash = hash_password_async(plain_password)
        .await
        .map_err(|error| ApiError::internal_from("hachage mot de passe création", error))?;
    let user_id = new_id();
    let now = now_unix();
    let is_active = payload.is_active.unwrap_or(true);

    let insert = sqlx::query(
        "INSERT INTO users \
         (id, username, display_name, password_hash, role, is_active, must_change_password, \
          request_quota, created_at, updated_at, last_login_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)",
    )
    .bind(&user_id)
    .bind(&username)
    .bind(&display_name)
    .bind(&password_hash)
    .bind(&role)
    .bind(is_active)
    .bind(must_change_password)
    .bind(payload.request_quota)
    .bind(now)
    .bind(now)
    .execute(&state.db)
    .await;

    if let Err(error) = insert {
        if error
            .as_database_error()
            .is_some_and(|db_error| db_error.is_unique_violation())
        {
            return Err(ApiError::conflict(
                "username_taken",
                "This username is already in use",
            ));
        }
        return Err(ApiError::internal_from("création utilisateur", error));
    }

    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "user.create",
        Some(&username),
        Some(json!({
            "user_id": user_id,
            "role": role,
            "request_quota": payload.request_quota,
            "is_active": is_active,
            "generated_password": temporary_password.is_some(),
            "must_change_password": must_change_password,
        })),
        Some(&ip),
    )
    .await;

    let user = find_user_by_id(&state.db, &user_id)
        .await?
        .ok_or_else(ApiError::internal)?;
    Ok((
        StatusCode::CREATED,
        Json(TemporaryPasswordResponse {
            user,
            temporary_password,
        }),
    ))
}

fn double_option_i64<'de, D>(deserializer: D) -> Result<Option<Option<i64>>, D::Error>
where
    D: Deserializer<'de>,
{
    Option::<i64>::deserialize(deserializer).map(Some)
}

#[derive(Deserialize)]
pub struct UpdateUserRequest {
    #[serde(default)]
    pub display_name: Option<String>,
    #[serde(default)]
    pub role: Option<String>,
    #[serde(default)]
    pub is_active: Option<bool>,
    #[serde(default, deserialize_with = "double_option_i64")]
    pub request_quota: Option<Option<i64>>,
}

pub async fn update_user(
    State(state): State<AppState>,
    admin: AdminUser,
    AxumPath(user_id): AxumPath<String>,
    headers: HeaderMap,
    Json(payload): Json<UpdateUserRequest>,
) -> Result<Json<User>, ApiError> {
    let target = find_user_by_id(&state.db, &user_id)
        .await?
        .ok_or_else(|| ApiError::not_found("user_not_found", "User not found"))?;

    let new_role = payload.role.unwrap_or_else(|| target.role.clone());
    if !valid_role(&new_role) {
        return Err(ApiError::bad_request(
            "invalid_role",
            "Role must be 'admin' or 'member'",
        ));
    }
    let new_active = payload.is_active.unwrap_or(target.is_active);
    if target.id == admin.0.user.id && !new_active {
        return Err(ApiError::bad_request(
            "cannot_deactivate_self",
            "You cannot deactivate your own account",
        ));
    }

    if target.is_active && target.role == "admin" && (new_role != "admin" || !new_active) {
        let other_admins: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?",
        )
        .bind(&target.id)
        .fetch_one(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("comptage admins", error))?;
        if other_admins == 0 {
            return Err(ApiError::conflict(
                "last_admin",
                "Cannot demote or deactivate the last active administrator",
            ));
        }
    }

    let new_display_name = match payload.display_name {
        Some(value) => normalize_display_name(Some(value)),
        None => target.display_name.clone(),
    };
    let new_quota = match payload.request_quota {
        Some(value) => {
            if let Some(quota) = value
                && quota < 0
            {
                return Err(ApiError::bad_request(
                    "invalid_quota",
                    "Request quota must be positive or null",
                ));
            }
            value
        }
        None => target.request_quota,
    };

    let now = now_unix();
    sqlx::query(
        "UPDATE users SET display_name = ?, role = ?, is_active = ?, request_quota = ?, updated_at = ? \
         WHERE id = ?",
    )
    .bind(&new_display_name)
    .bind(&new_role)
    .bind(new_active)
    .bind(new_quota)
    .bind(now)
    .bind(&target.id)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("mise à jour utilisateur", error))?;

    if target.is_active && !new_active {
        revoke_user_sessions(&state.db, &target.id, None).await?;
    }

    let mut changes = serde_json::Map::new();
    if target.role != new_role {
        changes.insert("role".to_string(), json!([target.role, new_role]));
    }
    if target.is_active != new_active {
        changes.insert(
            "is_active".to_string(),
            json!([target.is_active, new_active]),
        );
    }
    if target.display_name != new_display_name {
        changes.insert("display_name".to_string(), json!(new_display_name));
    }
    if target.request_quota != new_quota {
        changes.insert("request_quota".to_string(), json!(new_quota));
    }

    let action = if target.is_active != new_active {
        if new_active {
            "user.enable"
        } else {
            "user.disable"
        }
    } else if target.role != new_role {
        "user.role"
    } else if target.request_quota != new_quota {
        "user.quota"
    } else {
        "user.update"
    };
    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        action,
        Some(&target.username),
        Some(Value::Object(changes)),
        Some(&ip),
    )
    .await;

    let updated = find_user_by_id(&state.db, &target.id)
        .await?
        .ok_or_else(ApiError::internal)?;
    Ok(Json(updated))
}

pub async fn delete_user(
    State(state): State<AppState>,
    admin: AdminUser,
    AxumPath(user_id): AxumPath<String>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let target = find_user_by_id(&state.db, &user_id)
        .await?
        .ok_or_else(|| ApiError::not_found("user_not_found", "User not found"))?;
    if target.id == admin.0.user.id {
        return Err(ApiError::bad_request(
            "cannot_delete_self",
            "You cannot delete your own account",
        ));
    }
    if target.is_active && target.role == "admin" {
        let other_admins: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?",
        )
        .bind(&target.id)
        .fetch_one(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("comptage admins", error))?;
        if other_admins == 0 {
            return Err(ApiError::conflict(
                "last_admin",
                "Cannot delete the last active administrator",
            ));
        }
    }

    sqlx::query("UPDATE users SET is_active = 0, updated_at = ? WHERE id = ?")
        .bind(now_unix())
        .bind(&target.id)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("désactivation utilisateur", error))?;
    revoke_user_sessions(&state.db, &target.id, None).await?;

    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "user.delete",
        Some(&target.username),
        Some(json!({ "user_id": target.id, "deactivated": true })),
        Some(&ip),
    )
    .await;

    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize, Default)]
pub struct ResetPasswordRequest {
    #[serde(default)]
    pub password: Option<String>,
}

pub async fn reset_password(
    State(state): State<AppState>,
    admin: AdminUser,
    AxumPath(user_id): AxumPath<String>,
    headers: HeaderMap,
    payload: Option<Json<ResetPasswordRequest>>,
) -> Result<Json<Value>, ApiError> {
    let target = find_user_by_id(&state.db, &user_id)
        .await?
        .ok_or_else(|| ApiError::not_found("user_not_found", "User not found"))?;
    let payload = payload.map(|Json(value)| value).unwrap_or_default();

    let (plain_password, temporary_password) = match payload.password {
        Some(password) => {
            validate_password(&password)
                .map_err(|message| ApiError::bad_request("invalid_password", message))?;
            (password, None)
        }
        None => {
            let generated = generate_temporary_password();
            (generated.clone(), Some(generated))
        }
    };
    let password_hash = hash_password_async(plain_password)
        .await
        .map_err(|error| ApiError::internal_from("hachage reset mot de passe", error))?;

    sqlx::query(
        "UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?",
    )
    .bind(&password_hash)
    .bind(now_unix())
    .bind(&target.id)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("reset mot de passe", error))?;
    let revoked = revoke_user_sessions(&state.db, &target.id, None).await?;

    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "user.password_reset",
        Some(&target.username),
        Some(json!({ "revoked_sessions": revoked, "generated": temporary_password.is_some() })),
        Some(&ip),
    )
    .await;

    Ok(Json(json!({ "temporary_password": temporary_password })))
}

pub async fn revoke_sessions(
    State(state): State<AppState>,
    admin: AdminUser,
    AxumPath(user_id): AxumPath<String>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let target = find_user_by_id(&state.db, &user_id)
        .await?
        .ok_or_else(|| ApiError::not_found("user_not_found", "User not found"))?;
    let revoked = revoke_user_sessions(&state.db, &target.id, None).await?;

    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "user.revoke_sessions",
        Some(&target.username),
        Some(json!({ "revoked": revoked })),
        Some(&ip),
    )
    .await;

    Ok(Json(json!({ "revoked": revoked })))
}

// ── Sessions ────────────────────────────────────────────────────────────────

#[derive(Deserialize)]
pub struct SessionsQuery {
    pub user_id: Option<String>,
}

#[derive(Serialize, FromRow)]
struct AdminSession {
    id: String,
    user_id: String,
    username: String,
    created_at: i64,
    expires_at: i64,
    last_seen_at: i64,
    user_agent: Option<String>,
    ip: Option<String>,
}

pub async fn list_sessions(
    State(state): State<AppState>,
    _admin: AdminUser,
    Query(query): Query<SessionsQuery>,
) -> Result<Json<Value>, ApiError> {
    let now = now_unix();
    let sessions: Vec<AdminSession> =
        if let Some(user_id) = query.user_id.filter(|v| !v.is_empty()) {
            sqlx::query_as(
                "SELECT s.token_hash AS id, s.user_id, u.username, s.created_at, s.expires_at, \
                    s.last_seen_at, s.user_agent, s.ip \
             FROM sessions s JOIN users u ON u.id = s.user_id \
             WHERE s.expires_at > ? AND s.user_id = ? \
             ORDER BY s.last_seen_at DESC LIMIT 500",
            )
            .bind(now)
            .bind(user_id)
            .fetch_all(&state.db)
            .await
        } else {
            sqlx::query_as(
                "SELECT s.token_hash AS id, s.user_id, u.username, s.created_at, s.expires_at, \
                    s.last_seen_at, s.user_agent, s.ip \
             FROM sessions s JOIN users u ON u.id = s.user_id \
             WHERE s.expires_at > ? \
             ORDER BY s.last_seen_at DESC LIMIT 500",
            )
            .bind(now)
            .fetch_all(&state.db)
            .await
        }
        .map_err(|error| ApiError::internal_from("liste sessions", error))?;

    Ok(Json(json!({ "sessions": sessions })))
}

pub async fn revoke_session(
    State(state): State<AppState>,
    admin: AdminUser,
    AxumPath(session_id): AxumPath<String>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let result = sqlx::query("DELETE FROM sessions WHERE token_hash = ?")
        .bind(&session_id)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("révocation session", error))?;
    if result.rows_affected() == 0 {
        return Err(ApiError::not_found(
            "session_not_found",
            "Session not found",
        ));
    }
    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "session.revoke",
        Some(&session_id.chars().take(12).collect::<String>()),
        None,
        Some(&ip),
    )
    .await;
    Ok(Json(json!({ "ok": true })))
}

// ── Système / cache / scan / audit ──────────────────────────────────────────

fn dir_stats(path: &Path) -> (u64, u64) {
    let mut files = 0u64;
    let mut bytes = 0u64;
    let Ok(entries) = std::fs::read_dir(path) else {
        return (files, bytes);
    };
    for entry in entries.flatten() {
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        if metadata.is_dir() {
            let (child_files, child_bytes) = dir_stats(&entry.path());
            files += child_files;
            bytes += child_bytes;
        } else {
            files += 1;
            bytes += metadata.len();
        }
    }
    (files, bytes)
}

fn clear_dir_files(path: &Path) -> (u64, u64) {
    let mut files = 0u64;
    let mut bytes = 0u64;
    let Ok(entries) = std::fs::read_dir(path) else {
        return (files, bytes);
    };
    for entry in entries.flatten() {
        let entry_path = entry.path();
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        if metadata.is_dir() {
            let (child_files, child_bytes) = clear_dir_files(&entry_path);
            files += child_files;
            bytes += child_bytes;
            let _ = std::fs::remove_dir(&entry_path);
        } else if std::fs::remove_file(&entry_path).is_ok() {
            files += 1;
            bytes += metadata.len();
        }
    }
    (files, bytes)
}

#[derive(Serialize)]
struct IntegrationCheck {
    status: &'static str,
    configured: bool,
    detail: Option<String>,
}

#[derive(Serialize)]
struct SystemConfigView {
    environment: String,
    bind: String,
    base_url: String,
    database_url: String,
    cache_dir: String,
    secure_cookies: bool,
    allowed_origins: Vec<String>,
    session_ttl_days: i64,
    setup_token_configured: bool,
    registration_enabled: bool,
    requests_admin_only: bool,
    navidrome_url: Option<String>,
    navidrome_service_username: String,
    navidrome_service_password_configured: bool,
    navidrome_client_name: String,
    lidarr_url: Option<String>,
    lidarr_api_key_configured: bool,
    musicbrainz_url: String,
    musicbrainz_user_agent: String,
    coverart_url: String,
    lrclib_url: String,
    staging_dir: String,
    music_dir: Option<String>,
    beets_configured: bool,
    beets_config_configured: bool,
    import_max_file_mb: u64,
}

pub async fn system(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<Json<Value>, ApiError> {
    let db_ok = sqlx::query_scalar::<_, i64>("SELECT 1")
        .fetch_one(&state.db)
        .await
        .is_ok();

    let navidrome = if state.config.navidrome_url.is_none() {
        IntegrationCheck {
            status: "not_configured",
            configured: false,
            detail: None,
        }
    } else if state.navidrome.read().await.is_none() {
        IntegrationCheck {
            status: "not_configured",
            configured: false,
            detail: Some("Service account is not initialized".to_string()),
        }
    } else {
        let client = subsonic_client(&state).await?;
        let started = Instant::now();
        match tokio::time::timeout(Duration::from_secs(5), client.ping()).await {
            Ok(Ok(())) => IntegrationCheck {
                status: "ok",
                configured: true,
                detail: Some(format!("ping {} ms", started.elapsed().as_millis())),
            },
            Ok(Err(error)) => IntegrationCheck {
                status: "error",
                configured: true,
                detail: Some(error.to_string()),
            },
            Err(_) => IntegrationCheck {
                status: "error",
                configured: true,
                detail: Some("timeout".to_string()),
            },
        }
    };

    let lidarr = match lidarr_client(&state) {
        None => IntegrationCheck {
            status: "not_configured",
            configured: false,
            detail: None,
        },
        Some(client) => {
            match tokio::time::timeout(Duration::from_secs(5), client.version()).await {
                Ok(Ok(version)) => IntegrationCheck {
                    status: "ok",
                    configured: true,
                    detail: Some(format!("version {version}")),
                },
                Ok(Err(error)) => IntegrationCheck {
                    status: "error",
                    configured: true,
                    detail: Some(error.to_string()),
                },
                Err(_) => IntegrationCheck {
                    status: "error",
                    configured: true,
                    detail: Some("timeout".to_string()),
                },
            }
        }
    };

    let users_count = user_count(&state.db).await?;
    let active_admins: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE role = 'admin' AND is_active = 1")
            .fetch_one(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("comptage admins", error))?;
    let active_sessions: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM sessions WHERE expires_at > ?")
            .bind(now_unix())
            .fetch_one(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("comptage sessions", error))?;

    let (cache_files, cache_bytes) = dir_stats(&state.config.cache_dir);
    let config = &state.config;

    Ok(Json(json!({
        "status": if db_ok { "ok" } else { "degraded" },
        "version": env!("CARGO_PKG_VERSION"),
        "uptime_seconds": state.started_at.elapsed().as_secs(),
        "timestamp": now_unix(),
        "phase": 5,
        "checks": {
            "database": if db_ok { "ok" } else { "error" },
            "navidrome": navidrome,
            "lidarr": lidarr,
        },
        "auth": {
            "setup_required": users_count == 0,
            "registration_enabled": config.registration_enabled,
            "users_count": users_count,
            "active_admins": active_admins,
            "active_sessions": active_sessions,
        },
        "cache": {
            "files": cache_files,
            "size_bytes": cache_bytes,
        },
        "search": search::index_stats(&state).await.unwrap_or_else(|_| json!({ "indexed": false })),
        "config": SystemConfigView {
            environment: config.env.clone(),
            bind: config.bind.to_string(),
            base_url: config.base_url.clone(),
            database_url: config.database_url.clone(),
            cache_dir: config.cache_dir.display().to_string(),
            secure_cookies: config.secure_cookies,
            allowed_origins: config.allowed_origins.clone(),
            session_ttl_days: config.session_ttl_days,
            setup_token_configured: config.setup_token.is_some(),
            registration_enabled: config.registration_enabled,
            requests_admin_only: config.requests_admin_only,
            navidrome_url: config.navidrome_url.clone(),
            navidrome_service_username: config.navidrome_service_username.clone(),
            navidrome_service_password_configured: config.navidrome_service_password.is_some(),
            navidrome_client_name: config.navidrome_client_name.clone(),
            lidarr_url: config.lidarr_url.clone(),
            lidarr_api_key_configured: config.lidarr_api_key.is_some(),
            musicbrainz_url: config.musicbrainz_url.clone(),
            musicbrainz_user_agent: config.musicbrainz_user_agent.clone(),
            coverart_url: config.coverart_url.clone(),
            lrclib_url: config.lrclib_url.clone(),
            staging_dir: config.staging_dir.display().to_string(),
            music_dir: config.music_dir.as_ref().map(|path| path.display().to_string()),
            beets_configured: config.beets_binary.is_some(),
            beets_config_configured: config.beets_config.is_some(),
            import_max_file_mb: config.import_max_file_mb,
        },
    })))
}

pub async fn clear_cache(
    State(state): State<AppState>,
    admin: AdminUser,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let (mut files, mut bytes) = (0u64, 0u64);
    for subdir in ["artwork", "lyrics", "coverart", "metadata", "musicbrainz"] {
        let (dir_files, dir_bytes) = clear_dir_files(&state.config.cache_dir.join(subdir));
        files += dir_files;
        bytes += dir_bytes;
    }
    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "cache.clear",
        None,
        Some(json!({ "removed_files": files, "freed_bytes": bytes })),
        Some(&ip),
    )
    .await;
    Ok(Json(json!({
        "removed_files": files,
        "freed_bytes": bytes,
    })))
}

pub async fn scan(
    State(state): State<AppState>,
    admin: AdminUser,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let client = subsonic_client(&state).await?;
    let status = client.start_scan().await?;
    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "library.scan",
        None,
        Some(json!({ "scanning": status.as_ref().map(|s| s.scanning) })),
        Some(&ip),
    )
    .await;
    Ok(Json(json!({ "ok": true, "scan_status": status })))
}

pub async fn reindex_search(
    State(state): State<AppState>,
    admin: AdminUser,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let stats = search::reindex_library(&state).await?;
    let ip = audit::client_ip(&headers);
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "search.reindex",
        None,
        Some(json!({
            "items": stats.items,
            "artists": stats.artists,
            "albums": stats.albums,
            "tracks": stats.tracks,
        })),
        Some(&ip),
    )
    .await;
    Ok(Json(json!({ "ok": true, "stats": stats })))
}

pub async fn search_status(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<Json<Value>, ApiError> {
    let stats = search::index_stats(&state).await?;
    Ok(Json(stats))
}

#[derive(Deserialize)]
pub struct AuditQuery {
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[derive(FromRow)]
struct AuditRow {
    id: i64,
    actor_user_id: Option<String>,
    actor_username: Option<String>,
    action: String,
    target: Option<String>,
    details: Option<String>,
    ip: Option<String>,
    created_at: i64,
}

pub async fn audit_log(
    State(state): State<AppState>,
    _admin: AdminUser,
    Query(query): Query<AuditQuery>,
) -> Result<Json<Value>, ApiError> {
    let limit = query.limit.unwrap_or(50).clamp(1, 200);
    let offset = query.offset.unwrap_or(0).max(0);

    let rows: Vec<AuditRow> = sqlx::query_as(
        "SELECT a.id, a.actor_user_id, u.username AS actor_username, a.action, a.target, \
                a.details, a.ip, a.created_at \
         FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id \
         ORDER BY a.id DESC LIMIT ? OFFSET ?",
    )
    .bind(limit)
    .bind(offset)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture audit", error))?;

    let entries: Vec<Value> = rows
        .into_iter()
        .map(|row| {
            let details = row.details.and_then(|raw| {
                serde_json::from_str::<Value>(&raw)
                    .ok()
                    .or(Some(Value::String(raw)))
            });
            json!({
                "id": row.id,
                "actor_user_id": row.actor_user_id,
                "actor_username": row.actor_username,
                "action": row.action,
                "target": row.target,
                "details": details,
                "ip": row.ip,
                "created_at": row.created_at,
            })
        })
        .collect();

    Ok(Json(
        json!({ "entries": entries, "limit": limit, "offset": offset }),
    ))
}
