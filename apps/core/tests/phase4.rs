//! Demandes de musique : recherche, quotas, validation et suivi avec un faux Lidarr.
mod common;

use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use axum::{
    Json, Router,
    body::Body,
    extract::{Path, Query, State},
    http::{HeaderMap, Method, Request, StatusCode},
    response::IntoResponse,
    routing::{get, post, put},
};
use common::{TestApp, json_request, temp_cache_dir, test_config, with_cookie};
use serde_json::{Value, json};
use sevenmi_core::{integrations::navidrome::init_service_account, requests};
use tokio::net::TcpListener;

const RAM: &str = "aa997ea0-2936-40bd-884d-3af8a0e064dc";
const TRON: &str = "bb997ea0-2936-40bd-884d-3af8a0e064dc";
const DISCOVERY: &str = "cc997ea0-2936-40bd-884d-3af8a0e064dc";
const ARTIST: &str = "dd997ea0-2936-40bd-884d-3af8a0e064dc";
const ALIVE: &str = "ee997ea0-2936-40bd-884d-3af8a0e064dc";
const API_KEY: &str = "lidarr-test-key";

#[derive(Default)]
struct World {
    /// Albums Lidarr : id → état.
    albums: HashMap<i64, Value>,
    queue: Vec<Value>,
    added: Vec<Value>,
    searches: Vec<i64>,
    monitor_calls: Vec<(i64, bool)>,
    unknown: Vec<String>,
    lidarr_down: bool,
    /// Albums présents dans Navidrome : (id, titre, artiste).
    library: Vec<(&'static str, &'static str, &'static str)>,
    scans: usize,
    musicbrainz_busy: usize,
    musicbrainz_hits: usize,
    musicbrainz_details_down: bool,
    lidarr_search_hits: usize,
}

type Shared = Arc<Mutex<World>>;

async fn serve(router: Router) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let _ = axum::serve(listener, router).await;
    });
    format!("http://{addr}")
}

fn release_group(id: &str, title: &str, kind: &str, secondary: Value) -> Value {
    json!({
        "id": id,
        "title": title,
        "score": 100,
        "primary-type": kind,
        "secondary-types": secondary,
        "first-release-date": "2013-05-17",
        "artist-credit": [{ "name": "Daft Punk", "joinphrase": "" }]
    })
}

fn catalogue() -> Vec<Value> {
    vec![
        release_group(TRON, "TRON: Legacy", "Album", json!(["Soundtrack"])),
        release_group(RAM, "Random Access Memories", "Album", json!([])),
        release_group(DISCOVERY, "Discovery", "Album", json!([])),
        release_group(ALIVE, "Alive 2007", "Album", json!(["Live"])),
    ]
}

/// Même album au format `album/lookup` de Lidarr.
fn lidarr_album(group: &Value) -> Value {
    json!({
        "title": group["title"],
        "foreignAlbumId": group["id"],
        "releaseDate": group["first-release-date"],
        "albumType": group["primary-type"],
        "secondaryTypes": group["secondary-types"],
        "artist": { "artistName": "Daft Punk", "foreignArtistId": ARTIST }
    })
}

async fn musicbrainz(world: Shared) -> String {
    let search = |State(world): State<Shared>, Query(query): Query<HashMap<String, String>>| async move {
        if query.get("artist").is_some_and(|id| id == ARTIST) {
            return Json(json!({ "release-groups": catalogue() })).into_response();
        }
        let mut world = world.lock().unwrap();
        world.musicbrainz_hits += 1;
        if world.musicbrainz_busy > 0 {
            world.musicbrainz_busy -= 1;
            return StatusCode::SERVICE_UNAVAILABLE.into_response();
        }
        assert!(
            query["query"].contains("releasegroup:\"daft\""),
            "{query:?}"
        );
        Json(json!({ "release-groups": catalogue() })).into_response()
    };
    let detail = |State(world): State<Shared>, Path(id): Path<String>| async move {
        if world.lock().unwrap().musicbrainz_details_down {
            return StatusCode::SERVICE_UNAVAILABLE.into_response();
        }
        match catalogue()
            .into_iter()
            .find(|group| group["id"] == id.as_str())
        {
            Some(group) => Json(group).into_response(),
            None => StatusCode::NOT_FOUND.into_response(),
        }
    };
    serve(
        Router::new()
            .route("/ws/2/release-group", get(search))
            .route(
                "/ws/2/artist",
                get(|| async { Json(json!({ "artists": [{ "id": ARTIST }] })) }),
            )
            .route("/ws/2/release-group/{id}", get(detail))
            .with_state(world),
    )
    .await
}

async fn navidrome(world: Shared) -> String {
    fn ok(mut root: Value) -> Json<Value> {
        root["status"] = json!("ok");
        root["version"] = json!("1.16.1");
        Json(json!({ "subsonic-response": root }))
    }
    fn album((id, title, artist): &(&'static str, &'static str, &'static str)) -> Value {
        json!({ "id": id, "name": title, "artist": artist, "artistId": "artist-1", "songCount": 1 })
    }
    let search = |State(world): State<Shared>, Query(query): Query<HashMap<String, String>>| async move {
        let term = query["query"].to_lowercase();
        let world = world.lock().unwrap();
        let albums: Vec<Value> = world
            .library
            .iter()
            .filter(|item| item.1.to_lowercase().contains(&term) || term.contains("daft"))
            .map(album)
            .collect();
        ok(json!({ "searchResult3": { "album": albums } }))
    };
    let scan = |State(world): State<Shared>| async move {
        world.lock().unwrap().scans += 1;
        ok(json!({ "scanStatus": { "scanning": true, "count": 1 } }))
    };
    let artist = |State(world): State<Shared>| async move {
        let albums: Vec<Value> = world.lock().unwrap().library.iter().map(album).collect();
        ok(json!({ "artist": {
            "id": "artist-1", "name": "Daft Punk", "musicBrainzId": "", "album": albums
        } }))
    };
    serve(
        Router::new()
            .route("/rest/getArtist.view", get(artist))
            .route("/rest/ping.view", get(|| async { ok(json!({})) }))
            .route("/rest/search3.view", get(search))
            .route("/rest/startScan.view", get(scan))
            .with_state(world),
    )
    .await
}

async fn lidarr(world: Shared) -> String {
    fn guard(world: &World, headers: &HeaderMap) -> Option<axum::response::Response> {
        if world.lidarr_down {
            return Some(StatusCode::BAD_GATEWAY.into_response());
        }
        assert_eq!(headers["x-api-key"], API_KEY);
        None
    }
    let list = |State(world): State<Shared>,
                headers: HeaderMap,
                Query(query): Query<HashMap<String, String>>| async move {
        let world = world.lock().unwrap();
        if let Some(response) = guard(&world, &headers) {
            return response;
        }
        let albums: Vec<&Value> = world
            .albums
            .values()
            .filter(|album| album["foreignAlbumId"] == query["foreignAlbumId"].as_str())
            .collect();
        Json(json!(albums)).into_response()
    };
    let add = |State(world): State<Shared>, headers: HeaderMap, Json(body): Json<Value>| async move {
        let mut world = world.lock().unwrap();
        if let Some(response) = guard(&world, &headers) {
            return response;
        }
        let id = 100 + world.albums.len() as i64;
        let album = json!({
            "id": id,
            "foreignAlbumId": body["foreignAlbumId"],
            "monitored": true,
            "statistics": { "trackFileCount": 0, "totalTrackCount": 13 }
        });
        world.added.push(body);
        world.albums.insert(id, album.clone());
        (StatusCode::CREATED, Json(album)).into_response()
    };
    let one = |State(world): State<Shared>, headers: HeaderMap, Path(id): Path<i64>| async move {
        let world = world.lock().unwrap();
        if let Some(response) = guard(&world, &headers) {
            return response;
        }
        match world.albums.get(&id) {
            Some(album) => Json(album.clone()).into_response(),
            None => (
                StatusCode::NOT_FOUND,
                Json(json!({ "message": "NotFound" })),
            )
                .into_response(),
        }
    };
    let lookup = |State(world): State<Shared>,
                  headers: HeaderMap,
                  Query(query): Query<HashMap<String, String>>| async move {
        let mut world = world.lock().unwrap();
        if let Some(response) = guard(&world, &headers) {
            return response;
        }
        let term = &query["term"];
        if let Some(mbid) = term.strip_prefix("lidarr:") {
            let found: Vec<Value> = if world.unknown.iter().any(|id| id == mbid) {
                Vec::new()
            } else {
                catalogue()
                    .iter()
                    .filter(|group| group["id"] == mbid)
                    .map(lidarr_album)
                    .collect()
            };
            return Json(json!(found)).into_response();
        }
        world.lidarr_search_hits += 1;
        let words: Vec<String> = term
            .to_lowercase()
            .split_whitespace()
            .map(str::to_string)
            .collect();
        let found: Vec<Value> = catalogue()
            .iter()
            .filter(|group| {
                let haystack = format!(
                    "{} daft punk",
                    group["title"].as_str().unwrap_or_default().to_lowercase()
                );
                words.iter().all(|word| haystack.contains(word))
            })
            .map(lidarr_album)
            .collect();
        Json(json!(found)).into_response()
    };
    let artist_lookup = |State(world): State<Shared>,
                         headers: HeaderMap,
                         Query(query): Query<HashMap<String, String>>| async move {
        let world = world.lock().unwrap();
        if let Some(response) = guard(&world, &headers) {
            return response;
        }
        if query["term"].to_lowercase().contains("daft") {
            Json(json!([{ "artistName": "Daft Punk", "foreignArtistId": ARTIST }])).into_response()
        } else {
            Json(json!([])).into_response()
        }
    };
    let monitor = |State(world): State<Shared>, headers: HeaderMap, Json(body): Json<Value>| async move {
        let mut world = world.lock().unwrap();
        if let Some(response) = guard(&world, &headers) {
            return response;
        }
        let id = body["albumIds"][0].as_i64().unwrap();
        let monitored = body["monitored"].as_bool().unwrap();
        world.monitor_calls.push((id, monitored));
        if let Some(album) = world.albums.get_mut(&id) {
            album["monitored"] = json!(monitored);
        }
        (StatusCode::ACCEPTED, Json(json!([]))).into_response()
    };
    let command = |State(world): State<Shared>, headers: HeaderMap, Json(body): Json<Value>| async move {
        let mut world = world.lock().unwrap();
        if let Some(response) = guard(&world, &headers) {
            return response;
        }
        assert_eq!(body["name"], "AlbumSearch");
        world.searches.push(body["albumIds"][0].as_i64().unwrap());
        (StatusCode::CREATED, Json(json!({ "id": 1 }))).into_response()
    };
    let queue = |State(world): State<Shared>, headers: HeaderMap| async move {
        let world = world.lock().unwrap();
        if let Some(response) = guard(&world, &headers) {
            return response;
        }
        Json(json!({ "totalRecords": world.queue.len(), "records": world.queue })).into_response()
    };
    let fixed = |value: Value| {
        get(
            move |State(world): State<Shared>, headers: HeaderMap| async move {
                let world = world.lock().unwrap();
                guard(&world, &headers).unwrap_or_else(|| Json(value).into_response())
            },
        )
    };
    serve(
        Router::new()
            .route("/api/v1/album", get(list).post(add))
            .route("/api/v1/album/lookup", get(lookup))
            .route("/api/v1/artist/lookup", get(artist_lookup))
            .route("/api/v1/album/monitor", put(monitor))
            .route("/api/v1/album/{id}", get(one))
            .route("/api/v1/command", post(command))
            .route("/api/v1/queue", get(queue))
            .route(
                "/api/v1/system/status",
                fixed(json!({ "version": "2.9.6" })),
            )
            .route(
                "/api/v1/qualityprofile",
                fixed(json!([{ "id": 4, "name": "Lossless" }, { "id": 5, "name": "Any" }])),
            )
            .route(
                "/api/v1/metadataprofile",
                fixed(json!([{ "id": 1, "name": "None" }, { "id": 2, "name": "Standard" }])),
            )
            .route(
                "/api/v1/rootfolder",
                fixed(
                    json!([{ "id": 1, "path": "/music", "accessible": true, "freeSpace": 5000 }]),
                ),
            )
            .with_state(world),
    )
    .await
}

struct Harness {
    app: TestApp,
    world: Shared,
    admin: String,
}

impl Harness {
    async fn new() -> Self {
        Self::with(|_| {}).await
    }

    async fn with(tweak: impl FnOnce(&mut sevenmi_core::config::Config)) -> Self {
        let world: Shared = Arc::default();
        world
            .lock()
            .unwrap()
            .library
            .push(("nav-discovery", "Discovery", "Daft Punk"));
        let mut config = test_config(temp_cache_dir());
        config.navidrome_url = Some(navidrome(world.clone()).await);
        config.navidrome_service_password = Some("service-password".to_string());
        config.musicbrainz_url = musicbrainz(world.clone()).await;
        config.lidarr_url = Some(lidarr(world.clone()).await);
        config.lidarr_api_key = Some(API_KEY.to_string());
        tweak(&mut config);
        let app = TestApp::with_config(config).await;
        init_service_account(&app.state).await.unwrap();
        let (admin, _) = app.setup_and_login_admin().await;
        Self { app, world, admin }
    }

    async fn call(
        &self,
        method: Method,
        uri: &str,
        cookie: &str,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let (status, _, body) = self
            .app
            .json(with_cookie(json_request(method, uri, body), cookie))
            .await;
        (status, body)
    }

    async fn get(&self, uri: &str, cookie: &str) -> Value {
        let (status, body) = self.call(Method::GET, uri, cookie, None).await;
        assert_eq!(status, StatusCode::OK, "{uri}: {body}");
        body
    }

    async fn request(&self, cookie: &str, mbid: &str) -> (StatusCode, Value) {
        self.call(
            Method::POST,
            "/api/requests",
            cookie,
            Some(json!({ "mbid": mbid })),
        )
        .await
    }

    async fn member(&self, username: &str, quota: Option<i64>) -> String {
        let password = format!("{username}-password-123");
        let (status, body) = self
            .call(
                Method::POST,
                "/api/admin/users",
                &self.admin,
                Some(json!({
                    "username": username, "password": password, "request_quota": quota
                })),
            )
            .await;
        assert_eq!(status, StatusCode::CREATED, "{body}");
        let (_, headers, _) = self
            .app
            .json(json_request(
                Method::POST,
                "/api/auth/login",
                Some(json!({ "username": username, "password": password })),
            ))
            .await;
        common::session_cookie(&headers).unwrap()
    }

    async fn settings(&self, value: Value) {
        let (status, body) = self
            .call(
                Method::PUT,
                "/api/admin/requests/settings",
                &self.admin,
                Some(value),
            )
            .await;
        assert_eq!(status, StatusCode::OK, "{body}");
    }

    async fn sync(&self) {
        requests::sync(&self.app.state).await.unwrap();
    }

    /// Première demande visible de ce compte.
    async fn first(&self, cookie: &str) -> Value {
        self.get("/api/requests", cookie).await["requests"][0].clone()
    }

    fn world<T>(&self, action: impl FnOnce(&mut World) -> T) -> T {
        action(&mut self.world.lock().unwrap())
    }
}

#[tokio::test]
async fn search_goes_through_lidarr_and_is_cached() {
    let h = Harness::new().await;
    let body = h
        .get("/api/requests/search?q=daft%20format:flac", &h.admin)
        .await;
    let albums = body["albums"].as_array().unwrap();
    // L'album studio passe devant la bande originale, à score égal.
    assert_eq!(albums[0]["title"], "Random Access Memories");
    assert_eq!(albums[0]["artist"], "Daft Punk");
    assert_eq!(albums[0]["year"], 2013);
    assert_eq!(albums[0]["available"], false);
    assert_eq!(albums[0]["request_state"], Value::Null);
    assert_eq!(albums[2]["mbid"], TRON);
    let discovery = albums.iter().find(|a| a["mbid"] == DISCOVERY).unwrap();
    assert_eq!(discovery["available"], true);
    assert_eq!(discovery["album_id"], "nav-discovery");
    assert_eq!(h.world(|w| w.lidarr_search_hits), 1);
    assert_eq!(
        h.world(|w| w.musicbrainz_hits),
        0,
        "Lidarr sert la recherche sans appeler MusicBrainz"
    );

    h.get("/api/requests/search?q=DAFT", &h.admin).await;
    assert_eq!(
        h.world(|w| w.lidarr_search_hits),
        1,
        "la recherche est en cache"
    );

    // L'album trouvé se demande même si MusicBrainz ne répond plus.
    h.world(|w| w.musicbrainz_details_down = true);
    let (status, body) = h.request(&h.admin, RAM).await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    assert_eq!(body["request"]["title"], "Random Access Memories");
    assert_eq!(body["request"]["artist"], "Daft Punk");
}

#[tokio::test]
async fn search_falls_back_to_busy_musicbrainz_when_lidarr_fails() {
    let h = Harness::new().await;
    h.world(|w| {
        w.lidarr_down = true;
        w.musicbrainz_busy = 3;
    });
    let body = h
        .get("/api/requests/search?q=daft%20format:flac", &h.admin)
        .await;
    let albums = body["albums"].as_array().unwrap();
    assert_eq!(albums[0]["title"], "Random Access Memories");
    assert_eq!(albums.len(), 4);
    assert_eq!(
        h.world(|w| w.musicbrainz_hits),
        4,
        "trois essais refusés puis un réussi"
    );
    assert_eq!(h.world(|w| w.lidarr_search_hits), 0);
}

/// Réécrit le cache de recherche « daft » en entrée expirée avec un titre témoin.
fn make_search_cache_stale(h: &Harness, title: &str) -> std::path::PathBuf {
    let key = sevenmi_core::crypto::sha256_hex("daft");
    let path = h
        .app
        .state
        .config
        .cache_dir
        .join("metadata")
        .join(format!("search-{}.json", &key[..32]));
    let raw = std::fs::read_to_string(&path).expect("cache de recherche");
    let mut cached: Value = serde_json::from_str(&raw).unwrap();
    cached["albums"][0]["title"] = json!(title);
    cached["fetched_at"] = json!(1);
    std::fs::write(&path, serde_json::to_vec(&cached).unwrap()).unwrap();
    path
}

#[tokio::test]
async fn stale_search_cache_is_served_immediately_and_refreshed_in_background() {
    let h = Harness::new().await;
    h.get("/api/requests/search?q=daft", &h.admin).await;
    assert_eq!(h.world(|w| w.lidarr_search_hits), 1);
    let path = make_search_cache_stale(&h, "Titre en cache");

    let body = h.get("/api/requests/search?q=daft", &h.admin).await;
    assert_eq!(
        body["albums"][0]["title"], "Titre en cache",
        "l'entrée expirée est servie sans attendre le réseau"
    );

    let mut refreshed = false;
    for _ in 0..100 {
        if let Ok(raw) = std::fs::read_to_string(&path)
            && let Ok(value) = serde_json::from_str::<Value>(&raw)
            && value["fetched_at"].as_i64().unwrap_or(0) > 1
        {
            refreshed = true;
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    assert!(
        refreshed,
        "le rafraîchissement en arrière-plan a réécrit le cache"
    );

    let body = h.get("/api/requests/search?q=daft", &h.admin).await;
    assert_eq!(body["albums"][0]["title"], "Random Access Memories");
    assert_eq!(h.world(|w| w.lidarr_search_hits), 2);
}

#[tokio::test]
async fn stale_search_cache_survives_a_provider_outage() {
    let h = Harness::new().await;
    h.get("/api/requests/search?q=daft", &h.admin).await;
    make_search_cache_stale(&h, "Titre en cache");
    h.world(|w| {
        w.lidarr_down = true;
        w.musicbrainz_busy = 100;
    });

    let started = Instant::now();
    let body = h.get("/api/requests/search?q=daft", &h.admin).await;
    assert_eq!(body["albums"][0]["title"], "Titre en cache");
    assert!(
        started.elapsed() < Duration::from_secs(1),
        "pas de nouvelles tentatives bloquantes quand un cache expiré existe"
    );
}

#[tokio::test]
async fn request_goes_from_lidarr_to_the_library() {
    let h = Harness::new().await;
    let (status, body) = h.request(&h.admin, RAM).await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    assert_eq!(body["request"]["state"], "requested");
    assert_eq!(body["request"]["title"], "Random Access Memories");

    h.sync().await;
    h.world(|w| {
        assert_eq!(w.added.len(), 1);
        let sent = &w.added[0];
        assert_eq!(sent["foreignAlbumId"], RAM);
        assert_eq!(sent["artist"]["qualityProfileId"], 4);
        assert_eq!(
            sent["artist"]["metadataProfileId"], 2,
            "le profil « None » est ignoré"
        );
        assert_eq!(sent["artist"]["rootFolderPath"], "/music");
        assert_eq!(
            sent["artist"]["addOptions"]["albumsToMonitor"],
            json!([RAM])
        );
        w.queue = vec![json!({
            "albumId": 100, "size": 1000.0, "sizeleft": 250.0,
            "status": "downloading", "trackedDownloadState": "downloading"
        })];
    });
    h.sync().await;
    let job = h.first(&h.admin).await;
    assert_eq!(
        (&job["state"], &job["progress"]),
        (&json!("processing"), &json!(75))
    );

    // Importé par Lidarr, mais Navidrome ne le connaît pas encore.
    h.world(|w| {
        w.queue.clear();
        w.albums.get_mut(&100).unwrap()["statistics"] =
            json!({ "trackFileCount": 13, "totalTrackCount": 13 });
    });
    h.sync().await;
    h.sync().await;
    assert_eq!(h.first(&h.admin).await["state"], "processing");
    assert_eq!(
        h.world(|w| w.scans),
        1,
        "un seul scan demandé, pas un par passage"
    );

    h.world(|w| {
        w.library
            .push(("nav-ram", "Random Access Memories", "Daft Punk"))
    });
    h.sync().await;
    let job = h.first(&h.admin).await;
    assert_eq!(job["state"], "available");
    assert_eq!(job["album_id"], "nav-ram");
    assert_eq!(h.world(|w| w.added.len()), 1, "jamais ajouté deux fois");

    let (status, body) = h.request(&h.admin, RAM).await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"]["details"]["album_id"], "nav-ram");

    // Supprimé de la bibliothèque : on peut le redemander.
    h.world(|w| w.library.retain(|item| item.0 != "nav-ram"));
    let (status, body) = h.request(&h.admin, RAM).await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    assert_eq!(body["request"]["state"], "requested");
}

#[tokio::test]
async fn followed_releases_show_missing_albums_even_without_musicbrainz_tags() {
    let h = Harness::new().await;
    let (status, _) = h
        .call(
            Method::POST,
            "/api/follows",
            &h.admin,
            Some(json!({ "artist_id": "artist-1" })),
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    h.request(&h.admin, RAM).await;

    let feed = h.get("/api/follows/releases", &h.admin).await;
    assert_eq!(feed["warnings"], json!([]));
    let find = |title: &str| {
        let releases = feed["releases"].as_array().unwrap();
        let mut found = releases.iter().filter(|release| release["title"] == title);
        let release = found.next().unwrap().clone();
        assert!(found.next().is_none(), "{title} en double");
        release
    };
    assert_eq!(find("Discovery")["available"], true);
    assert_eq!(find("TRON: Legacy")["request_state"], Value::Null);
    let requested = find("Random Access Memories");
    assert_eq!(requested["available"], false);
    assert_eq!(requested["request_state"], "requested");
    assert_eq!(
        requested["artwork_url"],
        format!("/api/requests/cover/{RAM}")
    );
}

#[tokio::test]
async fn invalid_or_already_owned_albums_are_refused() {
    let h = Harness::new().await;
    let (status, _) = h.request(&h.admin, "../../system/status").await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    let (status, _) = h
        .request(&h.admin, "dd997ea0-2936-40bd-884d-3af8a0e064dc")
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, body) = h.request(&h.admin, DISCOVERY).await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"]["code"], "already_available");
}

#[tokio::test]
async fn requests_are_shared_but_private() {
    let h = Harness::new().await;
    let alice = h.member("alice", None).await;
    let bob = h.member("bob", None).await;
    let carol = h.member("carol", None).await;
    let (_, body) = h.request(&alice, RAM).await;
    let id = body["request"]["id"].as_str().unwrap().to_string();
    let (status, body) = h.request(&alice, RAM).await;
    assert_eq!(
        (status, &body["error"]["code"]),
        (StatusCode::CONFLICT, &json!("already_requested"))
    );
    let (status, body) = h.request(&bob, RAM).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(body["request"]["id"], id.as_str(), "même demande partagée");
    h.sync().await;
    assert_eq!(h.world(|w| w.added.len()), 1);

    let uri = format!("/api/requests/{id}");
    assert_eq!(h.get("/api/requests", &carol).await["requests"], json!([]));
    assert_eq!(
        h.call(Method::GET, &uri, &carol, None).await.0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        h.call(Method::DELETE, &uri, &carol, None).await.0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        h.call(Method::GET, "/api/admin/requests", &alice, None)
            .await
            .0,
        StatusCode::FORBIDDEN
    );
    let own = h.first(&alice).await;
    assert!(own.get("requested_by").is_none() && own.get("error_detail").is_none());
    let admin = h.get("/api/admin/requests", &h.admin).await;
    assert_eq!(
        admin["requests"][0]["requested_by"],
        json!(["alice", "bob"])
    );

    // Alice se retire : la demande de Bob continue.
    assert_eq!(
        h.call(Method::DELETE, &uri, &alice, None).await.0,
        StatusCode::OK
    );
    assert_eq!(h.first(&bob).await["state"], "requested");
    assert!(h.world(|w| w.monitor_calls.is_empty()));
    // Le dernier demandeur part : Lidarr arrête de chercher.
    assert_eq!(
        h.call(Method::DELETE, &uri, &bob, None).await.0,
        StatusCode::OK
    );
    assert_eq!(h.world(|w| w.monitor_calls.clone()), vec![(100, false)]);
    let admin = h.get("/api/admin/requests", &h.admin).await;
    assert_eq!(admin["requests"][0]["state"], "cancelled");
}

#[tokio::test]
async fn deleting_a_user_keeps_the_request_of_the_others() {
    let h = Harness::new().await;
    let alice = h.member("alice", None).await;
    let bob = h.member("bob", None).await;
    h.request(&alice, RAM).await;
    h.request(&bob, RAM).await;
    let users = h.get("/api/admin/users?search=alice", &h.admin).await;
    let uri = format!(
        "/api/admin/users/{}",
        users["users"][0]["id"].as_str().unwrap()
    );
    assert_eq!(
        h.call(Method::DELETE, &uri, &h.admin, None).await.0,
        StatusCode::OK
    );
    assert_eq!(h.first(&bob).await["state"], "requested");
}

#[tokio::test]
async fn quota_limits_running_requests_then_a_time_window() {
    let h = Harness::new().await;
    let alice = h.member("alice", Some(1)).await;
    let (_, body) = h.request(&alice, RAM).await;
    let id = body["request"]["id"].as_str().unwrap().to_string();
    let (status, body) = h.request(&alice, TRON).await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(body["error"]["code"], "quota_exceeded");
    assert_eq!(
        body["error"]["details"],
        json!({ "limit": 1, "used": 1, "period": "active" })
    );

    // « En cours » : annuler libère la place.
    h.call(Method::DELETE, &format!("/api/requests/{id}"), &alice, None)
        .await;
    let access = h.get("/api/requests", &alice).await["access"].clone();
    assert_eq!(access["quota"]["used"], 0);
    // « Par jour » : la demande annulée compte encore.
    h.settings(json!({ "quota_period": "day" })).await;
    assert_eq!(
        h.request(&alice, TRON).await.0,
        StatusCode::TOO_MANY_REQUESTS
    );
    sqlx::query("UPDATE request_watchers SET requested_at = requested_at - 90000")
        .execute(&h.app.state.db)
        .await
        .unwrap();
    // Plus de 24 h après, mais toujours dans la semaine.
    h.settings(json!({ "quota_period": "week" })).await;
    assert_eq!(
        h.request(&alice, TRON).await.0,
        StatusCode::TOO_MANY_REQUESTS
    );
    h.settings(json!({ "quota_period": "day" })).await;
    assert_eq!(h.request(&alice, TRON).await.0, StatusCode::CREATED);
}

#[tokio::test]
async fn concurrent_requests_cannot_exceed_the_quota() {
    let h = Harness::new().await;
    let alice = h.member("alice", Some(1)).await;
    let (first, second) = tokio::join!(h.request(&alice, RAM), h.request(&alice, TRON));
    let mut statuses = [first.0, second.0];
    statuses.sort();
    assert_eq!(
        statuses,
        [StatusCode::CREATED, StatusCode::TOO_MANY_REQUESTS]
    );
}

#[tokio::test]
async fn approval_is_optional_and_admins_skip_it() {
    let h = Harness::new().await;
    h.settings(json!({ "require_approval": true })).await;
    let alice = h.member("alice", None).await;
    let (_, body) = h.request(&alice, RAM).await;
    assert_eq!(body["request"]["state"], "pending_approval");
    assert!(body["access"].get("pending_approvals").is_none());
    let access = h.get("/api/requests", &h.admin).await["access"].clone();
    assert_eq!(access["pending_approvals"], 1);
    let id = body["request"]["id"].as_str().unwrap().to_string();
    h.sync().await;
    assert!(
        h.world(|w| w.added.is_empty()),
        "rien n'est envoyé avant l'accord"
    );

    let action = |name: &str| format!("/api/admin/requests/{id}/{name}");
    assert_eq!(
        h.call(Method::POST, &action("approve"), &alice, None)
            .await
            .0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        h.call(Method::POST, &action("reject"), &h.admin, None)
            .await
            .0,
        StatusCode::OK
    );
    assert_eq!(h.first(&alice).await["state"], "rejected");
    assert_eq!(
        h.call(Method::POST, &action("approve"), &h.admin, None)
            .await
            .0,
        StatusCode::CONFLICT
    );

    // Redemandé, puis accepté.
    assert_eq!(
        h.request(&alice, RAM).await.1["request"]["state"],
        "pending_approval"
    );
    assert_eq!(
        h.call(Method::POST, &action("approve"), &h.admin, None)
            .await
            .0,
        StatusCode::OK
    );
    h.sync().await;
    assert_eq!(h.world(|w| w.added.len()), 1);
    let audit = h.get("/api/admin/audit", &h.admin).await.to_string();
    assert!(audit.contains("request.approve") && audit.contains("request.reject"));

    assert_eq!(
        h.request(&h.admin, TRON).await.1["request"]["state"],
        "requested"
    );
}

#[tokio::test]
async fn admin_only_can_be_forced_by_the_environment() {
    let h = Harness::with(|config| config.requests_admin_only = true).await;
    h.settings(json!({ "admin_only": false })).await;
    let alice = h.member("alice", None).await;
    let (status, body) = h.request(&alice, RAM).await;
    assert_eq!(
        (status, &body["error"]["code"]),
        (StatusCode::FORBIDDEN, &json!("requests_admin_only"))
    );
    assert_eq!(
        h.get("/api/requests", &alice).await["access"]["can_request"],
        false
    );
    assert_eq!(h.request(&h.admin, RAM).await.0, StatusCode::CREATED);
}

#[tokio::test]
async fn outages_keep_the_request_and_failures_can_be_retried() {
    let h = Harness::new().await;
    h.world(|w| w.lidarr_down = true);
    h.request(&h.admin, RAM).await;
    h.sync().await;
    let job = h.first(&h.admin).await;
    assert_eq!(
        (&job["state"], &job["error_code"]),
        (&json!("requested"), &json!("lidarr_unreachable"))
    );

    h.world(|w| w.lidarr_down = false);
    h.sync().await;
    assert_eq!(h.first(&h.admin).await["error_code"], Value::Null);

    h.world(|w| {
        w.queue = vec![json!({
            "albumId": 100, "trackedDownloadState": "downloadFailed", "errorMessage": "/secret/path"
        })];
    });
    h.sync().await;
    let job = h.first(&h.admin).await;
    assert_eq!(
        (&job["state"], &job["error_code"]),
        (&json!("failed"), &json!("download_failed"))
    );
    let admin = h.get("/api/admin/requests?state=failed", &h.admin).await;
    assert_eq!(admin["requests"][0]["error_detail"], "/secret/path");

    // La panne ne masque pas la vraie raison d'un échec.
    h.world(|w| w.lidarr_down = true);
    h.sync().await;
    assert_eq!(h.first(&h.admin).await["error_code"], "download_failed");

    h.world(|w| {
        w.lidarr_down = false;
        w.queue.clear();
    });
    let uri = format!("/api/requests/{}/retry", job["id"].as_str().unwrap());
    assert_eq!(
        h.call(Method::POST, &uri, &h.admin, None).await.0,
        StatusCode::OK
    );
    h.sync().await;
    assert_eq!(
        h.world(|w| (w.searches.clone(), w.added.len())),
        (vec![100], 1)
    );
    assert_eq!(h.first(&h.admin).await["state"], "requested");
}

#[tokio::test]
async fn albums_unknown_to_lidarr_fail_and_foreign_monitoring_is_respected() {
    let h = Harness::new().await;
    h.world(|w| {
        w.unknown.push(TRON.to_string());
        w.albums.insert(
            7,
            json!({ "id": 7, "foreignAlbumId": RAM, "monitored": true }),
        );
    });
    h.request(&h.admin, TRON).await;
    h.sync().await;
    assert_eq!(h.first(&h.admin).await["error_code"], "lidarr_not_found");

    // Album déjà surveillé par l'admin Lidarr : annuler ici ne doit pas l'arrêter.
    let (_, body) = h.request(&h.admin, RAM).await;
    h.sync().await;
    assert_eq!(h.world(|w| w.searches.clone()), vec![7]);
    let uri = format!("/api/requests/{}", body["request"]["id"].as_str().unwrap());
    assert_eq!(
        h.call(Method::DELETE, &uri, &h.admin, None).await.0,
        StatusCode::OK
    );
    assert!(h.world(|w| w.monitor_calls.is_empty() && w.added.is_empty()));
}

#[tokio::test]
async fn connection_test_lists_choices_and_never_leaks_the_key() {
    let h = Harness::new().await;
    let body = h.get("/api/admin/requests/lidarr", &h.admin).await;
    assert_eq!(
        (&body["ok"], &body["version"]),
        (&json!(true), &json!("2.9.6"))
    );
    assert_eq!(body["root_folders"][0]["path"], "/music");
    h.world(|w| w.lidarr_down = true);
    let body = h.get("/api/admin/requests/lidarr", &h.admin).await;
    assert_eq!(
        (&body["configured"], &body["ok"]),
        (&json!(true), &json!(false))
    );
    let system = h.get("/api/admin/system", &h.admin).await;
    assert_eq!(system["checks"]["lidarr"]["status"], "error");
    assert!(!format!("{body}{system}").contains(API_KEY));
}

#[tokio::test]
async fn everything_is_quiet_without_lidarr() {
    let h = Harness::with(|config| config.lidarr_api_key = None).await;
    let (status, body) = h.request(&h.admin, RAM).await;
    assert_eq!(
        (status, &body["error"]["code"]),
        (
            StatusCode::SERVICE_UNAVAILABLE,
            &json!("lidarr_not_configured")
        )
    );
    let access = h.get("/api/requests", &h.admin).await["access"].clone();
    assert_eq!(
        (&access["lidarr_configured"], &access["can_request"]),
        (&json!(false), &json!(false))
    );
    h.sync().await;
}

#[derive(Default)]
struct CoverHits {
    caa: usize,
    itunes: usize,
    itunes_image: usize,
    deezer: usize,
    deezer_image: usize,
}

fn host_base(headers: &HeaderMap) -> String {
    let host = headers
        .get("host")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("127.0.0.1");
    format!("http://{host}")
}

#[tokio::test]
async fn remote_covers_prefer_high_resolution_and_fall_back_when_missing() {
    let hits: Arc<Mutex<CoverHits>> = Arc::default();

    let caa_counter = hits.clone();
    let covers = serve(Router::new().route(
        "/release-group/{mbid}/front-1200",
        get(move |Path(mbid): Path<String>| {
            caa_counter.lock().unwrap().caa += 1;
            async move {
                match mbid.as_str() {
                    RAM => ([("content-type", "image/jpeg")], "CAA-1200").into_response(),
                    TRON => ([("content-type", "text/html")], "<html>").into_response(),
                    _ => StatusCode::NOT_FOUND.into_response(),
                }
            }
        }),
    ))
    .await;

    let itunes_counter = hits.clone();
    let itunes_search = move |headers: HeaderMap, Query(query): Query<HashMap<String, String>>| {
        let counter = itunes_counter.clone();
        async move {
            counter.lock().unwrap().itunes += 1;
            let term = query["term"].to_lowercase();
            if term.contains("discovery") {
                let base = host_base(&headers);
                Json(json!({
                    "resultCount": 1,
                    "results": [{
                        "collectionName": "Discovery",
                        "artistName": "Daft Punk",
                        "artworkUrl100": format!("{base}/art/100x100bb.jpg")
                    }]
                }))
            } else {
                Json(json!({ "resultCount": 0, "results": [] }))
            }
        }
    };
    let itunes_image_counter = hits.clone();
    let itunes = serve(Router::new().route("/search", get(itunes_search)).route(
        "/art/{file}",
        get(move |Path(file): Path<String>| {
            let counter = itunes_image_counter.clone();
            async move {
                if file != "2000x2000bb.jpg" {
                    return StatusCode::NOT_FOUND.into_response();
                }
                counter.lock().unwrap().itunes_image += 1;
                ([("content-type", "image/png")], "ITUNES-2000").into_response()
            }
        }),
    ))
    .await;

    let deezer_counter = hits.clone();
    let deezer_search = move |headers: HeaderMap, Query(query): Query<HashMap<String, String>>| {
        let counter = deezer_counter.clone();
        async move {
            counter.lock().unwrap().deezer += 1;
            let term = query["q"].to_lowercase();
            if term.contains("alive") {
                let base = host_base(&headers);
                Json(json!({
                    "data": [{
                        "title": "Alive 2007",
                        "artist": { "name": "Daft Punk" },
                        "cover_xl": format!("{base}/dzxl.jpg"),
                        "cover_big": format!("{base}/dz500.jpg")
                    }]
                }))
            } else {
                Json(json!({ "data": [] }))
            }
        }
    };
    let deezer_image_counter = hits.clone();
    let deezer = serve(
        Router::new()
            .route("/search/album", get(deezer_search))
            .route(
                "/dzxl.jpg",
                get(move || {
                    let counter = deezer_image_counter.clone();
                    async move {
                        counter.lock().unwrap().deezer_image += 1;
                        ([("content-type", "image/jpeg")], "DEEZER-XL").into_response()
                    }
                }),
            ),
    )
    .await;

    let h = Harness::with(|config| {
        config.coverart_url = covers;
        config.itunes_url = itunes;
        config.deezer_url = deezer;
    })
    .await;
    let fetch = |mbid: &'static str| {
        let request = with_cookie(
            Request::get(format!("/api/requests/cover/{mbid}"))
                .body(Body::empty())
                .unwrap(),
            &h.admin,
        );
        h.app.send(request)
    };

    for _ in 0..2 {
        // Cover Art Archive en 1200 px.
        let response = fetch(RAM).await;
        assert_eq!(response.headers()["content-type"], "image/jpeg");
        assert_eq!(common::response_bytes(response).await, b"CAA-1200");
        // CAA absent : repli iTunes en 2000 px.
        let response = fetch(DISCOVERY).await;
        assert_eq!(response.headers()["content-type"], "image/png");
        assert_eq!(common::response_bytes(response).await, b"ITUNES-2000");
        // CAA et iTunes absents : repli Deezer en 1000 px.
        let response = fetch(ALIVE).await;
        assert_eq!(response.headers()["content-type"], "image/jpeg");
        assert_eq!(common::response_bytes(response).await, b"DEEZER-XL");
        // Introuvable partout : absence mise en cache.
        assert_eq!(fetch(ARTIST).await.status(), StatusCode::NOT_FOUND);
    }
    {
        let counts = hits.lock().unwrap();
        assert_eq!(
            counts.caa, 4,
            "les pochettes trouvées et absentes sont en cache"
        );
        assert_eq!(counts.itunes, 2);
        assert_eq!(counts.itunes_image, 1);
        assert_eq!(counts.deezer, 1);
        assert_eq!(counts.deezer_image, 1);
    }

    // CAA en panne (HTML) sans autre source : erreur, jamais mise en cache en absence.
    for _ in 0..2 {
        assert_eq!(fetch(TRON).await.status(), StatusCode::BAD_GATEWAY);
    }
    {
        let counts = hits.lock().unwrap();
        assert_eq!(counts.caa, 6);
        assert_eq!(counts.itunes, 4);
        assert_eq!(counts.deezer, 3);
    }
    assert_eq!(fetch("not-a-uuid").await.status(), StatusCode::BAD_REQUEST);
}
