//! Demandes de musique : réglages, quotas et suivi Lidarr → Navidrome.
//!
//! Les routes ne font qu'écrire l'état voulu en base ; tout appel à Lidarr passe
//! par [`sync`], lancé en boucle par [`run_worker`]. Une demande survit ainsi à une
//! panne de Lidarr ou à un redémarrage du Core.

use std::{collections::HashMap, time::Duration};

use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use crate::{
    auth::User,
    crypto::now_unix,
    error::ApiError,
    integrations::{
        lidarr::{AddOptions, LidarrClient, LidarrError, QueueState, lidarr_client},
        subsonic_client,
    },
    search,
    state::AppState,
};

const SETTINGS_KEY: &str = "requests.settings";
const BUSY_INTERVAL: Duration = Duration::from_secs(10);
const IDLE_INTERVAL: Duration = Duration::from_secs(60);
/// Une recherche restée sans résultat au-delà de ce délai n'est plus suivie de près.
const RECENT_SECS: i64 = 3600;
/// Délai entre deux demandes de scan Navidrome tant que l'album n'apparaît pas.
const RESCAN_SECS: i64 = 120;
/// Au-delà, l'album est considéré disponible même si son nom local diffère de MusicBrainz.
const MATCH_GRACE_SECS: i64 = 15 * 60;

pub const PENDING: &str = "pending_approval";
pub const REQUESTED: &str = "requested";
pub const PROCESSING: &str = "processing";
pub const AVAILABLE: &str = "available";
pub const FAILED: &str = "failed";
pub const REJECTED: &str = "rejected";
pub const CANCELLED: &str = "cancelled";

/// États pendant lesquels une demande occupe une place du quota « en cours ».
pub fn is_active(state: &str) -> bool {
    matches!(state, PENDING | REQUESTED | PROCESSING)
}

/// États après lesquels le même album peut être redemandé.
pub fn is_closed(state: &str) -> bool {
    matches!(state, REJECTED | CANCELLED)
}

// ── Réglages ────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QuotaPeriod {
    /// Demandes en cours en même temps.
    Active,
    Day,
    Week,
}

impl QuotaPeriod {
    fn window_secs(self) -> Option<i64> {
        match self {
            Self::Active => None,
            Self::Day => Some(24 * 3600),
            Self::Week => Some(7 * 24 * 3600),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct RequestSettings {
    pub admin_only: bool,
    pub require_approval: bool,
    pub quota_period: QuotaPeriod,
    /// Sans valeur, le premier profil et le premier dossier de Lidarr sont utilisés.
    pub quality_profile_id: Option<i64>,
    pub metadata_profile_id: Option<i64>,
    pub root_folder: Option<String>,
}

impl Default for RequestSettings {
    fn default() -> Self {
        Self {
            admin_only: false,
            require_approval: false,
            quota_period: QuotaPeriod::Active,
            quality_profile_id: None,
            metadata_profile_id: None,
            root_folder: None,
        }
    }
}

pub async fn load_settings(state: &AppState) -> Result<RequestSettings, ApiError> {
    let raw: Option<String> = sqlx::query_scalar("SELECT value FROM app_meta WHERE key = ?")
        .bind(SETTINGS_KEY)
        .fetch_optional(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("lecture réglages demandes", error))?;
    let mut settings: RequestSettings = match raw {
        Some(raw) => serde_json::from_str(&raw)
            .map_err(|error| ApiError::internal_from("décodage réglages demandes", error))?,
        None => RequestSettings::default(),
    };
    // La variable d'environnement est un plancher : l'interface ne peut pas la lever.
    settings.admin_only |= state.config.requests_admin_only;
    Ok(settings)
}

pub async fn save_settings(state: &AppState, settings: &RequestSettings) -> Result<(), ApiError> {
    let raw = serde_json::to_string(settings)
        .map_err(|error| ApiError::internal_from("encodage réglages demandes", error))?;
    sqlx::query(
        "INSERT INTO app_meta (key, value, updated_at) VALUES (?, ?, ?) \
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
    .bind(SETTINGS_KEY)
    .bind(raw)
    .bind(now_unix())
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("écriture réglages demandes", error))?;
    Ok(())
}

// ── Quota ───────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
pub struct QuotaStatus {
    /// `null` : pas de limite.
    pub limit: Option<i64>,
    pub used: i64,
    pub period: QuotaPeriod,
}

impl QuotaStatus {
    pub fn is_exhausted(&self) -> bool {
        self.limit.is_some_and(|limit| self.used >= limit)
    }
}

pub async fn quota_status(
    state: &AppState,
    user: &User,
    settings: &RequestSettings,
) -> Result<QuotaStatus, ApiError> {
    let used: i64 =
        match settings.quota_period.window_secs() {
            Some(window) => {
                sqlx::query_scalar(
                    "SELECT COUNT(*) FROM request_watchers WHERE user_id = ? AND requested_at > ?",
                )
                .bind(&user.id)
                .bind(now_unix() - window)
                .fetch_one(&state.db)
                .await
            }
            None => sqlx::query_scalar(
                "SELECT COUNT(*) FROM request_watchers w JOIN request_jobs j ON j.id = w.job_id \
                 WHERE w.user_id = ? AND w.active = 1 \
                   AND j.state IN ('pending_approval', 'requested', 'processing')",
            )
            .bind(&user.id)
            .fetch_one(&state.db)
            .await,
        }
        .map_err(|error| ApiError::internal_from("calcul quota demandes", error))?;
    Ok(QuotaStatus {
        limit: user.request_quota,
        used,
        period: settings.quota_period,
    })
}

// ── Demandes ────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, FromRow)]
pub struct RequestJob {
    pub id: String,
    pub external_id: String,
    pub title: String,
    pub artist: Option<String>,
    pub year: Option<i64>,
    pub release_type: Option<String>,
    pub state: String,
    pub error_code: Option<String>,
    pub error_detail: Option<String>,
    pub progress: Option<i64>,
    pub lidarr_album_id: Option<i64>,
    pub lidarr_managed: bool,
    pub imported_at: Option<i64>,
    pub scan_at: Option<i64>,
    pub album_id: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

pub const JOB_COLUMNS: &str = "j.id, j.external_id, j.title, j.artist, j.year, j.release_type, \
     j.state, j.error_code, j.error_detail, j.progress, j.lidarr_album_id, j.lidarr_managed, \
     j.imported_at, j.scan_at, j.album_id, j.created_at, j.updated_at";

pub async fn find_job(state: &AppState, id: &str) -> Result<Option<RequestJob>, ApiError> {
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {JOB_COLUMNS} FROM request_jobs j WHERE j.id = ?"
    )))
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture demande", error))
}

pub async fn find_job_by_mbid(
    state: &AppState,
    mbid: &str,
) -> Result<Option<RequestJob>, ApiError> {
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {JOB_COLUMNS} FROM request_jobs j \
         WHERE j.kind = 'music_album' AND j.external_id = ?"
    )))
    .bind(mbid)
    .fetch_optional(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture demande par MBID", error))
}

/// État des demandes en cours ou abouties, par MBID. L'appelant a déjà cherché ces albums
/// dans la bibliothèque : un album livré puis supprimé (`album_id` connu) redevient demandable.
pub async fn states_by_mbid(state: &AppState) -> Result<HashMap<String, String>, ApiError> {
    let rows: Vec<(String, String)> = sqlx::query_as(
        "SELECT external_id, state FROM request_jobs \
         WHERE kind = 'music_album' AND state NOT IN ('rejected', 'cancelled') \
           AND NOT (state = 'available' AND album_id IS NOT NULL)",
    )
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture états demandes", error))?;
    Ok(rows.into_iter().collect())
}

/// Remet une demande dans la file d'envoi vers Lidarr.
pub async fn queue_job(state: &AppState, job_id: &str) -> Result<(), ApiError> {
    sqlx::query(
        "UPDATE request_jobs SET state = 'requested', error_code = NULL, error_detail = NULL, \
           progress = NULL, lidarr_album_id = NULL, imported_at = NULL, scan_at = NULL, \
           album_id = NULL, updated_at = ? WHERE id = ?",
    )
    .bind(now_unix())
    .bind(job_id)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("mise en file demande", error))?;
    state.requests_wake.notify_one();
    Ok(())
}

pub async fn close_job(
    state: &AppState,
    job: &RequestJob,
    new_state: &str,
    decided_by: Option<&str>,
) -> Result<(), ApiError> {
    sqlx::query(
        "UPDATE request_jobs SET state = ?, error_code = NULL, error_detail = NULL, \
           progress = NULL, decided_by = COALESCE(?, decided_by), updated_at = ? WHERE id = ?",
    )
    .bind(new_state)
    .bind(decided_by)
    .bind(now_unix())
    .bind(&job.id)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("clôture demande", error))?;

    if new_state == REJECTED && job.state != new_state {
        crate::notifications::notify_request_watchers(
            &state.db,
            &job.id,
            "request_rejected",
            &format!("Request declined: {}", job.title),
            job.artist.as_deref(),
            Some("/requests"),
            None,
            Some(serde_json::json!({ "request_id": job.id, "state": new_state })),
        )
        .await;
    }

    // On ne touche qu'à une surveillance activée par 7MI, jamais à celles de l'admin Lidarr.
    if job.lidarr_managed
        && let Some(album_id) = job.lidarr_album_id
        && let Some(client) = lidarr_client(state)
        && let Err(error) = client.set_monitored(album_id, false).await
    {
        tracing::warn!(%error, job = %job.id, "arrêt de la surveillance Lidarr impossible");
    }
    Ok(())
}

// ── Correspondance avec la bibliothèque ─────────────────────────────────────

/// Minuscules, sans ponctuation ni espaces. Un titre fait uniquement de symboles est gardé tel quel.
pub fn normalize(value: &str) -> String {
    let normalized: String = value
        .chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect();
    if normalized.is_empty() {
        value.trim().to_lowercase()
    } else {
        normalized
    }
}

/// Le nom complet et chacun des artistes crédités : « Jay-Z & Linkin Park » doit être
/// retrouvé sous « Jay-Z », sans que « Queen » corresponde à « Queensrÿche ».
fn artist_names(value: &str) -> Vec<String> {
    let lower = value.to_lowercase();
    let mut names = vec![normalize(&lower)];
    let mut rest = lower;
    for separator in [
        " featuring ",
        " feat. ",
        " feat ",
        " ft. ",
        " & ",
        " and ",
        " x ",
        ", ",
        "; ",
        " / ",
    ] {
        rest = rest.replace(separator, "\u{0}");
    }
    names.extend(rest.split('\u{0}').map(normalize));
    names.retain(|name| !name.is_empty());
    names.dedup();
    names
}

/// Albums locaux par titre normalisé : `(artistes normalisés, identifiant Navidrome)`.
#[derive(Default)]
pub struct LocalAlbums(HashMap<String, Vec<(Vec<String>, String)>>);

impl LocalAlbums {
    pub fn insert(&mut self, title: &str, artist: Option<&str>, id: &str) {
        self.0
            .entry(normalize(title))
            .or_default()
            .push((artist_names(artist.unwrap_or_default()), id.to_string()));
    }

    pub fn find(&self, title: &str, artist: &str) -> Option<&str> {
        let wanted = artist_names(artist);
        self.0
            .get(&normalize(title))?
            .iter()
            .find(|(local, _)| local.iter().any(|name| wanted.contains(name)))
            .map(|(_, id)| id.as_str())
    }
}

pub async fn indexed_albums(state: &AppState) -> Result<LocalAlbums, ApiError> {
    let rows: Vec<(String, Option<String>, String)> =
        sqlx::query_as("SELECT title, artist, ref_id FROM search_items WHERE kind = 'album'")
            .fetch_all(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("lecture albums indexés", error))?;
    let mut albums = LocalAlbums::default();
    for (title, artist, id) in rows {
        albums.insert(&title, artist.as_deref(), &id);
    }
    Ok(albums)
}

/// Interroge directement Navidrome : l'index local ne connaît pas encore un album neuf.
pub async fn find_in_navidrome(
    state: &AppState,
    title: &str,
    artist: &str,
) -> Result<Option<String>, ApiError> {
    let client = subsonic_client(state).await?;
    let results = client.search3(title, 0, 50, 0).await?;
    let mut albums = LocalAlbums::default();
    for album in results.albums {
        albums.insert(&album.name, album.artist.as_deref(), &album.id);
    }
    Ok(albums.find(title, artist).map(str::to_string))
}

// ── Suivi ───────────────────────────────────────────────────────────────────

/// Boucle de suivi, à lancer une seule fois au démarrage du Core.
pub async fn run_worker(state: AppState) {
    loop {
        let busy = match sync(&state).await {
            Ok(moving) => moving > 0,
            Err(error) => {
                tracing::warn!(code = error.code, "suivi des demandes interrompu");
                true
            }
        };
        let interval = if busy { BUSY_INTERVAL } else { IDLE_INTERVAL };
        tokio::select! {
            () = tokio::time::sleep(interval) => {}
            () = state.requests_wake.notified() => {}
        }
    }
}

/// Un passage de suivi. Retourne le nombre de demandes à suivre de près.
pub async fn sync(state: &AppState) -> Result<usize, ApiError> {
    // Les échecs déjà connus de Lidarr restent suivis : un admin peut les débloquer là-bas.
    let jobs: Vec<RequestJob> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {JOB_COLUMNS} FROM request_jobs j \
         WHERE j.state IN ('requested', 'processing') \
            OR (j.state = 'failed' AND j.lidarr_album_id IS NOT NULL) \
         ORDER BY j.created_at"
    )))
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture demandes à suivre", error))?;
    if jobs.is_empty() {
        return Ok(0);
    }
    let Some(client) = lidarr_client(state) else {
        return Ok(0);
    };

    let queue = match client.queue().await {
        Ok(queue) => queue,
        Err(error) => {
            for job in &jobs {
                note_transient(state, job, &error).await?;
            }
            return Ok(0);
        }
    };

    let mut moving = 0;
    for job in &jobs {
        let result = match job.lidarr_album_id {
            None => send_to_lidarr(state, &client, job).await,
            Some(album_id) => track(state, &client, &queue, job, album_id).await,
        };
        match result {
            Ok(()) => {}
            Err(SyncError::Api(error)) => return Err(error),
            Err(SyncError::Lidarr(error)) if error.is_transient() => {
                note_transient(state, job, &error).await?;
            }
            Err(SyncError::Lidarr(error)) => {
                fail(state, job, "lidarr_rejected", &error.to_string()).await?;
            }
        }
        if job.state == PROCESSING
            || (job.state == REQUESTED && now_unix() - job.updated_at < RECENT_SECS)
        {
            moving += 1;
        }
    }
    Ok(moving)
}

enum SyncError {
    Api(ApiError),
    Lidarr(LidarrError),
}

impl From<ApiError> for SyncError {
    fn from(error: ApiError) -> Self {
        Self::Api(error)
    }
}

impl From<LidarrError> for SyncError {
    fn from(error: LidarrError) -> Self {
        Self::Lidarr(error)
    }
}

async fn send_to_lidarr(
    state: &AppState,
    client: &LidarrClient,
    job: &RequestJob,
) -> Result<(), SyncError> {
    if let Some(album) = client.find_album(&job.external_id).await? {
        if !album.is_complete() {
            if !album.monitored {
                client.set_monitored(album.id, true).await?;
            }
            client.search_album(album.id).await?;
        }
        return Ok(link_to_lidarr(state, job, album.id, !album.monitored).await?);
    }

    let Some(lookup) = client.lookup_album(&job.external_id).await? else {
        return Ok(fail(state, job, "lidarr_not_found", "").await?);
    };
    let Some(options) = add_options(state, client).await? else {
        return Ok(fail(state, job, "lidarr_misconfigured", "").await?);
    };
    let album = client.add_album(&job.external_id, lookup, &options).await?;
    Ok(link_to_lidarr(state, job, album.id, true).await?)
}

/// Réglages choisis dans l'administration, sinon les premiers proposés par Lidarr.
async fn add_options(
    state: &AppState,
    client: &LidarrClient,
) -> Result<Option<AddOptions>, SyncError> {
    let settings = load_settings(state).await?;
    let quality_profile_id = match settings.quality_profile_id {
        Some(id) => Some(id),
        None => client.quality_profiles().await?.first().map(|item| item.id),
    };
    // « None » est un profil technique de Lidarr qui n'accepte aucune sortie.
    let metadata_profile_id = match settings.metadata_profile_id {
        Some(id) => Some(id),
        None => client
            .metadata_profiles()
            .await?
            .iter()
            .find(|item| item.name != "None")
            .map(|item| item.id),
    };
    let root_folder = match settings.root_folder {
        Some(path) => Some(path),
        None => client
            .root_folders()
            .await?
            .into_iter()
            .find(|folder| folder.accessible)
            .map(|folder| folder.path),
    };
    Ok(
        match (quality_profile_id, metadata_profile_id, root_folder) {
            (Some(quality_profile_id), Some(metadata_profile_id), Some(root_folder)) => {
                Some(AddOptions {
                    quality_profile_id,
                    metadata_profile_id,
                    root_folder,
                })
            }
            _ => None,
        },
    )
}

async fn link_to_lidarr(
    state: &AppState,
    job: &RequestJob,
    album_id: i64,
    managed: bool,
) -> Result<(), ApiError> {
    let updated = sqlx::query(
        "UPDATE request_jobs SET lidarr_album_id = ?, lidarr_managed = MAX(lidarr_managed, ?), \
           error_code = NULL, error_detail = NULL, updated_at = ? \
         WHERE id = ? AND state = 'requested'",
    )
    .bind(album_id)
    .bind(managed)
    .bind(now_unix())
    .bind(&job.id)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("liaison demande Lidarr", error))?;

    // Demande annulée pendant l'ajout, qui peut durer plusieurs secondes.
    if updated.rows_affected() == 0
        && managed
        && let Some(client) = lidarr_client(state)
        && let Err(error) = client.set_monitored(album_id, false).await
    {
        tracing::warn!(%error, job = %job.id, "arrêt de la surveillance Lidarr impossible");
    }
    Ok(())
}

async fn track(
    state: &AppState,
    client: &LidarrClient,
    queue: &HashMap<i64, QueueState>,
    job: &RequestJob,
    album_id: i64,
) -> Result<(), SyncError> {
    let Some(album) = client.album(album_id).await? else {
        return Ok(fail(state, job, "removed_from_lidarr", "").await?);
    };
    if album.is_complete() {
        return Ok(finish_import(state, job).await?);
    }
    match queue.get(&album_id) {
        Some(QueueState::Downloading { progress }) => {
            update_state(state, job, PROCESSING, Some(*progress), None, None).await?;
        }
        Some(QueueState::Failed { message }) => {
            fail(state, job, "download_failed", message).await?;
        }
        Some(QueueState::Blocked { message }) => {
            fail(state, job, "import_blocked", message).await?;
        }
        // Plus rien dans la file : Lidarr continue de chercher tant que l'album est surveillé.
        None => update_state(state, job, REQUESTED, None, None, None).await?,
    }
    Ok(())
}

/// Lidarr a rangé les fichiers : reste à attendre que Navidrome les voie.
async fn finish_import(state: &AppState, job: &RequestJob) -> Result<(), ApiError> {
    let now = now_unix();
    let imported_at = job.imported_at.unwrap_or(now);
    let artist = job.artist.as_deref().unwrap_or_default();
    let found = match find_in_navidrome(state, &job.title, artist).await {
        Ok(found) => found,
        Err(error) => {
            tracing::debug!(code = error.code, "Navidrome indisponible pour une demande");
            None
        }
    };

    if found.is_some() || now - imported_at >= MATCH_GRACE_SECS {
        let updated = sqlx::query(
            "UPDATE request_jobs SET state = 'available', album_id = ?, progress = NULL, \
               error_code = NULL, error_detail = NULL, imported_at = ?, updated_at = ? \
             WHERE id = ? AND state NOT IN ('cancelled', 'rejected')",
        )
        .bind(&found)
        .bind(imported_at)
        .bind(now)
        .bind(&job.id)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("demande disponible", error))?;
        if updated.rows_affected() > 0 && job.state != AVAILABLE {
            let link = found
                .as_ref()
                .map(|album_id| format!("/albums/{album_id}"))
                .unwrap_or_else(|| "/requests".to_string());
            crate::notifications::notify_request_watchers(
                &state.db,
                &job.id,
                "request_available",
                &format!("Available in your library: {}", job.title),
                job.artist.as_deref(),
                Some(&link),
                None,
                Some(serde_json::json!({
                    "request_id": job.id,
                    "state": AVAILABLE,
                    "album_id": found,
                })),
            )
            .await;
        }
        if let Some(album_id) = found
            && let Err(error) = search::index_album(state, &album_id).await
        {
            tracing::warn!(
                code = error.code,
                "ajout de l'album demandé à l'index impossible"
            );
        }
        return Ok(());
    }

    let mut scan_at = job.scan_at;
    if scan_at.is_none_or(|last| now - last >= RESCAN_SECS)
        && let Ok(client) = subsonic_client(state).await
    {
        // Sans droits admin Navidrome, le scan est refusé : son propre planning prend le relais.
        if let Err(error) = client.start_scan().await {
            tracing::debug!(%error, "scan Navidrome refusé");
        }
        scan_at = Some(now);
    }
    sqlx::query(
        "UPDATE request_jobs SET state = 'processing', progress = 100, error_code = NULL, \
           error_detail = NULL, imported_at = ?, scan_at = ?, \
           updated_at = CASE WHEN state = 'processing' THEN updated_at ELSE ? END \
         WHERE id = ? AND state NOT IN ('cancelled', 'rejected')",
    )
    .bind(imported_at)
    .bind(scan_at)
    .bind(now)
    .bind(&job.id)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("import demande", error))?;
    Ok(())
}

async fn fail(
    state: &AppState,
    job: &RequestJob,
    code: &str,
    detail: &str,
) -> Result<(), ApiError> {
    update_state(state, job, FAILED, None, Some(code), Some(detail)).await
}

/// Panne passagère : l'état ne change pas, seule la raison de l'attente est notée.
async fn note_transient(
    state: &AppState,
    job: &RequestJob,
    error: &LidarrError,
) -> Result<(), ApiError> {
    tracing::warn!(%error, job = %job.id, "Lidarr indisponible, demande retentée plus tard");
    // Un échec garde sa vraie raison.
    if !is_active(&job.state) {
        return Ok(());
    }
    update_state(
        state,
        job,
        &job.state,
        job.progress,
        Some("lidarr_unreachable"),
        Some(&error.to_string()),
    )
    .await
}

async fn update_state(
    state: &AppState,
    job: &RequestJob,
    new_state: &str,
    progress: Option<i64>,
    error_code: Option<&str>,
    error_detail: Option<&str>,
) -> Result<(), ApiError> {
    let detail = error_detail.filter(|value| !value.is_empty());
    if job.state == new_state
        && job.progress == progress
        && job.error_code.as_deref() == error_code
        && job.error_detail.as_deref() == detail
    {
        return Ok(());
    }
    // L'état lu au début du passage doit être encore vrai : une annulation, un refus ou une
    // relance arrivés entre-temps gagnent.
    let updated = sqlx::query(
        "UPDATE request_jobs SET state = ?, progress = ?, error_code = ?, error_detail = ?, \
           updated_at = ? WHERE id = ? AND state = ?",
    )
    .bind(new_state)
    .bind(progress)
    .bind(error_code)
    .bind(detail)
    .bind(now_unix())
    .bind(&job.id)
    .bind(&job.state)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("mise à jour demande", error))?;

    if updated.rows_affected() > 0 && job.state != new_state {
        match new_state {
            PROCESSING => {
                crate::notifications::notify_request_watchers(
                    &state.db,
                    &job.id,
                    "request_processing",
                    &format!("Downloading: {}", job.title),
                    job.artist.as_deref(),
                    Some("/requests"),
                    Some(&format!("request:{}:processing", job.id)),
                    Some(serde_json::json!({ "request_id": job.id, "state": PROCESSING })),
                )
                .await;
            }
            FAILED => {
                crate::notifications::notify_request_watchers(
                    &state.db,
                    &job.id,
                    "request_failed",
                    &format!("Request failed: {}", job.title),
                    Some(error_code.unwrap_or("The request failed")),
                    Some("/requests"),
                    None,
                    Some(serde_json::json!({
                        "request_id": job.id,
                        "state": FAILED,
                        "error_code": error_code,
                    })),
                )
                .await;
            }
            _ => {}
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_albums_match_despite_punctuation_and_featured_artists() {
        let mut albums = LocalAlbums::default();
        albums.insert("TRON: Legacy", Some("Daft Punk"), "a1");
        albums.insert("Collision Course", Some("Jay-Z & Linkin Park"), "a2");
        albums.insert("Greatest Hits", Some("Queen"), "a3");
        assert_eq!(albums.find("Tron Legacy", "Daft Punk"), Some("a1"));
        assert_eq!(albums.find("Collision Course", "Jay-Z"), Some("a2"));
        assert_eq!(albums.find("Greatest Hits", "ABBA"), None);
        assert_eq!(albums.find("Greatest Hits", "Queensrÿche"), None);
    }

    #[test]
    fn symbol_only_titles_stay_distinct() {
        let mut albums = LocalAlbums::default();
        albums.insert("÷", Some("Ed Sheeran"), "divide");
        assert_eq!(albums.find("÷", "Ed Sheeran"), Some("divide"));
        assert_eq!(albums.find("×", "Ed Sheeran"), None);
    }
}
