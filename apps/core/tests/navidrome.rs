mod common;

use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
};

use axum::{
    Json, Router,
    body::Body,
    extract::{Query, State},
    http::{HeaderMap, StatusCode, header},
    response::Response,
    routing::get,
};
use common::{TestApp, json_request, temp_cache_dir, test_config, with_cookie};
use serde_json::{Value, json};
use sevenmi_core::{
    crypto::{decode_key, decrypt_secret, subsonic_token},
    integrations::navidrome::init_service_account,
    state::AppState,
};
use tokio::net::TcpListener;

#[derive(Default)]
struct MockNavidrome {
    ping_hits: AtomicUsize,
    cover_hits: AtomicUsize,
    stream_hits: AtomicUsize,
    scrobble_hits: AtomicUsize,
    lyrics_hits: AtomicUsize,
    last_range: Mutex<Option<String>>,
    last_stream_query: Mutex<HashMap<String, String>>,
}

struct MockServer {
    base_url: String,
    mock: Arc<MockNavidrome>,
    handle: tokio::task::JoinHandle<()>,
}

impl Drop for MockServer {
    fn drop(&mut self) {
        self.handle.abort();
    }
}

async fn spawn_mock() -> MockServer {
    let mock = Arc::new(MockNavidrome::default());
    let router = Router::new()
        .route("/rest/ping.view", get(mock_ping))
        .route("/rest/getAlbumList2.view", get(mock_album_list))
        .route("/rest/getArtists.view", get(mock_artists))
        .route("/rest/getArtist.view", get(mock_artist))
        .route("/rest/getAlbum.view", get(mock_album))
        .route("/rest/getSong.view", get(mock_song))
        .route("/rest/search3.view", get(mock_search))
        .route("/rest/getGenres.view", get(mock_genres))
        .route("/rest/getCoverArt.view", get(mock_cover))
        .route("/rest/stream.view", get(mock_stream))
        .route("/rest/scrobble.view", get(mock_scrobble))
        .route("/rest/getLyricsBySongId.view", get(mock_lyrics))
        .route("/rest/startScan.view", get(mock_scan))
        .with_state(mock.clone());

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, router).await;
    });
    MockServer {
        base_url: format!("http://{addr}"),
        mock,
        handle,
    }
}

fn ok(data: Value) -> Json<Value> {
    let mut root = data;
    root["status"] = json!("ok");
    root["version"] = json!("1.16.1");
    Json(json!({ "subsonic-response": root }))
}

fn failed(code: i64, message: &str) -> Json<Value> {
    Json(json!({
        "subsonic-response": {
            "status": "failed",
            "version": "1.16.1",
            "error": { "code": code, "message": message }
        }
    }))
}

fn raw_album(id: &str, name: &str) -> Value {
    json!({
        "id": id,
        "name": name,
        "artist": "Daft Punk",
        "artistId": "artist-1",
        "coverArt": format!("cover-{id}"),
        "songCount": 2,
        "duration": 420,
        "year": 2001,
        "genre": "Electronic",
        "playCount": 12,
        "created": "2026-01-01T00:00:00Z"
    })
}

fn raw_song(id: &str, title: &str, track: i64) -> Value {
    json!({
        "id": id,
        "title": title,
        "album": "Discovery",
        "albumId": "album-new",
        "artist": "Daft Punk",
        "artistId": "artist-1",
        "albumArtist": "Daft Punk",
        "track": track,
        "discNumber": 1,
        "year": 2001,
        "genre": "Electronic",
        "duration": 210,
        "bitRate": 320,
        "size": 10_000_000,
        "contentType": "audio/mpeg",
        "suffix": "mp3",
        "coverArt": "cover-1",
        "playCount": 3,
        "replayGain": {
            "trackGain": -6.5,
            "albumGain": -7.0,
            "trackPeak": 0.98,
            "albumPeak": 1.0
        }
    })
}

async fn mock_ping(State(mock): State<Arc<MockNavidrome>>) -> Json<Value> {
    mock.ping_hits.fetch_add(1, Ordering::SeqCst);
    ok(json!({}))
}

async fn mock_album_list(
    State(mock): State<Arc<MockNavidrome>>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    let _ = mock;
    let albums = match query.get("type").map(String::as_str) {
        Some("frequent") => vec![raw_album("album-freq", "Frequent Album")],
        Some("recent") => vec![raw_album("album-recent", "Recent Album")],
        _ => vec![
            raw_album("album-new", "Discovery"),
            raw_album("album-new-2", "Homework"),
        ],
    };
    ok(json!({ "albumList2": { "album": albums } }))
}

async fn mock_artists() -> Json<Value> {
    ok(json!({
        "artists": {
            "ignoredArticles": "The El La Los Las Le Les",
            "index": [{
                "name": "D",
                "artist": [{
                    "id": "artist-1",
                    "name": "Daft Punk",
                    "coverArt": "artist-cover",
                    "albumCount": 1
                }]
            }]
        }
    }))
}

async fn mock_artist(Query(query): Query<HashMap<String, String>>) -> Json<Value> {
    if query.get("id").map(String::as_str) == Some("artist-1") {
        ok(json!({
            "artist": {
                "id": "artist-1",
                "name": "Daft Punk",
                "coverArt": "artist-cover",
                "albumCount": 1,
                "album": [raw_album("album-new", "Discovery")]
            }
        }))
    } else {
        failed(70, "Artist not found")
    }
}

async fn mock_album(Query(query): Query<HashMap<String, String>>) -> Json<Value> {
    if query.get("id").map(String::as_str) == Some("album-new") {
        let mut album = raw_album("album-new", "Discovery");
        album["song"] = json!([
            raw_song("track-2", "Aerodynamic", 2),
            raw_song("track-1", "One More Time", 1)
        ]);
        ok(json!({ "album": album }))
    } else {
        failed(70, "Album not found")
    }
}

async fn mock_song(Query(query): Query<HashMap<String, String>>) -> Json<Value> {
    match query.get("id").map(String::as_str) {
        Some("track-1") => ok(json!({ "song": raw_song("track-1", "One More Time", 1) })),
        Some("track-2") => ok(json!({ "song": raw_song("track-2", "Aerodynamic", 2) })),
        Some("track-no-lyrics") => ok(json!({
            "song": raw_song("track-no-lyrics", "No Lyrics Song", 3)
        })),
        _ => failed(70, "Song not found"),
    }
}

async fn mock_search(Query(query): Query<HashMap<String, String>>) -> Json<Value> {
    let term = query.get("query").cloned().unwrap_or_default();
    if term == "empty" {
        return ok(json!({ "searchResult3": {} }));
    }
    ok(json!({
        "searchResult3": {
            "artist": [{
                "id": "artist-1",
                "name": "Daft Punk",
                "coverArt": "artist-cover",
                "albumCount": 1
            }],
            "album": [raw_album("album-new", "Discovery")],
            "song": [raw_song("track-1", "One More Time", 1)]
        }
    }))
}

async fn mock_genres() -> Json<Value> {
    ok(json!({
        "genres": {
            "genre": [
                { "value": "Electronic", "songCount": 2, "albumCount": 1 }
            ]
        }
    }))
}

async fn mock_cover(
    State(mock): State<Arc<MockNavidrome>>,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    mock.cover_hits.fetch_add(1, Ordering::SeqCst);
    let id = query.get("id").cloned().unwrap_or_default();
    let size = query.get("size").cloned().unwrap_or_default();
    let body = format!("PNG-DATA-{id}-{size}");
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "image/png")
        .body(Body::from(body))
        .unwrap()
}

fn audio_bytes() -> Vec<u8> {
    (0u8..100).collect()
}

async fn mock_stream(
    State(mock): State<Arc<MockNavidrome>>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    mock.stream_hits.fetch_add(1, Ordering::SeqCst);
    let range = headers
        .get(header::RANGE)
        .and_then(|value| value.to_str().ok())
        .map(ToOwned::to_owned);
    *mock.last_range.lock().unwrap() = range.clone();
    *mock.last_stream_query.lock().unwrap() = query.clone();

    let data = audio_bytes();
    if let Some(range) = range
        && let Some(spec) = range.strip_prefix("bytes=")
    {
        let (start, end) = spec.split_once('-').unwrap_or(("0", ""));
        let start: usize = start.parse().unwrap_or(0);
        let end: usize = if end.is_empty() {
            data.len() - 1
        } else {
            end.parse::<usize>()
                .unwrap_or(data.len() - 1)
                .min(data.len() - 1)
        };
        if start >= data.len() || start > end {
            return Response::builder()
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .body(Body::empty())
                .unwrap();
        }
        let slice = data[start..=end].to_vec();
        return Response::builder()
            .status(StatusCode::PARTIAL_CONTENT)
            .header(header::CONTENT_TYPE, "audio/mpeg")
            .header(header::ACCEPT_RANGES, "bytes")
            .header(header::CONTENT_LENGTH, slice.len().to_string())
            .header(
                header::CONTENT_RANGE,
                format!("bytes {start}-{end}/{}", data.len()),
            )
            .body(Body::from(slice))
            .unwrap();
    }

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "audio/mpeg")
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, data.len().to_string())
        .body(Body::from(data))
        .unwrap()
}

async fn mock_scrobble(
    State(mock): State<Arc<MockNavidrome>>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    mock.scrobble_hits.fetch_add(1, Ordering::SeqCst);
    match query.get("id").map(String::as_str) {
        Some("track-1") | Some("track-2") => ok(json!({})),
        _ => failed(70, "Song not found"),
    }
}

async fn mock_lyrics(
    State(mock): State<Arc<MockNavidrome>>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    mock.lyrics_hits.fetch_add(1, Ordering::SeqCst);
    if query.get("id").map(String::as_str) == Some("track-no-lyrics") {
        return ok(json!({ "lyricsList": { "structuredLyrics": [] } }));
    }
    ok(json!({
        "lyricsList": {
            "structuredLyrics": [{
                "lang": "eng",
                "synced": true,
                "displayTitle": "One More Time",
                "displayArtist": "Daft Punk",
                "line": [
                    { "start": 0, "value": "One more time" },
                    { "start": 1000, "value": "We're gonna celebrate" }
                ]
            }]
        }
    }))
}

async fn mock_scan() -> Json<Value> {
    ok(json!({ "scanStatus": { "scanning": true, "count": 42 } }))
}

async fn navidrome_app() -> (TestApp, MockServer) {
    let mock = spawn_mock().await;
    let mut config = test_config(temp_cache_dir());
    config.navidrome_url = Some(mock.base_url.clone());
    config.navidrome_service_username = "7mi-service".to_string();
    config.navidrome_service_password = Some("service-password".to_string());
    let app = TestApp::with_config(config).await;
    init_service_account(&app.state)
        .await
        .expect("initialisation compte de service");
    (app, mock)
}

#[tokio::test]
async fn service_account_is_verified_encrypted_and_reloaded() {
    let (app, mock) = navidrome_app().await;
    assert!(mock.mock.ping_hits.load(Ordering::SeqCst) >= 1);
    assert!(app.state.navidrome.read().await.is_some());

    let row: (String, Vec<u8>, String) = sqlx::query_as(
        "SELECT username, token_enc, salt FROM service_accounts WHERE id = 'navidrome'",
    )
    .fetch_one(&app.state.db)
    .await
    .unwrap();
    assert_eq!(row.0, "7mi-service");
    assert_eq!(row.2.len(), 16);
    let plaintext_token = subsonic_token("service-password", &row.2);
    assert_ne!(row.1, plaintext_token.as_bytes());
    let key = decode_key(&app.state.config.secret_key).unwrap();
    assert_eq!(decrypt_secret(&key, &row.1).unwrap(), plaintext_token);

    // Redémarrage simulé : le mot de passe en clair a disparu de l'env.
    let mut config2 = (*app.state.config).clone();
    config2.navidrome_service_password = None;
    let state2 = AppState::new(app.state.db.clone(), config2);
    init_service_account(&state2).await.unwrap();
    let creds = state2
        .navidrome
        .read()
        .await
        .clone()
        .expect("compte rechargé depuis la base");
    assert_eq!(creds.username, "7mi-service");
    assert_eq!(creds.token, plaintext_token);
}

#[tokio::test]
async fn media_ticket_opens_audio_and_covers_only_until_logout() {
    let (app, _mock) = navidrome_app().await;
    let (cookie, _) = app.setup_and_login_admin().await;
    let get = |uri: String| {
        axum::http::Request::get(uri)
            .body(axum::body::Body::empty())
            .unwrap()
    };

    let request = json_request(axum::http::Method::POST, "/api/auth/media-ticket", None);
    let (status, _, _) = app.json(request).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    let request = json_request(axum::http::Method::POST, "/api/auth/media-ticket", None);
    let (status, _, body) = app.json(with_cookie(request, &cookie)).await;
    assert_eq!(status, StatusCode::OK);
    let ticket = body["ticket"].as_str().unwrap().to_string();

    for uri in ["/api/stream/track-2", "/api/cover/cover-1"] {
        let response = app.send(get(format!("{uri}?ticket={ticket}"))).await;
        assert_eq!(response.status(), StatusCode::OK, "{uri}");
        let response = app.send(get(format!("{uri}?ticket=x{ticket}"))).await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "{uri}");
    }
    // Le ticket n'ouvre pas les données du compte.
    for uri in ["/api/auth/me", "/api/home", "/api/admin/users"] {
        let response = app.send(get(format!("{uri}?ticket={ticket}"))).await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "{uri}");
    }

    let request = json_request(axum::http::Method::POST, "/api/auth/logout", None);
    app.json(with_cookie(request, &cookie)).await;
    let response = app
        .send(get(format!("/api/stream/track-2?ticket={ticket}")))
        .await;
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn music_proxy_home_library_search_cover_stream_scrobble_and_admin() {
    let (app, mock) = navidrome_app().await;
    let (admin_cookie, _) = app.setup_and_login_admin().await;

    // Santé : ping Navidrome.
    let (status, _, health) = app
        .json(
            axum::http::Request::get("/api/health")
                .body(axum::body::Body::empty())
                .unwrap(),
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(health["checks"]["navidrome"], "ok");
    assert_eq!(health["checks"]["database"], "ok");

    // Auth requise.
    let (status, _, _) = app
        .json(
            axum::http::Request::get("/api/home")
                .body(axum::body::Body::empty())
                .unwrap(),
        )
        .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // Home.
    let (status, _, home) = app
        .json(with_cookie(
            axum::http::Request::get("/api/home")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK, "{home}");
    assert_eq!(home["recently_added"].as_array().unwrap().len(), 2);
    assert_eq!(home["recently_added"][0]["id"], "album-new");
    assert_eq!(
        home["recently_added"][0]["artwork_url"],
        "/api/cover/cover-album-new?size=600"
    );
    assert_eq!(home["frequent"][0]["id"], "album-freq");
    assert!(home["recently_played"].as_array().unwrap().is_empty());

    // Albums.
    let (status, _, albums) = app
        .json(with_cookie(
            axum::http::Request::get("/api/albums?type=newest&size=5&offset=0")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(albums["type"], "newest");
    assert_eq!(albums["albums"].as_array().unwrap().len(), 2);

    let (status, _, body) = app
        .json(with_cookie(
            axum::http::Request::get("/api/albums?type=../../etc/passwd")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "invalid_album_list_type");

    // Album + pistes triées.
    let (status, _, detail) = app
        .json(with_cookie(
            axum::http::Request::get("/api/albums/album-new")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(detail["album"]["name"], "Discovery");
    let tracks = detail["tracks"].as_array().unwrap();
    assert_eq!(tracks.len(), 2);
    assert_eq!(tracks[0]["id"], "track-1");
    assert_eq!(tracks[1]["id"], "track-2");
    assert_eq!(tracks[0]["artwork_url"], "/api/cover/cover-1?size=300");

    let (status, _, body) = app
        .json(with_cookie(
            axum::http::Request::get("/api/albums/missing")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"]["code"], "not_found");

    // Artistes.
    let (status, _, artists) = app
        .json(with_cookie(
            axum::http::Request::get("/api/artists")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(artists["artists"][0]["name"], "Daft Punk");

    let (status, _, artist) = app
        .json(with_cookie(
            axum::http::Request::get("/api/artists/artist-1")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(artist["artist"]["name"], "Daft Punk");
    assert_eq!(artist["albums"][0]["id"], "album-new");

    let (status, _, song) = app
        .json(with_cookie(
            axum::http::Request::get("/api/songs/track-1")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(song["song"]["title"], "One More Time");
    assert_eq!(song["song"]["replay_gain"]["track_gain"], -6.5);
    assert_eq!(song["song"]["replay_gain"]["track_peak"], 0.98);

    // Recherche search3 normalisée.
    let (status, _, search) = app
        .json(with_cookie(
            axum::http::Request::get("/api/search?q=daft%20punk")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(search["query"], "daft punk");
    let local = search["local"].as_array().unwrap();
    assert_eq!(local.len(), 3);
    let kinds: Vec<&str> = local
        .iter()
        .filter_map(|item| item["kind"].as_str())
        .collect();
    assert_eq!(kinds, vec!["artist", "album", "track"]);
    assert!(local.iter().all(|item| item["available"] == true));
    assert!(local.iter().all(|item| item["action"] == "play"));
    assert_eq!(local[1]["year"], 2001);
    assert!(search["remote"].as_array().unwrap().is_empty());

    let (status, _, search) = app
        .json(with_cookie(
            axum::http::Request::get("/api/search?q=empty")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert!(search["local"].as_array().unwrap().is_empty());

    let long_query = "a".repeat(101);
    let (status, _, body) = app
        .json(with_cookie(
            axum::http::Request::get(format!("/api/search?q={long_query}"))
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "query_too_long");

    // Genres.
    let (status, _, genres) = app
        .json(with_cookie(
            axum::http::Request::get("/api/genres")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(genres["genres"][0]["value"], "Electronic");

    // Pochette : cache disque + ETag + 304.
    let cover_req = || {
        with_cookie(
            axum::http::Request::get("/api/cover/cover-1?size=300")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        )
    };
    let response = app.send(cover_req()).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok()),
        Some("image/png")
    );
    let etag = response
        .headers()
        .get(header::ETAG)
        .and_then(|value| value.to_str().ok())
        .unwrap()
        .to_string();
    assert!(
        response
            .headers()
            .get(header::CACHE_CONTROL)
            .and_then(|value| value.to_str().ok())
            .unwrap()
            .contains("immutable")
    );
    let first_bytes = common::response_bytes(response).await;
    assert_eq!(first_bytes, b"PNG-DATA-cover-1-300");
    assert_eq!(mock.mock.cover_hits.load(Ordering::SeqCst), 1);

    let response = app.send(cover_req()).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(common::response_bytes(response).await, first_bytes);
    assert_eq!(
        mock.mock.cover_hits.load(Ordering::SeqCst),
        1,
        "cache disque"
    );

    let response = app
        .send(common::with_header(cover_req(), "if-none-match", &etag))
        .await;
    assert_eq!(response.status(), StatusCode::NOT_MODIFIED);

    let response = app
        .send(with_cookie(
            axum::http::Request::get("/api/cover/cover-1?size=600")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(mock.mock.cover_hits.load(Ordering::SeqCst), 2);

    let (status, _, body) = app
        .json(with_cookie(
            axum::http::Request::get("/api/cover/cover-1?size=10")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "invalid_size");

    // Streaming avec Range.
    let response = app
        .send(common::with_header(
            with_cookie(
                axum::http::Request::get("/api/stream/track-1?format=mp3&maxBitRate=320")
                    .body(axum::body::Body::empty())
                    .unwrap(),
                &admin_cookie,
            ),
            "range",
            "bytes=10-19",
        ))
        .await;
    assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
    assert_eq!(
        response
            .headers()
            .get(header::CONTENT_RANGE)
            .and_then(|value| value.to_str().ok()),
        Some("bytes 10-19/100")
    );
    assert_eq!(
        response
            .headers()
            .get(header::ACCEPT_RANGES)
            .and_then(|value| value.to_str().ok()),
        Some("bytes")
    );
    assert_eq!(
        response
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok()),
        Some("audio/mpeg")
    );
    let bytes = common::response_bytes(response).await;
    assert_eq!(bytes, (10u8..20).collect::<Vec<_>>());
    assert_eq!(
        mock.mock.last_range.lock().unwrap().as_deref(),
        Some("bytes=10-19")
    );
    {
        let query = mock.mock.last_stream_query.lock().unwrap();
        assert_eq!(query.get("format").map(String::as_str), Some("mp3"));
        assert_eq!(query.get("maxBitRate").map(String::as_str), Some("320"));
        assert!(query.contains_key("u"));
        assert!(query.contains_key("t"));
        assert!(query.contains_key("s"));
        assert_eq!(query.get("c").map(String::as_str), Some("7mi"));
        assert_eq!(query.get("v").map(String::as_str), Some("1.16.1"));
        assert_eq!(query.get("f").map(String::as_str), Some("json"));
    }

    let response = app
        .send(with_cookie(
            axum::http::Request::get("/api/stream/track-2")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(common::response_bytes(response).await, audio_bytes());

    let (status, _, body) = app
        .json(with_cookie(
            axum::http::Request::get("/api/stream/track-1?format=../../evil")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "invalid_format");

    // Paroles + cache.
    let lyrics_req = || {
        with_cookie(
            axum::http::Request::get("/api/lyrics/track-1")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        )
    };
    let (status, _, lyrics) = app.json(lyrics_req()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(lyrics["lyrics"]["source"], "navidrome");
    assert_eq!(lyrics["lyrics"]["synced"], true);
    assert_eq!(lyrics["lyrics"]["lines"][0]["text"], "One more time");
    assert_eq!(lyrics["lyrics"]["lines"][0]["start"], 0.0);
    assert_eq!(lyrics["lyrics"]["lines"][0]["end"], 1.0);
    let hits_after_first = mock.mock.lyrics_hits.load(Ordering::SeqCst);
    let (status, _, _) = app.json(lyrics_req()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        mock.mock.lyrics_hits.load(Ordering::SeqCst),
        hits_after_first
    );

    // Scrobble : historique Core + appel Navidrome.
    let req = with_cookie(
        json_request(
            axum::http::Method::POST,
            "/api/scrobble",
            Some(json!({
                "track_id": "track-1",
                "album_id": "album-new",
                "artist_id": "artist-1",
                "position_seconds": 120,
                "submission": true,
            })),
        ),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["ok"], true);
    assert!(body["play_id"].as_i64().is_some());
    assert_eq!(mock.mock.scrobble_hits.load(Ordering::SeqCst), 1);

    let req = with_cookie(
        json_request(
            axum::http::Method::POST,
            "/api/scrobble",
            Some(json!({ "track_id": "track-1", "submission": false })),
        ),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert!(body["play_id"].is_null());
    assert_eq!(mock.mock.scrobble_hits.load(Ordering::SeqCst), 2);

    let (status, _, history) = app
        .json(with_cookie(
            axum::http::Request::get("/api/history")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    let entries = history["history"].as_array().unwrap();
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0]["track_id"], "track-1");
    assert_eq!(entries[0]["completed"], true);

    // Le scrobble est best-effort côté Navidrome : un identifiant inconnu y est
    // ignoré sans faire échouer l'enregistrement de l'historique Core.
    let (status, _, body) = app
        .json(with_cookie(
            json_request(
                axum::http::Method::POST,
                "/api/scrobble",
                Some(json!({ "track_id": "missing", "submission": true })),
            ),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert!(body["play_id"].as_i64().is_some());

    // Home reflète l'historique.
    let (status, _, home) = app
        .json(with_cookie(
            axum::http::Request::get("/api/home")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(home["recently_played"][0]["id"], "track-1");

    // Favoris résolus via Navidrome.
    for payload in [
        json!({ "kind": "track", "id": "track-1", "favorite": true }),
        json!({ "kind": "album", "id": "album-new", "favorite": true }),
        json!({ "kind": "artist", "id": "artist-1", "favorite": true }),
    ] {
        let req = with_cookie(
            json_request(axum::http::Method::POST, "/api/favorites", Some(payload)),
            &admin_cookie,
        );
        let (status, _, _) = app.json(req).await;
        assert_eq!(status, StatusCode::OK);
    }
    let (status, _, favorites) = app
        .json(with_cookie(
            axum::http::Request::get("/api/favorites")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(favorites["favorites"].as_array().unwrap().len(), 3);
    assert_eq!(favorites["tracks"][0]["id"], "track-1");
    assert_eq!(favorites["albums"][0]["id"], "album-new");
    assert_eq!(favorites["artists"][0]["id"], "artist-1");

    // Playlist résolue via Navidrome.
    let req = with_cookie(
        json_request(
            axum::http::Method::POST,
            "/api/playlists",
            Some(json!({ "name": "Mix", "track_ids": ["track-1", "track-2"] })),
        ),
        &admin_cookie,
    );
    let (status, _, playlist) = app.json(req).await;
    assert_eq!(status, StatusCode::CREATED);
    let playlist_id = playlist["id"].as_str().unwrap();
    let (status, _, detail) = app
        .json(with_cookie(
            axum::http::Request::get(format!("/api/playlists/{playlist_id}"))
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(detail["tracks"].as_array().unwrap().len(), 2);
    assert_eq!(detail["tracks_unavailable"], false);
    assert_eq!(detail["tracks"][0]["title"], "One More Time");

    // Système admin : ping, config masquée, cache.
    let (status, _, system) = app
        .json(with_cookie(
            axum::http::Request::get("/api/admin/system")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(system["checks"]["navidrome"]["status"], "ok");
    assert_eq!(system["checks"]["navidrome"]["configured"], true);
    assert_eq!(
        system["config"]["navidrome_service_password_configured"],
        true
    );
    assert!(system["cache"]["files"].as_u64().unwrap() >= 4);
    let serialized = system.to_string();
    assert!(!serialized.contains("service-password"));
    assert!(!serialized.contains("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="));

    // Scan Navidrome.
    let req = with_cookie(
        json_request(axum::http::Method::POST, "/api/admin/scan", None),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["scan_status"]["scanning"], true);
    assert_eq!(body["scan_status"]["count"], 42);

    // Purge du cache : les pochettes sont re-téléchargées ensuite.
    let req = with_cookie(
        json_request(axum::http::Method::POST, "/api/admin/cache/clear", None),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert!(body["removed_files"].as_u64().unwrap() >= 4);

    let cover_hits_before = mock.mock.cover_hits.load(Ordering::SeqCst);
    let response = app.send(cover_req()).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        mock.mock.cover_hits.load(Ordering::SeqCst),
        cover_hits_before + 1
    );

    // Audit des actions admin.
    let (status, _, audit) = app
        .json(with_cookie(
            axum::http::Request::get("/api/admin/audit?limit=100")
                .body(axum::body::Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    let actions: Vec<&str> = audit["entries"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|entry| entry["action"].as_str())
        .collect();
    assert!(actions.contains(&"library.scan"));
    assert!(actions.contains(&"cache.clear"));
}

#[tokio::test]
async fn lyrics_fall_back_to_lrclib_and_are_cached() {
    let mock_navidrome = spawn_mock().await;

    let lrclib_hits = Arc::new(AtomicUsize::new(0));
    let hits = lrclib_hits.clone();
    let lrclib_router = Router::new().route(
        "/api/get",
        get(move |Query(query): Query<HashMap<String, String>>| {
            let hits = hits.clone();
            async move {
                assert_eq!(
                    query.get("track_name").map(String::as_str),
                    Some("No Lyrics Song")
                );
                assert_eq!(
                    query.get("artist_name").map(String::as_str),
                    Some("Daft Punk")
                );
                hits.fetch_add(1, Ordering::SeqCst);
                Json(json!({
                    "id": 1,
                    "trackName": "No Lyrics Song",
                    "artistName": "Daft Punk",
                    "syncedLyrics": "[00:01.00]Hello there\n[00:03.50]General Kenobi",
                    "plainLyrics": "Hello there\nGeneral Kenobi"
                }))
            }
        }),
    );
    let lrclib_listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let lrclib_addr = lrclib_listener.local_addr().unwrap();
    let lrclib_handle = tokio::spawn(async move {
        let _ = axum::serve(lrclib_listener, lrclib_router).await;
    });

    let mut config = test_config(temp_cache_dir());
    config.navidrome_url = Some(mock_navidrome.base_url.clone());
    config.navidrome_service_password = Some("service-password".to_string());
    config.lrclib_url = format!("http://{lrclib_addr}");
    let app = TestApp::with_config(config).await;
    init_service_account(&app.state)
        .await
        .expect("initialisation compte de service");
    let (admin_cookie, _) = app.setup_and_login_admin().await;

    let req = || {
        with_cookie(
            axum::http::Request::get("/api/lyrics/track-no-lyrics")
                .body(Body::empty())
                .unwrap(),
            &admin_cookie,
        )
    };
    let (status, _, payload) = app.json(req()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(payload["lyrics"]["source"], "lrclib");
    assert_eq!(payload["lyrics"]["synced"], true);
    assert_eq!(payload["lyrics"]["lines"][0]["text"], "Hello there");
    assert_eq!(payload["lyrics"]["lines"][0]["start"], 1.0);
    assert_eq!(payload["lyrics"]["lines"][1]["start"], 3.5);
    assert_eq!(lrclib_hits.load(Ordering::SeqCst), 1);

    let (status, _, _) = app.json(req()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        lrclib_hits.load(Ordering::SeqCst),
        1,
        "paroles LRCLIB servies depuis le cache"
    );

    lrclib_handle.abort();
}

#[tokio::test]
async fn scrobble_records_history_without_navidrome() {
    let app = TestApp::new().await;
    let (admin_cookie, _) = app.setup_and_login_admin().await;

    let (status, _, body) = app
        .json(with_cookie(
            json_request(
                axum::http::Method::POST,
                "/api/scrobble",
                Some(json!({
                    "track_id": "track-local",
                    "album_id": "album-local",
                    "artist_id": "artist-local",
                    "position_seconds": 180,
                    "submission": true,
                    "completed": false
                })),
            ),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["ok"], true);
    assert!(body["play_id"].as_i64().is_some());

    let (status, _, history) = app
        .json(with_cookie(
            axum::http::Request::get("/api/history")
                .body(Body::empty())
                .unwrap(),
            &admin_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    let entries = history["history"].as_array().unwrap();
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0]["track_id"], "track-local");
    assert_eq!(entries[0]["completed"], false);
}
