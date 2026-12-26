//! Notifications in-app : demandes de musique, imports et sorties d'artistes suivis.
//!
//! Chaque notification appartient à un `user_id` ; les écritures sont best-effort
//! (une notification ne doit jamais faire échouer l'action métier).

use std::time::Duration;

use serde_json::Value;
use sqlx::SqlitePool;

use crate::{
    crypto::{new_id, now_unix},
    error::ApiError,
    integrations::metadata::metadata_client,
    state::AppState,
};

/// Crée une notification (éventuellement dédupliquée) pour un utilisateur.
#[allow(clippy::too_many_arguments)]
pub async fn create(
    db: &SqlitePool,
    user_id: &str,
    kind: &str,
    title: &str,
    body: Option<&str>,
    link: Option<&str>,
    dedupe_key: Option<&str>,
    data: Option<Value>,
) {
    let data_text = data.map(|value| value.to_string());
    let result = sqlx::query(
        "INSERT OR IGNORE INTO notifications \
         (id, user_id, kind, title, body, link, data, dedupe_key, read_at, created_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)",
    )
    .bind(new_id())
    .bind(user_id)
    .bind(kind)
    .bind(title.chars().take(200).collect::<String>())
    .bind(body.map(|value| value.chars().take(500).collect::<String>()))
    .bind(link)
    .bind(data_text)
    .bind(dedupe_key)
    .bind(now_unix())
    .execute(db)
    .await;

    if let Err(error) = result {
        tracing::error!(%error, kind, "échec de création d'une notification");
    }
}

/// Adresse chaque admin actif.
#[allow(clippy::too_many_arguments)]
pub async fn notify_admins(
    db: &SqlitePool,
    kind: &str,
    title: &str,
    body: Option<&str>,
    link: Option<&str>,
    dedupe_key: Option<&str>,
    data: Option<Value>,
) {
    let admins: Result<Vec<(String,)>, sqlx::Error> =
        sqlx::query_as("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")
            .fetch_all(db)
            .await;
    match admins {
        Ok(admins) => {
            for (user_id,) in admins {
                create(
                    db,
                    &user_id,
                    kind,
                    title,
                    body,
                    link,
                    dedupe_key,
                    data.clone(),
                )
                .await;
            }
        }
        Err(error) => tracing::error!(%error, "lecture des admins pour notification"),
    }
}

/// Adresse tous les demandeurs actifs d'une demande.
#[allow(clippy::too_many_arguments)]
pub async fn notify_request_watchers(
    db: &SqlitePool,
    job_id: &str,
    kind: &str,
    title: &str,
    body: Option<&str>,
    link: Option<&str>,
    dedupe_key: Option<&str>,
    data: Option<Value>,
) {
    let watchers: Result<Vec<(String,)>, sqlx::Error> =
        sqlx::query_as("SELECT user_id FROM request_watchers WHERE job_id = ? AND active = 1")
            .bind(job_id)
            .fetch_all(db)
            .await;
    match watchers {
        Ok(watchers) => {
            for (user_id,) in watchers {
                create(
                    db,
                    &user_id,
                    kind,
                    title,
                    body,
                    link,
                    dedupe_key,
                    data.clone(),
                )
                .await;
            }
        }
        Err(error) => tracing::error!(%error, job_id, "lecture des demandeurs pour notification"),
    }
}

/// Vérifie les sorties récentes des artistes suivis et crée les notifications manquantes.
/// Retourne le nombre de notifications créées (hors doublons déjà présents).
pub async fn check_followed_releases(state: &AppState) -> Result<usize, ApiError> {
    let cutoff: String = sqlx::query_scalar("SELECT date('now', '-30 days')")
        .fetch_one(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("calcul date sorties récentes", error))?;
    let follows: Vec<(String, String, String, String)> = sqlx::query_as(
        "SELECT user_id, artist_name, mbid, artist_id FROM followed_artists \
         WHERE mbid IS NOT NULL AND TRIM(mbid) != ''",
    )
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture artistes suivis notifications", error))?;

    let mut created = 0usize;
    let mut cache: std::collections::HashMap<
        String,
        Vec<crate::integrations::musicbrainz::MbReleaseGroup>,
    > = std::collections::HashMap::new();
    let metadata = metadata_client(state);
    for (user_id, artist_name, mbid, artist_id) in follows {
        let groups = if let Some(groups) = cache.get(&mbid) {
            groups.clone()
        } else {
            let groups = match metadata.artist_release_groups(&mbid, false).await {
                Ok(groups) => groups,
                Err(error) => {
                    tracing::debug!(%error, %mbid, "sorties MusicBrainz indisponibles pour notification");
                    continue;
                }
            };
            cache.insert(mbid.clone(), groups.clone());
            groups
        };
        for group in groups {
            let Some(date) = group.first_release_date.as_deref() else {
                continue;
            };
            // Format YYYY-MM-DD : la comparaison lexicographique suit l'ordre chronologique.
            if date.len() < 10 || date.get(..10).unwrap_or(date) < cutoff.as_str() {
                continue;
            }
            let dedupe_key = format!("release:{}:{user_id}", group.id);
            let title = format!("New release: {}", group.title);
            let kind_label = group.primary_type.as_deref().unwrap_or("Release");
            let body = format!("{artist_name} · {kind_label} · {date}");
            let result = sqlx::query(
                "INSERT OR IGNORE INTO notifications \
                 (id, user_id, kind, title, body, link, data, dedupe_key, read_at, created_at) \
                 VALUES (?, ?, 'release', ?, ?, '/', ?, ?, NULL, ?)",
            )
            .bind(new_id())
            .bind(&user_id)
            .bind(title.chars().take(200).collect::<String>())
            .bind(body)
            .bind(
                serde_json::json!({
                    "artist_id": artist_id,
                    "artist_name": artist_name,
                    "mbid": group.id,
                    "release_type": group.primary_type,
                    "release_date": date,
                })
                .to_string(),
            )
            .bind(&dedupe_key)
            .bind(now_unix())
            .execute(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("notification sortie artiste", error))?;
            created += result.rows_affected() as usize;
        }
    }
    Ok(created)
}

/// Boucle périodique des sorties d'artistes suivis.
pub async fn run_worker(state: AppState) {
    tokio::time::sleep(Duration::from_secs(20)).await;
    loop {
        if let Err(error) = check_followed_releases(&state).await {
            tracing::warn!(
                code = error.code,
                "vérification des sorties suivies interrompue"
            );
        }
        tokio::time::sleep(Duration::from_secs(6 * 3600)).await;
    }
}
