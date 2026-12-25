use axum::http::HeaderMap;
use serde_json::Value;
use sqlx::SqlitePool;

use crate::crypto::now_unix;

/// Extrait l'IP cliente depuis les en-têtes du reverse proxy (ou "local").
pub fn client_ip(headers: &HeaderMap) -> String {
    for name in ["x-forwarded-for", "x-real-ip"] {
        if let Some(value) = headers.get(name).and_then(|value| value.to_str().ok()) {
            let first = value.split(',').next().unwrap_or(value).trim();
            if !first.is_empty() {
                return first.chars().take(64).collect();
            }
        }
    }
    "local".to_string()
}

pub fn user_agent(headers: &HeaderMap) -> Option<String> {
    headers
        .get(axum::http::header::USER_AGENT)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.chars().take(255).collect())
}

/// Écrit une entrée d'audit sans jamais faire échouer la requête métier.
pub async fn record(
    db: &SqlitePool,
    actor_user_id: Option<&str>,
    action: &str,
    target: Option<&str>,
    details: Option<Value>,
    ip: Option<&str>,
) {
    let details_text = details.map(|value| value.to_string());
    let result = sqlx::query(
        "INSERT INTO audit_log (actor_user_id, action, target, details, ip, created_at) \
         VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(actor_user_id)
    .bind(action)
    .bind(target)
    .bind(details_text)
    .bind(ip)
    .bind(now_unix())
    .execute(db)
    .await;

    if let Err(error) = result {
        tracing::error!(%error, action, "échec de l'écriture du journal d'audit");
    }
}
