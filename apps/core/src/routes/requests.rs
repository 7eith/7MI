use axum::{
    Json,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::Response,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::FromRow;

use crate::{
    audit,
    auth::{AdminUser, CurrentUser, User},
    crypto::{new_id, now_unix, sha256_hex},
    error::ApiError,
    integrations::{
        artwork, lidarr::lidarr_client, metadata::metadata_client, musicbrainz::MbAlbum,
        subsonic_client,
    },
    notifications,
    requests::{
        self, AVAILABLE, CANCELLED, FAILED, JOB_COLUMNS, LocalAlbums, PENDING, PROCESSING,
        QuotaStatus, REJECTED, REQUESTED, RequestJob, RequestSettings,
    },
    routes::{
        json_error,
        music::{image_response, write_cache_file},
    },
    search,
    state::AppState,
};

const MAX_REMOTE_RESULTS: usize = 24;

/// Pochette servie par le Core : la CSP n'autorise pas d'image externe.
pub fn remote_artwork_url(mbid: &str) -> String {
    format!("/api/requests/cover/{mbid}")
}

fn validate_mbid(raw: &str) -> Result<String, ApiError> {
    let mbid = raw.trim().to_ascii_lowercase();
    let valid = mbid.len() == 36
        && mbid.chars().enumerate().all(|(index, c)| match index {
            8 | 13 | 18 | 23 => c == '-',
            _ => c.is_ascii_hexdigit(),
        });
    if valid {
        Ok(mbid)
    } else {
        Err(ApiError::bad_request(
            "invalid_mbid",
            "Invalid MusicBrainz identifier",
        ))
    }
}

// ── Vues ────────────────────────────────────────────────────────────────────

#[derive(Serialize)]
struct RequestView {
    id: String,
    mbid: String,
    title: String,
    artist: Option<String>,
    year: Option<i64>,
    release_type: Option<String>,
    artwork_url: String,
    state: String,
    progress: Option<i64>,
    error_code: Option<String>,
    album_id: Option<String>,
    created_at: i64,
    updated_at: i64,
    /// Message brut de Lidarr et demandeurs : réservés aux admins.
    #[serde(skip_serializing_if = "Option::is_none")]
    error_detail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    requested_by: Option<Vec<String>>,
}

impl RequestView {
    fn new(job: RequestJob) -> Self {
        Self {
            artwork_url: remote_artwork_url(&job.external_id),
            id: job.id,
            mbid: job.external_id,
            title: job.title,
            artist: job.artist,
            year: job.year,
            release_type: job.release_type,
            state: job.state,
            progress: job.progress,
            error_code: job.error_code,
            album_id: job.album_id,
            created_at: job.created_at,
            updated_at: job.updated_at,
            error_detail: None,
            requested_by: None,
        }
    }
}

#[derive(Serialize)]
struct RequestAccess {
    lidarr_configured: bool,
    can_request: bool,
    requires_approval: bool,
    quota: QuotaStatus,
    /// Demandes à valider, pour les admins uniquement.
    #[serde(skip_serializing_if = "Option::is_none")]
    pending_approvals: Option<i64>,
}

async fn access(state: &AppState, user: &User) -> Result<RequestAccess, ApiError> {
    let settings = requests::load_settings(state).await?;
    let is_admin = user.role == "admin";
    let lidarr_configured = lidarr_client(state).is_some();
    let pending_approvals = if is_admin {
        let count: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM request_jobs WHERE state = 'pending_approval'",
        )
        .fetch_one(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("comptage demandes à valider", error))?;
        Some(count)
    } else {
        None
    };
    Ok(RequestAccess {
        lidarr_configured,
        can_request: lidarr_configured && (is_admin || !settings.admin_only),
        requires_approval: settings.require_approval && !is_admin,
        quota: requests::quota_status(state, user, &settings).await?,
        pending_approvals,
    })
}

// ── Recherche distante ──────────────────────────────────────────────────────

#[derive(Deserialize)]
pub struct RemoteSearchQuery {
    #[serde(default)]
    pub q: String,
}

#[derive(Serialize)]
struct RemoteAlbum {
    #[serde(flatten)]
    album: MbAlbum,
    artwork_url: String,
    available: bool,
    album_id: Option<String>,
    request_state: Option<String>,
}

pub async fn search_remote(
    State(state): State<AppState>,
    current: CurrentUser,
    Query(query): Query<RemoteSearchQuery>,
) -> Result<Json<Value>, ApiError> {
    let term = search::validate_query(&query.q)?;
    let words = remote_words(&term);
    if words.is_empty() {
        return Ok(Json(json!({
            "query": term,
            "albums": [],
            "access": access(&state, &current.user).await?,
        })));
    }
    {
        let mut limiter = state.remote_search_limiter.lock().await;
        if !limiter.check(&current.user.id) {
            return Err(ApiError::too_many_requests());
        }
        limiter.record(&current.user.id);
    }

    let found = metadata_client(&state).search_albums(&words).await?;
    let local = local_albums(&state, &words).await;
    let states = requests::states_by_mbid(&state).await?;
    let albums: Vec<RemoteAlbum> = found
        .into_iter()
        .take(MAX_REMOTE_RESULTS)
        .map(|album| {
            let album_id = local.find(&album.title, &album.artist).map(str::to_string);
            RemoteAlbum {
                artwork_url: remote_artwork_url(&album.mbid),
                available: album_id.is_some(),
                album_id,
                request_state: states.get(&album.mbid).cloned(),
                album,
            }
        })
        .collect();
    Ok(Json(json!({
        "query": term,
        "albums": albums,
        "access": access(&state, &current.user).await?,
    })))
}

/// Mots utiles à MusicBrainz ; `format:`, `is:` ou `year:` ne filtrent que la bibliothèque.
fn remote_words(term: &str) -> Vec<String> {
    let parsed = search::parse_query(term);
    parsed
        .text_tokens
        .into_iter()
        .chain(parsed.artists)
        .chain(parsed.albums)
        .take(12)
        .collect()
}

async fn local_albums(state: &AppState, words: &[String]) -> LocalAlbums {
    if search::is_indexed(state).await.unwrap_or(false) {
        return requests::indexed_albums(state).await.unwrap_or_default();
    }
    let mut albums = LocalAlbums::default();
    if let Ok(client) = subsonic_client(state).await
        && let Ok(results) = client.search3(&words.join(" "), 0, 100, 0).await
    {
        for album in results.albums {
            albums.insert(&album.name, album.artist.as_deref(), &album.id);
        }
    }
    albums
}

pub async fn remote_cover(
    State(state): State<AppState>,
    _current: CurrentUser,
    Path(mbid): Path<String>,
) -> Result<Response, ApiError> {
    let mbid = validate_mbid(&mbid)?;
    // v2 : les anciennes pochettes 250 px du cache ne doivent plus être servies.
    let key = sha256_hex(&format!("coverart:v2:{mbid}"));
    let etag = format!("\"{}\"", &key[..16]);
    let dir = state.config.cache_dir.join("coverart");
    if let Ok(bytes) = std::fs::read(dir.join(format!("{key}.bin"))) {
        // Fichier vide : absence de pochette déjà constatée.
        if bytes.is_empty() {
            return Err(cover_not_found());
        }
        let content_type = std::fs::read_to_string(dir.join(format!("{key}.meta")))
            .unwrap_or_else(|_| "image/jpeg".to_string());
        return image_response(bytes, content_type.trim(), &etag);
    }

    match artwork::fetch_cover(&state, &mbid).await {
        Ok(Some(image)) => {
            if let Err(error) = write_cache_file(&dir, &key, &image.bytes, &image.content_type) {
                tracing::warn!(%error, "écriture cache pochette distante impossible");
            }
            image_response(image.bytes, &image.content_type, &etag)
        }
        Ok(None) => {
            let _ = write_cache_file(&dir, &key, &[], "");
            Err(cover_not_found())
        }
        Err(error) => {
            tracing::debug!(%error, %mbid, "pochettes distantes injoignables");
            Err(ApiError::upstream(
                "coverart_unreachable",
                "Cover art is unreachable",
            ))
        }
    }
}

fn cover_not_found() -> ApiError {
    ApiError::not_found("cover_not_found", "Cover art not found")
}

// ── Demandes de l'utilisateur ───────────────────────────────────────────────

pub async fn list_requests(
    State(state): State<AppState>,
    current: CurrentUser,
) -> Result<Json<Value>, ApiError> {
    let jobs: Vec<RequestJob> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {JOB_COLUMNS} FROM request_jobs j JOIN request_watchers w ON w.job_id = j.id \
         WHERE w.user_id = ? AND w.active = 1 ORDER BY w.requested_at DESC, j.id LIMIT 200"
    )))
    .bind(&current.user.id)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("liste demandes", error))?;
    let views: Vec<RequestView> = jobs.into_iter().map(RequestView::new).collect();
    Ok(Json(json!({
        "requests": views,
        "access": access(&state, &current.user).await?,
    })))
}

#[derive(Deserialize)]
pub struct CreateRequest {
    pub mbid: String,
}

pub async fn create_request(
    State(state): State<AppState>,
    current: CurrentUser,
    payload: Result<Json<CreateRequest>, axum::extract::rejection::JsonRejection>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let Json(payload) = payload.map_err(json_error)?;
    let mbid = validate_mbid(&payload.mbid)?;
    let user = &current.user;
    let is_admin = user.role == "admin";
    let settings = requests::load_settings(&state).await?;
    if settings.admin_only && !is_admin {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "requests_admin_only",
            "Only administrators can request music",
        ));
    }
    if lidarr_client(&state).is_none() {
        return Err(ApiError::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "lidarr_not_configured",
            "Lidarr is not configured",
        ));
    }

    // Titre et artiste viennent de MusicBrainz, jamais du client. L'appel réseau se fait
    // avant le verrou, et seulement pour un album encore inconnu.
    let known = requests::find_job_by_mbid(&state, &mbid).await?;
    let album = match known {
        Some(_) => None,
        None => Some(
            metadata_client(&state)
                .release_group(&mbid)
                .await?
                .ok_or_else(|| ApiError::not_found("album_not_found", "Album not found"))?,
        ),
    };
    let (title, artist) = match (&known, &album) {
        (Some(job), _) => (job.title.clone(), job.artist.clone().unwrap_or_default()),
        (None, Some(album)) => (album.title.clone(), album.artist.clone()),
        (None, None) => return Err(ApiError::internal()),
    };
    let local = requests::find_in_navidrome(&state, &title, &artist).await;
    if let Ok(Some(album_id)) = &local {
        return Err(
            ApiError::conflict("already_available", "This album is already available")
                .with_details(json!({ "album_id": album_id })),
        );
    }

    let _guard = state.requests_lock.lock().await;
    let existing = requests::find_job_by_mbid(&state, &mbid).await?;
    // Livré par le passé, mais supprimé de la bibliothèque depuis.
    let deleted = matches!(&existing, Some(job) if job.state == AVAILABLE
        && job.album_id.is_some() && matches!(local, Ok(None)));
    let is_closed = |job: &RequestJob| deleted || requests::is_closed(&job.state);
    if let Some(job) = &existing {
        if job.state == AVAILABLE && !deleted {
            return Err(
                ApiError::conflict("already_available", "This album is already available")
                    .with_details(json!({ "album_id": job.album_id })),
            );
        }
        if !is_closed(job) && is_watching(&state, &job.id, &user.id).await? {
            return Err(ApiError::conflict(
                "already_requested",
                "You already requested this album",
            ));
        }
    }

    let quota = requests::quota_status(&state, user, &settings).await?;
    if quota.is_exhausted() {
        return Err(ApiError::new(
            StatusCode::TOO_MANY_REQUESTS,
            "quota_exceeded",
            "Request quota reached",
        )
        .with_details(json!(quota)));
    }

    let direct = is_admin || !settings.require_approval;
    let job_id = match &existing {
        Some(job) => {
            // Rejoindre une demande en attente équivaut à la valider pour qui n'a pas besoin
            // d'accord ; une demande close repart de zéro.
            if direct && (is_closed(job) || matches!(&*job.state, PENDING | FAILED)) {
                requests::queue_job(&state, &job.id).await?;
            } else if is_closed(job) {
                requests::close_job(&state, job, PENDING, None).await?;
            }
            job.id.clone()
        }
        None => {
            let Some(album) = album else {
                // La demande a disparu entre les deux lectures.
                return Err(ApiError::conflict("request_changed", "Try again"));
            };
            insert_job(&state, &user.id, &mbid, &album, direct).await?
        }
    };
    watch(&state, &job_id, &user.id).await?;

    let job = requests::find_job(&state, &job_id)
        .await?
        .ok_or_else(ApiError::internal)?;
    if job.state == PENDING {
        notifications::notify_admins(
            &state.db,
            "request_pending_approval",
            &format!("New request: {}", job.title),
            job.artist.as_deref(),
            Some("/admin"),
            Some(&format!("request:{}:pending_approval", job.id)),
            Some(json!({ "request_id": job.id, "mbid": job.external_id })),
        )
        .await;
    }
    Ok((
        StatusCode::CREATED,
        Json(json!({
            "request": RequestView::new(job),
            "access": access(&state, user).await?,
        })),
    ))
}

async fn insert_job(
    state: &AppState,
    user_id: &str,
    mbid: &str,
    album: &MbAlbum,
    direct: bool,
) -> Result<String, ApiError> {
    let id = new_id();
    let now = now_unix();
    sqlx::query(
        "INSERT INTO request_jobs \
         (id, user_id, kind, external_id, title, artist, year, release_type, state, \
          created_at, updated_at) \
         VALUES (?, ?, 'music_album', ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(user_id)
    .bind(mbid)
    .bind(&album.title)
    .bind(&album.artist)
    .bind(album.year)
    .bind(&album.release_type)
    .bind(if direct { REQUESTED } else { PENDING })
    .bind(now)
    .bind(now)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("création demande", error))?;
    if direct {
        state.requests_wake.notify_one();
    }
    Ok(id)
}

async fn watch(state: &AppState, job_id: &str, user_id: &str) -> Result<(), ApiError> {
    sqlx::query(
        "INSERT INTO request_watchers (job_id, user_id, active, requested_at) VALUES (?, ?, 1, ?) \
         ON CONFLICT(job_id, user_id) DO UPDATE SET active = 1, requested_at = excluded.requested_at",
    )
    .bind(job_id)
    .bind(user_id)
    .bind(now_unix())
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("association demande", error))?;
    Ok(())
}

async fn is_watching(state: &AppState, job_id: &str, user_id: &str) -> Result<bool, ApiError> {
    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM request_watchers WHERE job_id = ? AND user_id = ? AND active = 1",
    )
    .bind(job_id)
    .bind(user_id)
    .fetch_one(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture association demande", error))?;
    Ok(count > 0)
}

fn request_not_found() -> ApiError {
    ApiError::not_found("request_not_found", "Request not found")
}

/// La demande d'un autre compte est indiscernable d'une demande inexistante.
async fn own_job(state: &AppState, user: &User, id: &str) -> Result<RequestJob, ApiError> {
    let job = requests::find_job(state, id)
        .await?
        .ok_or_else(request_not_found)?;
    if is_watching(state, &job.id, &user.id).await? {
        Ok(job)
    } else {
        Err(request_not_found())
    }
}

pub async fn get_request(
    State(state): State<AppState>,
    current: CurrentUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let job = own_job(&state, &current.user, &id).await?;
    Ok(Json(json!({ "request": RequestView::new(job) })))
}

pub async fn cancel_request(
    State(state): State<AppState>,
    current: CurrentUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let _guard = state.requests_lock.lock().await;
    let job = own_job(&state, &current.user, &id).await?;
    if job.state == PROCESSING {
        return Err(already_downloading());
    }
    sqlx::query("UPDATE request_watchers SET active = 0 WHERE job_id = ? AND user_id = ?")
        .bind(&job.id)
        .bind(&current.user.id)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("retrait demande", error))?;
    let others: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM request_watchers WHERE job_id = ? AND active = 1")
            .bind(&job.id)
            .fetch_one(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("comptage demandeurs", error))?;
    if others == 0 && matches!(&*job.state, PENDING | REQUESTED | FAILED) {
        requests::close_job(&state, &job, CANCELLED, None).await?;
    }
    Ok(Json(json!({ "ok": true })))
}

fn already_downloading() -> ApiError {
    ApiError::conflict(
        "already_downloading",
        "This album is already being downloaded",
    )
}

pub async fn retry_request(
    State(state): State<AppState>,
    current: CurrentUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let _guard = state.requests_lock.lock().await;
    let job = own_job(&state, &current.user, &id).await?;
    retry(&state, &job).await?;
    Ok(Json(json!({ "ok": true })))
}

async fn retry(state: &AppState, job: &RequestJob) -> Result<(), ApiError> {
    if job.state != FAILED {
        return Err(ApiError::conflict(
            "not_failed",
            "Only a failed request can be retried",
        ));
    }
    requests::queue_job(state, &job.id).await
}

// ── Administration ──────────────────────────────────────────────────────────

#[derive(Deserialize)]
pub struct AdminListQuery {
    #[serde(default)]
    pub state: Option<String>,
}

#[derive(FromRow)]
struct WatcherRow {
    job_id: String,
    username: String,
    display_name: Option<String>,
}

pub async fn admin_list_requests(
    State(state): State<AppState>,
    _admin: AdminUser,
    Query(query): Query<AdminListQuery>,
) -> Result<Json<Value>, ApiError> {
    let filter = query.state.filter(|value| !value.is_empty());
    let jobs: Vec<RequestJob> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {JOB_COLUMNS} FROM request_jobs j WHERE (?1 IS NULL OR j.state = ?1) \
         ORDER BY j.state = 'pending_approval' DESC, j.updated_at DESC, j.id LIMIT 500"
    )))
    .bind(&filter)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("liste demandes admin", error))?;
    let watchers: Vec<WatcherRow> = sqlx::query_as(
        "SELECT w.job_id, u.username, u.display_name FROM request_watchers w \
         JOIN users u ON u.id = w.user_id WHERE w.active = 1 ORDER BY w.requested_at",
    )
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("liste demandeurs", error))?;
    let counts: Vec<(String, i64)> =
        sqlx::query_as("SELECT state, COUNT(*) FROM request_jobs GROUP BY state")
            .fetch_all(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("comptage demandes", error))?;

    let views: Vec<RequestView> = jobs
        .into_iter()
        .map(|job| {
            let detail = job.error_detail.clone();
            let names = watchers
                .iter()
                .filter(|row| row.job_id == job.id)
                .map(|row| row.display_name.clone().unwrap_or(row.username.clone()))
                .collect();
            RequestView {
                error_detail: detail,
                requested_by: Some(names),
                ..RequestView::new(job)
            }
        })
        .collect();
    let counts: serde_json::Map<String, Value> = counts
        .into_iter()
        .map(|(state, count)| (state, json!(count)))
        .collect();
    Ok(Json(json!({ "requests": views, "counts": counts })))
}

pub async fn admin_request_action(
    State(state): State<AppState>,
    admin: AdminUser,
    Path((id, action)): Path<(String, String)>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let _guard = state.requests_lock.lock().await;
    let job = requests::find_job(&state, &id)
        .await?
        .ok_or_else(request_not_found)?;
    let admin_id = &admin.0.user.id;
    let audit_action = match action.as_str() {
        "approve" | "reject" if job.state != PENDING => {
            return Err(ApiError::conflict(
                "not_pending",
                "This request is not waiting for approval",
            ));
        }
        "approve" => {
            requests::queue_job(&state, &job.id).await?;
            sqlx::query("UPDATE request_jobs SET decided_by = ? WHERE id = ?")
                .bind(admin_id)
                .bind(&job.id)
                .execute(&state.db)
                .await
                .map_err(|error| ApiError::internal_from("validation demande", error))?;
            notifications::notify_request_watchers(
                &state.db,
                &job.id,
                "request_approved",
                &format!("Request approved: {}", job.title),
                job.artist.as_deref(),
                Some("/requests"),
                Some(&format!("request:{}:approved", job.id)),
                Some(json!({ "request_id": job.id, "state": REQUESTED })),
            )
            .await;
            "request.approve"
        }
        "reject" => {
            requests::close_job(&state, &job, REJECTED, Some(admin_id)).await?;
            "request.reject"
        }
        "retry" => {
            retry(&state, &job).await?;
            "request.retry"
        }
        "cancel" => match &*job.state {
            PROCESSING => return Err(already_downloading()),
            PENDING | REQUESTED | FAILED => {
                requests::close_job(&state, &job, CANCELLED, Some(admin_id)).await?;
                notifications::notify_request_watchers(
                    &state.db,
                    &job.id,
                    "request_cancelled",
                    &format!("Request cancelled: {}", job.title),
                    job.artist.as_deref(),
                    Some("/requests"),
                    None,
                    Some(json!({ "request_id": job.id, "state": CANCELLED })),
                )
                .await;
                "request.cancel"
            }
            _ => {
                return Err(ApiError::conflict(
                    "already_closed",
                    "This request is already closed",
                ));
            }
        },
        _ => {
            return Err(ApiError::new(
                StatusCode::NOT_FOUND,
                "not_found",
                "Route not found",
            ));
        }
    };
    audit::record(
        &state.db,
        Some(admin_id),
        audit_action,
        Some(&job.title),
        Some(json!({ "request_id": job.id, "mbid": job.external_id })),
        Some(&audit::client_ip(&headers)),
    )
    .await;
    Ok(Json(json!({ "ok": true })))
}

pub async fn admin_get_settings(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<Json<Value>, ApiError> {
    Ok(Json(json!({
        "settings": requests::load_settings(&state).await?,
        "admin_only_forced": state.config.requests_admin_only,
    })))
}

pub async fn admin_put_settings(
    State(state): State<AppState>,
    admin: AdminUser,
    headers: HeaderMap,
    payload: Result<Json<RequestSettings>, axum::extract::rejection::JsonRejection>,
) -> Result<Json<Value>, ApiError> {
    let Json(mut settings) = payload.map_err(json_error)?;
    settings.root_folder = settings
        .root_folder
        .map(|path| path.trim().to_string())
        .filter(|path| !path.is_empty());
    if settings
        .root_folder
        .as_ref()
        .is_some_and(|path| path.len() > 500 || path.chars().any(char::is_control))
    {
        return Err(ApiError::bad_request(
            "invalid_root_folder",
            "Invalid root folder",
        ));
    }
    requests::save_settings(&state, &settings).await?;
    audit::record(
        &state.db,
        Some(&admin.0.user.id),
        "request.settings",
        None,
        Some(json!(settings)),
        Some(&audit::client_ip(&headers)),
    )
    .await;
    admin_get_settings(State(state), admin).await
}

/// Test de connexion, avec les choix proposés dans les réglages.
pub async fn admin_lidarr_status(
    State(state): State<AppState>,
    _admin: AdminUser,
) -> Result<Json<Value>, ApiError> {
    let Some(client) = lidarr_client(&state) else {
        return Ok(Json(json!({ "configured": false, "ok": false })));
    };
    let result = tokio::try_join!(
        client.version(),
        client.quality_profiles(),
        client.metadata_profiles(),
        client.root_folders(),
        client.queue(),
    );
    Ok(Json(match result {
        Ok((version, quality_profiles, metadata_profiles, root_folders, queue)) => json!({
            "configured": true,
            "ok": true,
            "version": version,
            "quality_profiles": quality_profiles,
            "metadata_profiles": metadata_profiles,
            "root_folders": root_folders,
            "queue_count": queue.len(),
        }),
        Err(error) => {
            tracing::warn!(%error, "test de connexion Lidarr en échec");
            json!({ "configured": true, "ok": false, "error": error.to_string() })
        }
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mbid_must_be_a_uuid() {
        assert!(validate_mbid("48140466-CFF6-3222-bd55-63c27e43190d").is_ok());
        for bad in [
            "",
            "rg-1",
            "../../etc/passwd",
            "48140466-cff6-3222-bd55-63c27e43190",
        ] {
            assert!(validate_mbid(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn library_filters_are_not_sent_to_musicbrainz() {
        assert_eq!(
            remote_words("daft artist:punk format:flac is:liked year:>2000"),
            vec!["daft", "punk"]
        );
    }
}
