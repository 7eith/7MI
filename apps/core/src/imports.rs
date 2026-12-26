//! Pipeline d'import : boîte de réception (upload admin + dossier surveillé),
//! vérification des fichiers, beets optionnel puis déplacement atomique dans `MUSIC_DIR`.

use std::{
    path::{Path, PathBuf},
    time::Duration,
};

use serde::Serialize;
use sqlx::FromRow;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::{
    audit,
    crypto::{new_id, now_unix},
    error::ApiError,
    integrations::subsonic_client,
    notifications,
    state::AppState,
};

pub const QUEUED: &str = "queued";
pub const PROCESSING: &str = "processing";
pub const COMPLETED: &str = "completed";
pub const FAILED: &str = "failed";

const BEETS_TIMEOUT: Duration = Duration::from_secs(600);
const WORKER_INTERVAL: Duration = Duration::from_secs(15);

pub const AUDIO_EXTENSIONS: &[&str] = &[
    "flac", "mp3", "m4a", "mp4", "ogg", "oga", "opus", "wav", "aiff", "aif", "aac", "wma", "mka",
];

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct ImportJob {
    pub id: String,
    pub user_id: Option<String>,
    pub filename: String,
    pub source_path: String,
    pub kind: String,
    pub size_bytes: i64,
    pub state: String,
    pub error: Option<String>,
    pub dest_path: Option<String>,
    pub beets: bool,
    pub created_at: i64,
    pub started_at: Option<i64>,
    pub finished_at: Option<i64>,
    pub updated_at: i64,
}

pub const JOB_COLUMNS: &str = "j.id, j.user_id, j.filename, j.source_path, j.kind, j.size_bytes, \
    j.state, j.error, j.dest_path, j.beets, j.created_at, j.started_at, j.finished_at, j.updated_at";

pub fn audio_extension(filename: &str) -> Option<String> {
    let extension = Path::new(filename)
        .extension()?
        .to_str()?
        .to_ascii_lowercase();
    AUDIO_EXTENSIONS
        .contains(&extension.as_str())
        .then_some(extension)
}

pub fn sanitize_filename(raw: &str) -> Result<String, ApiError> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.len() > 200
        || trimmed.contains("..")
        || trimmed.chars().any(|c| {
            c.is_control() || matches!(c, '/' | '\\' | ':' | '"' | '<' | '>' | '|' | '?' | '*')
        })
    {
        return Err(ApiError::bad_request(
            "invalid_filename",
            "Invalid filename",
        ));
    }
    if audio_extension(trimmed).is_none() {
        return Err(ApiError::bad_request(
            "unsupported_audio_format",
            "Unsupported audio format",
        ));
    }
    Ok(trimmed.to_string())
}

/// Vérifie les premiers octets du fichier selon son extension.
pub fn has_valid_signature(extension: &str, header: &[u8]) -> bool {
    match extension {
        "flac" => header.starts_with(b"fLaC"),
        "mp3" => {
            header.starts_with(b"ID3")
                || (header.len() >= 2 && header[0] == 0xFF && header[1] & 0xE0 == 0xE0)
        }
        "m4a" | "mp4" => header.len() >= 8 && &header[4..8] == b"ftyp",
        "ogg" | "oga" | "opus" => header.starts_with(b"OggS"),
        "wav" => header.starts_with(b"RIFF"),
        "aiff" | "aif" => header.starts_with(b"FORM"),
        "aac" => {
            header.starts_with(b"ID3")
                || (header.len() >= 2 && header[0] == 0xFF && header[1] & 0xF6 == 0xF0)
        }
        "wma" => header.starts_with(&[0x30, 0x26, 0xB2, 0x75, 0x8E, 0x66, 0xCF, 0x11]),
        "mka" => header.starts_with(&[0x1A, 0x45, 0xDF, 0xA3]),
        _ => false,
    }
}

pub async fn find_job(state: &AppState, id: &str) -> Result<Option<ImportJob>, ApiError> {
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {JOB_COLUMNS} FROM import_jobs j WHERE j.id = ?"
    )))
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture import", error))
}

pub async fn list_jobs(state: &AppState) -> Result<Vec<ImportJob>, ApiError> {
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {JOB_COLUMNS} FROM import_jobs j ORDER BY j.created_at DESC, j.id DESC LIMIT 200"
    )))
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("liste imports", error))
}

#[allow(clippy::too_many_arguments)]
pub async fn enqueue(
    state: &AppState,
    user_id: Option<&str>,
    filename: &str,
    source_path: &str,
    kind: &str,
    size_bytes: i64,
) -> Result<ImportJob, ApiError> {
    let id = new_id();
    let now = now_unix();
    sqlx::query(
        "INSERT INTO import_jobs \
         (id, user_id, filename, source_path, kind, size_bytes, state, beets, created_at, updated_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)",
    )
    .bind(&id)
    .bind(user_id)
    .bind(filename)
    .bind(source_path)
    .bind(kind)
    .bind(size_bytes)
    .bind(QUEUED)
    .bind(now)
    .bind(now)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("création import", error))?;
    state.imports_wake.notify_one();
    find_job(state, &id).await?.ok_or_else(ApiError::internal)
}

fn absolute_path(path: &Path) -> PathBuf {
    std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf())
}

/// Scanne `STAGING_DIR/inbox` et met en file les nouveaux fichiers audio.
pub async fn scan_watch_folder(state: &AppState) -> Result<usize, ApiError> {
    let inbox = absolute_path(&state.config.staging_dir).join("inbox");
    tokio::fs::create_dir_all(&inbox)
        .await
        .map_err(|error| ApiError::internal_from("création dossier inbox", error))?;
    let mut dir = tokio::fs::read_dir(&inbox)
        .await
        .map_err(|error| ApiError::internal_from("lecture dossier inbox", error))?;
    let mut queued = 0usize;
    while let Some(entry) = dir
        .next_entry()
        .await
        .map_err(|error| ApiError::internal_from("parcours dossier inbox", error))?
    {
        let path = entry.path();
        let Ok(metadata) = entry.metadata().await else {
            continue;
        };
        if !metadata.is_file() {
            continue;
        }
        let filename = entry.file_name().to_string_lossy().to_string();
        if filename.starts_with('.') || sanitize_filename(&filename).is_err() {
            continue;
        }
        let source_path = path.to_string_lossy().to_string();
        let existing: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM import_jobs \
             WHERE source_path = ? AND state IN ('queued', 'processing', 'failed')",
        )
        .bind(&source_path)
        .fetch_one(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("vérification import existant", error))?;
        if existing > 0 {
            continue;
        }
        enqueue(
            state,
            None,
            &filename,
            &source_path,
            "watch",
            metadata.len() as i64,
        )
        .await?;
        queued += 1;
    }
    Ok(queued)
}

/// Boucle de l'import : surveille la boîte de réception et traite la file.
pub async fn run_worker(state: AppState) {
    loop {
        if let Err(error) = scan_watch_folder(&state).await {
            tracing::warn!(code = error.code, "scan du dossier d'import interrompu");
        }
        match process_all_pending(&state).await {
            Ok(processed) if processed > 0 => {
                tracing::info!(processed, "fichiers importés");
                continue;
            }
            Ok(_) => {}
            Err(error) => {
                tracing::warn!(code = error.code, "traitement des imports interrompu");
            }
        }
        tokio::select! {
            () = tokio::time::sleep(WORKER_INTERVAL) => {}
            () = state.imports_wake.notified() => {}
        }
    }
}

/// Traite tous les imports en attente (utilisé par le worker et les tests).
pub async fn process_all_pending(state: &AppState) -> Result<usize, ApiError> {
    let mut processed = 0usize;
    loop {
        let next: Option<ImportJob> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT {JOB_COLUMNS} FROM import_jobs j WHERE j.state = 'queued' \
             ORDER BY j.created_at ASC, j.id ASC LIMIT 1"
        )))
        .fetch_optional(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("lecture file import", error))?;
        let Some(job) = next else {
            break;
        };
        process_job(state, &job).await?;
        processed += 1;
    }
    Ok(processed)
}

struct Outcome {
    dest_path: Option<String>,
    beets: bool,
}

async fn verify_source(state: &AppState, job: &ImportJob) -> Result<(), String> {
    let extension =
        audio_extension(&job.filename).ok_or_else(|| "Unsupported audio format".to_string())?;
    let metadata = tokio::fs::metadata(&job.source_path)
        .await
        .map_err(|_| "The staged file is missing".to_string())?;
    if !metadata.is_file() {
        return Err("The staged file is not a regular file".to_string());
    }
    if metadata.len() == 0 {
        return Err("The file is empty".to_string());
    }
    let max_bytes = state.config.import_max_file_mb.saturating_mul(1024 * 1024);
    if metadata.len() > max_bytes {
        return Err(format!(
            "The file exceeds the {} MB import limit",
            state.config.import_max_file_mb
        ));
    }
    let mut file = tokio::fs::File::open(&job.source_path)
        .await
        .map_err(|error| format!("Unable to open the staged file: {error}"))?;
    let mut header = [0u8; 16];
    let read = file
        .read(&mut header)
        .await
        .map_err(|error| format!("Unable to read the staged file: {error}"))?;
    if read < 4 || !has_valid_signature(&extension, &header[..read]) {
        return Err("The file content does not match its audio format".to_string());
    }
    Ok(())
}

async fn process_job(state: &AppState, job: &ImportJob) -> Result<(), ApiError> {
    let now = now_unix();
    let updated = sqlx::query(
        "UPDATE import_jobs SET state = 'processing', started_at = ?, updated_at = ? \
         WHERE id = ? AND state = 'queued'",
    )
    .bind(now)
    .bind(now)
    .bind(&job.id)
    .execute(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("démarrage import", error))?;
    if updated.rows_affected() == 0 {
        return Ok(());
    }

    let result = process_job_inner(state, job).await;
    let finished_at = now_unix();
    match result {
        Ok(outcome) => {
            sqlx::query(
                "UPDATE import_jobs SET state = 'completed', error = NULL, dest_path = ?, \
                   beets = ?, finished_at = ?, updated_at = ? WHERE id = ?",
            )
            .bind(outcome.dest_path.as_deref())
            .bind(outcome.beets)
            .bind(finished_at)
            .bind(finished_at)
            .bind(&job.id)
            .execute(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("clôture import", error))?;

            audit::record(
                &state.db,
                job.user_id.as_deref(),
                "import.complete",
                Some(&job.filename),
                Some(serde_json::json!({
                    "job_id": job.id,
                    "dest_path": outcome.dest_path,
                    "beets": outcome.beets,
                })),
                None,
            )
            .await;
            if let Some(user_id) = job.user_id.as_deref() {
                notifications::create(
                    &state.db,
                    user_id,
                    "import_completed",
                    &format!("Import finished: {}", job.filename),
                    outcome
                        .dest_path
                        .as_deref()
                        .or(Some("Processed with beets")),
                    Some("/admin"),
                    Some(&format!("import:{}:completed", job.id)),
                    Some(serde_json::json!({ "job_id": job.id, "dest_path": outcome.dest_path })),
                )
                .await;
            }
            if let Ok(client) = subsonic_client(state).await
                && let Err(error) = client.start_scan().await
            {
                tracing::debug!(%error, "scan Navidrome demandé après import impossible");
            }
        }
        Err(message) => {
            let message: String = message.chars().take(500).collect();
            sqlx::query(
                "UPDATE import_jobs SET state = 'failed', error = ?, finished_at = ?, updated_at = ? \
                 WHERE id = ?",
            )
            .bind(&message)
            .bind(finished_at)
            .bind(finished_at)
            .bind(&job.id)
            .execute(&state.db)
            .await
            .map_err(|error| ApiError::internal_from("échec import", error))?;

            audit::record(
                &state.db,
                job.user_id.as_deref(),
                "import.fail",
                Some(&job.filename),
                Some(serde_json::json!({ "job_id": job.id, "error": message })),
                None,
            )
            .await;
            if let Some(user_id) = job.user_id.as_deref() {
                notifications::create(
                    &state.db,
                    user_id,
                    "import_failed",
                    &format!("Import failed: {}", job.filename),
                    Some(&message),
                    Some("/admin"),
                    Some(&format!("import:{}:failed:{}", job.id, finished_at)),
                    Some(serde_json::json!({ "job_id": job.id, "error": message })),
                )
                .await;
            }
        }
    }
    Ok(())
}

async fn process_job_inner(state: &AppState, job: &ImportJob) -> Result<Outcome, String> {
    verify_source(state, job).await?;

    if let Some(binary) = state.config.beets_binary.as_deref() {
        let mut command = tokio::process::Command::new(binary);
        if let Some(config) = &state.config.beets_config {
            command.arg("-c").arg(config);
        }
        command.arg("import").arg("--quiet").arg(&job.source_path);
        command.kill_on_drop(true);
        let output = match tokio::time::timeout(BEETS_TIMEOUT, command.output()).await {
            Ok(Ok(output)) => output,
            Ok(Err(error)) => return Err(format!("Unable to run beets: {error}")),
            Err(_) => return Err("beets import timed out".to_string()),
        };
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let stdout = String::from_utf8_lossy(&output.stdout);
            let detail = if !stderr.trim().is_empty() {
                stderr
            } else {
                stdout
            };
            let detail: String = detail
                .trim()
                .chars()
                .rev()
                .take(400)
                .collect::<String>()
                .chars()
                .rev()
                .collect();
            return Err(format!("beets import failed: {detail}"));
        }
        cleanup_source(state, &job.source_path).await;
        return Ok(Outcome {
            dest_path: None,
            beets: true,
        });
    }

    let Some(music_dir) = state.config.music_dir.as_ref() else {
        return Err(
            "MUSIC_DIR is not configured on the server; set it to the shared music folder"
                .to_string(),
        );
    };
    let music_dir = absolute_path(music_dir);
    let destination_dir = music_dir.join("7MI Import");
    tokio::fs::create_dir_all(&destination_dir)
        .await
        .map_err(|error| format!("Unable to create the destination folder: {error}"))?;
    let dest_name = unique_destination_name(&destination_dir, &job.filename).await;
    let dest_path = destination_dir.join(&dest_name);
    let temp_path = destination_dir.join(format!(".{}.part", job.id));
    if let Err(error) = tokio::fs::copy(&job.source_path, &temp_path).await {
        let _ = tokio::fs::remove_file(&temp_path).await;
        return Err(format!("Unable to copy the file into the library: {error}"));
    }
    if let Err(error) = tokio::fs::rename(&temp_path, &dest_path).await {
        let _ = tokio::fs::remove_file(&temp_path).await;
        return Err(format!(
            "Unable to finalize the file in the library: {error}"
        ));
    }
    cleanup_source(state, &job.source_path).await;
    Ok(Outcome {
        dest_path: Some(format!("7MI Import/{dest_name}")),
        beets: false,
    })
}

async fn unique_destination_name(dir: &Path, filename: &str) -> String {
    let candidate = dir.join(filename);
    if !tokio::fs::try_exists(&candidate).await.unwrap_or(false) {
        return filename.to_string();
    }
    let path = Path::new(filename);
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("track");
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| format!(".{value}"))
        .unwrap_or_default();
    for index in 2..10_000u32 {
        let name = format!("{stem}-{index}{extension}");
        if !tokio::fs::try_exists(dir.join(&name))
            .await
            .unwrap_or(false)
        {
            return name;
        }
    }
    format!("{stem}-{}{extension}", new_id())
}

async fn cleanup_source(state: &AppState, source_path: &str) {
    let source = Path::new(source_path);
    let staging = absolute_path(&state.config.staging_dir);
    let source_abs = absolute_path(source);
    if !source_abs.starts_with(&staging) {
        return;
    }
    let _ = tokio::fs::remove_file(&source_abs).await;
    let uploads_root = staging.join("uploads");
    if let Some(parent) = source_abs.parent()
        && parent != uploads_root
        && parent.starts_with(&uploads_root)
    {
        let _ = tokio::fs::remove_dir(parent).await;
    }
}

/// Écrit un flux HTTP dans un fichier de staging (upload admin), avec limite de taille.
pub async fn write_upload_stream(
    state: &AppState,
    job_id: &str,
    filename: &str,
    body: axum::body::Body,
) -> Result<(String, i64), ApiError> {
    let dir = absolute_path(&state.config.staging_dir)
        .join("uploads")
        .join(job_id);
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|error| ApiError::internal_from("création dossier upload", error))?;
    let path = dir.join(filename);
    let max_bytes = state.config.import_max_file_mb.saturating_mul(1024 * 1024);
    let mut file = tokio::fs::File::create(&path)
        .await
        .map_err(|error| ApiError::internal_from("création fichier upload", error))?;

    use futures_util::StreamExt;
    let mut stream = body.into_data_stream();
    let mut total = 0u64;
    while let Some(chunk) = stream.next().await {
        let chunk = match chunk {
            Ok(chunk) => chunk,
            Err(_) => {
                let _ = tokio::fs::remove_file(&path).await;
                return Err(ApiError::bad_request(
                    "upload_interrupted",
                    "Upload interrupted",
                ));
            }
        };
        total += chunk.len() as u64;
        if total > max_bytes {
            drop(file);
            let _ = tokio::fs::remove_file(&path).await;
            return Err(ApiError::new(
                axum::http::StatusCode::PAYLOAD_TOO_LARGE,
                "file_too_large",
                format!(
                    "File exceeds the {} MB import limit",
                    state.config.import_max_file_mb
                ),
            ));
        }
        if let Err(error) = file.write_all(&chunk).await {
            let _ = tokio::fs::remove_file(&path).await;
            return Err(ApiError::internal_from("écriture upload", error));
        }
    }
    if let Err(error) = file.flush().await {
        let _ = tokio::fs::remove_file(&path).await;
        return Err(ApiError::internal_from("flush upload", error));
    }
    if total == 0 {
        drop(file);
        let _ = tokio::fs::remove_file(&path).await;
        let _ = tokio::fs::remove_dir(&dir).await;
        return Err(ApiError::bad_request("empty_file", "The file is empty"));
    }
    Ok((path.to_string_lossy().to_string(), total as i64))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filenames_and_formats_are_validated() {
        assert_eq!(sanitize_filename("song.flac").unwrap(), "song.flac");
        assert!(sanitize_filename("../evil.flac").is_err());
        assert!(sanitize_filename("evil.txt").is_err());
        assert!(sanitize_filename("a/b.mp3").is_err());
        assert!(sanitize_filename("").is_err());
        assert_eq!(audio_extension("Song.FLAC").as_deref(), Some("flac"));
        assert!(audio_extension("cover.jpg").is_none());
    }

    #[test]
    fn audio_signatures_are_checked() {
        assert!(has_valid_signature("flac", b"fLaC\0\0\0\0"));
        assert!(has_valid_signature("mp3", b"ID3\x04\0\0\0"));
        assert!(has_valid_signature("mp3", &[0xFF, 0xFB, 0x90, 0x00]));
        assert!(has_valid_signature("ogg", b"OggS\0\x02"));
        assert!(has_valid_signature("opus", b"OggS\0\x02"));
        assert!(has_valid_signature("m4a", b"\0\0\0\x20ftypM4A "));
        assert!(has_valid_signature("wav", b"RIFF\0\0\0\0WAVE"));
        assert!(!has_valid_signature("flac", b"OggS\0\x02"));
        assert!(!has_valid_signature("wav", b"nope"));
        assert!(!has_valid_signature("unknown", b"fLaC"));
    }
}
