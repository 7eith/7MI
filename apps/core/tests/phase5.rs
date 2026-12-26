//! Phase 5 : imports (upload + dossier surveillé) et notifications in-app.
mod common;

use std::sync::{
    Arc,
    atomic::{AtomicUsize, Ordering},
};

use axum::{
    Json, Router,
    body::Body,
    extract::Query,
    http::{Method, Request, StatusCode},
    routing::get,
};
use common::{TestApp, json_request, session_cookie, temp_cache_dir, test_config, with_cookie};
use serde_json::{Value, json};
use sevenmi_core::{
    imports,
    integrations::navidrome::{NavidromeCredentials, set_service_account_for_tests},
    notifications, requests as core_requests,
};
use tokio::net::TcpListener;

struct MockServer {
    base_url: String,
    handle: tokio::task::JoinHandle<()>,
}

impl Drop for MockServer {
    fn drop(&mut self) {
        self.handle.abort();
    }
}

async fn serve(router: Router) -> MockServer {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, router).await;
    });
    MockServer {
        base_url: format!("http://{addr}"),
        handle,
    }
}

async fn login(app: &TestApp, username: &str, password: &str) -> String {
    let (status, headers, body) = app
        .json(json_request(
            Method::POST,
            "/api/auth/login",
            Some(json!({ "username": username, "password": password })),
        ))
        .await;
    assert_eq!(status, StatusCode::OK, "login {username}: {body}");
    session_cookie(&headers).expect("cookie de session")
}

async fn create_member(app: &TestApp, admin_cookie: &str, username: &str, password: &str) -> Value {
    let (status, _, body) = app
        .json(with_cookie(
            json_request(
                Method::POST,
                "/api/admin/users",
                Some(json!({ "username": username, "password": password })),
            ),
            admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::CREATED, "create {username}: {body}");
    body["user"].clone()
}

async fn get_json(app: &TestApp, uri: &str, cookie: &str) -> (StatusCode, Value) {
    let (status, _, body) = app
        .json(with_cookie(
            Request::get(uri).body(Body::empty()).unwrap(),
            cookie,
        ))
        .await;
    (status, body)
}

async fn post_empty(app: &TestApp, uri: &str, cookie: &str) -> (StatusCode, Value) {
    let (status, _, body) = app
        .json(with_cookie(json_request(Method::POST, uri, None), cookie))
        .await;
    (status, body)
}

async fn mock_navidrome() -> (MockServer, Arc<AtomicUsize>) {
    let scans = Arc::new(AtomicUsize::new(0));
    let counter = scans.clone();
    let router = Router::new().route(
        "/rest/startScan.view",
        get(move || {
            let counter = counter.clone();
            async move {
                counter.fetch_add(1, Ordering::SeqCst);
                Json(json!({
                    "subsonic-response": {
                        "status": "ok",
                        "version": "1.16.1",
                        "scanStatus": { "scanning": false, "count": 0 }
                    }
                }))
            }
        }),
    );
    (serve(router).await, scans)
}

fn flac_bytes() -> Vec<u8> {
    let mut bytes = b"fLaC".to_vec();
    bytes.extend_from_slice(&[0u8; 64]);
    bytes
}

fn mp3_bytes() -> Vec<u8> {
    let mut bytes = b"ID3\x04\0\0\0\0\0\0".to_vec();
    bytes.extend_from_slice(&[0u8; 64]);
    bytes
}

async fn upload_file(
    app: &TestApp,
    cookie: &str,
    filename: &str,
    bytes: Vec<u8>,
) -> (StatusCode, Value) {
    let request = Request::builder()
        .method(Method::POST)
        .uri(format!("/api/admin/imports/upload?filename={filename}"))
        .body(Body::from(bytes))
        .unwrap();
    let (status, _, body) = app.json(with_cookie(request, cookie)).await;
    (status, body)
}

#[tokio::test]
async fn config_exposes_phase5_capabilities() {
    let app = TestApp::new().await;
    let (status, _, body) = app
        .json(Request::get("/api/config").body(Body::empty()).unwrap())
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["phase"], 5);
    assert_eq!(body["features"]["notifications"], true);
    assert_eq!(body["features"]["offline_downloads"], true);
    assert_eq!(body["features"]["staging_import"], false);
    assert_eq!(body["features"]["navidrome_link"], false);
}

#[tokio::test]
async fn notifications_are_isolated_and_read_state_is_per_user() {
    let app = TestApp::new().await;
    let (admin_cookie, admin) = app.setup_and_login_admin().await;
    let alice = create_member(&app, &admin_cookie, "alice", "alice-password-123").await;
    let alice_cookie = login(&app, "alice", "alice-password-123").await;

    notifications::create(
        &app.state.db,
        admin["id"].as_str().unwrap(),
        "request_available",
        "Album ready",
        Some("Daft Punk"),
        Some("/requests"),
        None,
        Some(json!({ "request_id": "r1" })),
    )
    .await;
    notifications::create(
        &app.state.db,
        admin["id"].as_str().unwrap(),
        "request_available",
        "Album ready",
        None,
        None,
        Some("dedupe-key"),
        None,
    )
    .await;
    // Même clé de déduplication : ignorée.
    notifications::create(
        &app.state.db,
        admin["id"].as_str().unwrap(),
        "request_available",
        "Duplicate",
        None,
        None,
        Some("dedupe-key"),
        None,
    )
    .await;
    notifications::create(
        &app.state.db,
        alice["id"].as_str().unwrap(),
        "release",
        "New release: Discovery",
        Some("Daft Punk"),
        Some("/"),
        None,
        None,
    )
    .await;

    let (status, body) = get_json(&app, "/api/notifications", &admin_cookie).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["notifications"].as_array().unwrap().len(), 2);
    assert_eq!(body["unread_count"], 2);
    assert!(
        body["notifications"]
            .as_array()
            .unwrap()
            .iter()
            .any(|item| item["data"]["request_id"] == "r1")
    );

    let (status, body) = get_json(&app, "/api/notifications", &alice_cookie).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["notifications"].as_array().unwrap().len(), 1);
    assert_eq!(body["notifications"][0]["title"], "New release: Discovery");

    let admin_notification =
        get_json(&app, "/api/notifications", &admin_cookie).await.1["notifications"]
            .as_array()
            .unwrap()
            .iter()
            .find(|item| item["data"]["request_id"] == "r1")
            .unwrap()["id"]
            .as_str()
            .unwrap()
            .to_string();

    // Alice ne peut ni lire ni supprimer la notification de l'admin.
    let (status, _) = post_empty(
        &app,
        &format!("/api/notifications/{admin_notification}/read"),
        &alice_cookie,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, _, _) = app
        .json(with_cookie(
            json_request(
                Method::DELETE,
                &format!("/api/notifications/{admin_notification}"),
                None,
            ),
            &alice_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (status, body) = post_empty(
        &app,
        &format!("/api/notifications/{admin_notification}/read"),
        &admin_cookie,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    let (_, body) = get_json(&app, "/api/notifications?unread=true", &admin_cookie).await;
    assert_eq!(body["notifications"].as_array().unwrap().len(), 1);
    assert_eq!(body["unread_count"], 1);

    let (status, body) = post_empty(&app, "/api/notifications/read-all", &alice_cookie).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["updated"], 1);
    let (_, body) = get_json(&app, "/api/notifications", &alice_cookie).await;
    assert_eq!(body["unread_count"], 0);

    let (status, _, body) = app
        .json(with_cookie(
            json_request(Method::DELETE, "/api/notifications", None),
            &alice_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["deleted"], 1);
    let (_, body) = get_json(&app, "/api/notifications", &admin_cookie).await;
    assert_eq!(body["notifications"].as_array().unwrap().len(), 2);
}

#[tokio::test]
async fn request_rejection_and_availability_create_notifications() {
    let app = TestApp::new().await;
    let (admin_cookie, _admin) = app.setup_and_login_admin().await;
    let alice = create_member(&app, &admin_cookie, "alice", "alice-password-123").await;
    let alice_id = alice["id"].as_str().unwrap().to_string();
    let now = sevenmi_core::crypto::now_unix();
    sqlx::query(
        "INSERT INTO request_jobs \
         (id, user_id, kind, external_id, title, artist, state, created_at, updated_at) \
         VALUES ('job-1', ?, 'music_album', 'mbid-1', 'Discovery', 'Daft Punk', 'pending_approval', ?, ?)",
    )
    .bind(&alice_id)
    .bind(now)
    .bind(now)
    .execute(&app.state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO request_watchers (job_id, user_id, active, requested_at) VALUES ('job-1', ?, 1, ?)",
    )
    .bind(&alice_id)
    .bind(now)
    .execute(&app.state.db)
    .await
    .unwrap();

    let job = core_requests::find_job(&app.state, "job-1")
        .await
        .unwrap()
        .unwrap();
    core_requests::close_job(&app.state, &job, "rejected", None)
        .await
        .unwrap();

    let alice_cookie = login(&app, "alice", "alice-password-123").await;
    let (_, body) = get_json(&app, "/api/notifications", &alice_cookie).await;
    let notifications = body["notifications"].as_array().unwrap();
    assert_eq!(notifications.len(), 1);
    assert_eq!(notifications[0]["kind"], "request_rejected");
    assert_eq!(notifications[0]["link"], "/requests");
}

#[tokio::test]
async fn staging_import_moves_files_and_notifies() {
    let dir = temp_cache_dir();
    let mut config = test_config(dir.clone());
    config.staging_dir = dir.join("staging");
    config.music_dir = Some(dir.join("music"));
    let app = TestApp::with_config(config).await;
    let (navidrome, scans) = mock_navidrome().await;
    set_service_account_for_tests(
        &app.state,
        NavidromeCredentials {
            base_url: navidrome.base_url.clone(),
            username: "svc".to_string(),
            token: "token".to_string(),
            salt: "salt".to_string(),
            client_name: "7mi".to_string(),
        },
    )
    .await;
    let (admin_cookie, admin) = app.setup_and_login_admin().await;

    let (status, body) = upload_file(&app, &admin_cookie, "track.flac", flac_bytes()).await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    let job_id = body["job"]["id"].as_str().unwrap().to_string();
    assert_eq!(body["job"]["state"], "queued");

    let processed = imports::process_all_pending(&app.state).await.unwrap();
    assert_eq!(processed, 1);
    assert_eq!(scans.load(Ordering::SeqCst), 1);

    let dest = dir.join("music").join("7MI Import").join("track.flac");
    assert_eq!(std::fs::read(&dest).unwrap(), flac_bytes());
    assert!(
        !dir.join("staging")
            .join("uploads")
            .join(&job_id)
            .join("track.flac")
            .exists()
    );

    let (status, body) = get_json(&app, "/api/admin/imports", &admin_cookie).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["jobs"][0]["state"], "completed");
    assert_eq!(body["jobs"][0]["dest_path"], "7MI Import/track.flac");
    assert_eq!(body["summary"]["completed"], 1);
    assert_eq!(
        body["config"]["music_dir"],
        dir.join("music").display().to_string()
    );

    let (_, notes) = get_json(&app, "/api/notifications", &admin_cookie).await;
    assert_eq!(notes["notifications"][0]["kind"], "import_completed");
    assert_eq!(
        notes["notifications"][0]["title"],
        "Import finished: track.flac"
    );
    assert_eq!(notes["notifications"][0]["data"]["job_id"], job_id);
    let _ = admin;

    // Deuxième fichier avec le même nom : pas d'écrasement.
    let (status, _) = upload_file(&app, &admin_cookie, "track.flac", flac_bytes()).await;
    assert_eq!(status, StatusCode::CREATED);
    imports::process_all_pending(&app.state).await.unwrap();
    assert!(
        dir.join("music")
            .join("7MI Import")
            .join("track-2.flac")
            .exists()
    );

    // Contenu invalide → échec propre + notification + relance possible.
    let (status, body) =
        upload_file(&app, &admin_cookie, "bad.mp3", b"not audio at all".to_vec()).await;
    assert_eq!(status, StatusCode::CREATED);
    let bad_id = body["job"]["id"].as_str().unwrap().to_string();
    imports::process_all_pending(&app.state).await.unwrap();
    let (_, list) = get_json(&app, "/api/admin/imports", &admin_cookie).await;
    let bad = list["jobs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|job| job["id"] == bad_id.as_str())
        .unwrap();
    assert_eq!(bad["state"], "failed");
    assert!(bad["error"].as_str().unwrap().contains("does not match"));

    let (status, body) = post_empty(
        &app,
        &format!("/api/admin/imports/{bad_id}/retry"),
        &admin_cookie,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["job"]["state"], "queued");

    // Dossier surveillé : dépôt puis scan, sans écraser les imports existants.
    let inbox = dir.join("staging").join("inbox");
    std::fs::create_dir_all(&inbox).unwrap();
    std::fs::write(inbox.join("watched.mp3"), mp3_bytes()).unwrap();
    let queued = imports::scan_watch_folder(&app.state).await.unwrap();
    assert_eq!(queued, 1);
    assert_eq!(imports::scan_watch_folder(&app.state).await.unwrap(), 0);
    imports::process_all_pending(&app.state).await.unwrap();
    assert!(
        dir.join("music")
            .join("7MI Import")
            .join("watched.mp3")
            .exists()
    );
    assert!(!inbox.join("watched.mp3").exists());

    // Un nouveau fichier déposé au même endroit après un import terminé est repris.
    std::fs::write(inbox.join("watched.mp3"), mp3_bytes()).unwrap();
    assert_eq!(imports::scan_watch_folder(&app.state).await.unwrap(), 1);
    imports::process_all_pending(&app.state).await.unwrap();
    assert!(
        dir.join("music")
            .join("7MI Import")
            .join("watched-2.mp3")
            .exists()
    );

    // Formats non audio et fichiers non authentifiés refusés.
    let (status, _, body) = app
        .json(with_cookie(
            json_request(
                Method::POST,
                "/api/admin/imports/upload?filename=notes.txt",
                Some(json!({})),
            ),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
    let (status, _) = upload_file(&app, &admin_cookie, "../evil.flac", flac_bytes()).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn imports_are_restricted_to_admins() {
    let app = TestApp::new().await;
    let (admin_cookie, _) = app.setup_and_login_admin().await;
    create_member(&app, &admin_cookie, "alice", "alice-password-123").await;
    let alice_cookie = login(&app, "alice", "alice-password-123").await;

    let (status, body) = get_json(&app, "/api/admin/imports", &alice_cookie).await;
    assert_eq!(status, StatusCode::FORBIDDEN, "{body}");
    let (status, body) = upload_file(&app, &alice_cookie, "track.flac", flac_bytes()).await;
    assert_eq!(status, StatusCode::FORBIDDEN, "{body}");
    let (status, _) = post_empty(&app, "/api/admin/imports/scan", &alice_cookie).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn followed_release_notifications_are_deduplicated() {
    let release_id = "11111111-1111-1111-1111-111111111111";
    let mb = serve(Router::new().route(
        "/ws/2/release-group",
        get(
            move |Query(query): Query<std::collections::HashMap<String, String>>| async move {
                assert_eq!(
                    query.get("artist").map(String::as_str),
                    Some("mbid-artist-1")
                );
                Json(json!({
                    "release-groups": [{
                        "id": release_id,
                        "title": "Future Album",
                        "first-release-date": "2999-01-01",
                        "primary-type": "Album",
                        "secondary-types": [],
                        "artist-credit": [{ "name": "Daft Punk", "joinphrase": "" }]
                    }]
                }))
            },
        ),
    ))
    .await;
    let mut config = test_config(temp_cache_dir());
    config.musicbrainz_url = mb.base_url.clone();
    let app = TestApp::with_config(config).await;
    let (admin_cookie, admin) = app.setup_and_login_admin().await;
    let alice = create_member(&app, &admin_cookie, "alice", "alice-password-123").await;
    let alice_cookie = login(&app, "alice", "alice-password-123").await;

    let now = sevenmi_core::crypto::now_unix();
    for user_id in [admin["id"].as_str().unwrap(), alice["id"].as_str().unwrap()] {
        sqlx::query(
            "INSERT INTO followed_artists \
             (user_id, artist_id, artist_name, mbid, followed_at) VALUES (?, 'artist-1', 'Daft Punk', 'mbid-artist-1', ?)",
        )
        .bind(user_id)
        .bind(now)
        .execute(&app.state.db)
        .await
        .unwrap();
    }

    let created = notifications::check_followed_releases(&app.state)
        .await
        .unwrap();
    assert_eq!(created, 2);
    let created = notifications::check_followed_releases(&app.state)
        .await
        .unwrap();
    assert_eq!(created, 0);

    let (_, body) = get_json(&app, "/api/notifications", &alice_cookie).await;
    let list = body["notifications"].as_array().unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!(list[0]["kind"], "release");
    assert_eq!(list[0]["title"], "New release: Future Album");
    assert_eq!(list[0]["link"], "/");
    assert_eq!(list[0]["data"]["mbid"], release_id);
}
