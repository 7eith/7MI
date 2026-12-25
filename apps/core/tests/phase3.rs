mod common;

use std::{
    collections::HashMap,
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
};

use axum::{
    Json, Router,
    body::Body,
    extract::{Query, State},
    http::{Method, Request, StatusCode},
    routing::get,
};
use common::{TestApp, json_request, temp_cache_dir, test_config, with_cookie};
use serde_json::{Value, json};
use sevenmi_core::integrations::navidrome::init_service_account;
use tokio::net::TcpListener;

#[derive(Default)]
struct MockNavidrome {
    random_songs_hits: AtomicUsize,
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

fn raw_album(id: &str, name: &str, artist: &str, artist_id: &str, year: i64, genre: &str) -> Value {
    json!({
        "id": id,
        "name": name,
        "artist": artist,
        "artistId": artist_id,
        "coverArt": format!("cover-{id}"),
        "songCount": 2,
        "duration": 420,
        "year": year,
        "genre": genre,
        "playCount": 4,
        "created": format!("{year}-05-17T00:00:00Z")
    })
}

#[allow(clippy::too_many_arguments)]
fn raw_song(
    id: &str,
    title: &str,
    album: &str,
    album_id: &str,
    artist: &str,
    artist_id: &str,
    year: i64,
    genre: &str,
    suffix: &str,
) -> Value {
    json!({
        "id": id,
        "title": title,
        "album": album,
        "albumId": album_id,
        "artist": artist,
        "artistId": artist_id,
        "albumArtist": artist,
        "track": 1,
        "discNumber": 1,
        "year": year,
        "genre": genre,
        "duration": 210,
        "bitRate": 900,
        "size": 20_000_000,
        "contentType": if suffix == "flac" { "audio/flac" } else { "audio/mpeg" },
        "suffix": suffix,
        "coverArt": format!("cover-{album_id}"),
        "playCount": 1
    })
}

fn songs() -> Vec<Value> {
    vec![
        raw_song(
            "track-1",
            "One More Time",
            "Discovery",
            "album-new",
            "Daft Punk",
            "artist-1",
            2001,
            "Electronic",
            "flac",
        ),
        raw_song(
            "track-2",
            "Aerodynamic",
            "Discovery",
            "album-new",
            "Daft Punk",
            "artist-1",
            2001,
            "Electronic",
            "mp3",
        ),
        raw_song(
            "track-3",
            "Around the World",
            "Homework",
            "album-homework",
            "Daft Punk",
            "artist-1",
            1997,
            "Electronic",
            "flac",
        ),
        raw_song(
            "track-4",
            "Da Funk",
            "Homework",
            "album-homework",
            "Daft Punk",
            "artist-1",
            1997,
            "Electronic",
            "mp3",
        ),
        raw_song(
            "track-5",
            "Rock One",
            "Rock Album",
            "album-rock",
            "The Rockers",
            "artist-2",
            2005,
            "Rock",
            "flac",
        ),
        raw_song(
            "track-6",
            "Rock Two",
            "Rock Album",
            "album-rock",
            "The Rockers",
            "artist-2",
            2005,
            "Rock",
            "mp3",
        ),
    ]
}

fn albums() -> Vec<Value> {
    vec![
        raw_album(
            "album-new",
            "Discovery",
            "Daft Punk",
            "artist-1",
            2001,
            "Electronic",
        ),
        raw_album(
            "album-homework",
            "Homework",
            "Daft Punk",
            "artist-1",
            1997,
            "Electronic",
        ),
        raw_album(
            "album-rock",
            "Rock Album",
            "The Rockers",
            "artist-2",
            2005,
            "Rock",
        ),
    ]
}

async fn spawn_navidrome_mock() -> MockServer {
    let mock = Arc::new(MockNavidrome::default());
    let router = Router::new()
        .route(
            "/rest/ping.view",
            get(|State(_m): State<Arc<MockNavidrome>>| async move { ok(json!({})) }),
        )
        .route("/rest/getArtists.view", get(mock_artists))
        .route("/rest/getAlbumList2.view", get(mock_album_list))
        .route("/rest/getAlbum.view", get(mock_album))
        .route("/rest/getArtist.view", get(mock_artist))
        .route("/rest/getSong.view", get(mock_song))
        .route("/rest/getRandomSongs.view", get(mock_random_songs))
        .route("/rest/getSimilarSongs2.view", get(mock_similar_songs))
        .route("/rest/getCoverArt.view", get(mock_cover))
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

async fn mock_artists() -> Json<Value> {
    ok(json!({
        "artists": {
            "index": [
                {
                    "name": "D",
                    "artist": [{
                        "id": "artist-1",
                        "name": "Daft Punk",
                        "coverArt": "artist-1-cover",
                        "albumCount": 2,
                        "musicBrainzId": "mbid-daft-punk"
                    }]
                },
                {
                    "name": "T",
                    "artist": [{
                        "id": "artist-2",
                        "name": "The Rockers",
                        "albumCount": 1
                    }]
                }
            ]
        }
    }))
}

async fn mock_album_list(Query(query): Query<HashMap<String, String>>) -> Json<Value> {
    let offset: usize = query
        .get("offset")
        .and_then(|value| value.parse().ok())
        .unwrap_or(0);
    let size: usize = query
        .get("size")
        .and_then(|value| value.parse().ok())
        .unwrap_or(100);
    let all = albums();
    let page: Vec<Value> = all.into_iter().skip(offset).take(size).collect();
    ok(json!({ "albumList2": { "album": page } }))
}

async fn mock_album(Query(query): Query<HashMap<String, String>>) -> Json<Value> {
    let id = query.get("id").map(String::as_str).unwrap_or_default();
    let Some(mut album) = albums()
        .into_iter()
        .find(|album| album["id"].as_str() == Some(id))
    else {
        return failed(70, "Album not found");
    };
    let album_songs: Vec<Value> = songs()
        .into_iter()
        .filter(|song| song["albumId"].as_str() == Some(id))
        .collect();
    album["song"] = json!(album_songs);
    ok(json!({ "album": album }))
}

async fn mock_artist(Query(query): Query<HashMap<String, String>>) -> Json<Value> {
    match query.get("id").map(String::as_str) {
        Some("artist-1") => ok(json!({
            "artist": {
                "id": "artist-1",
                "name": "Daft Punk",
                "coverArt": "artist-1-cover",
                "albumCount": 2,
                "musicBrainzId": "mbid-daft-punk",
                "album": albums().into_iter().filter(|album| album["artistId"] == json!("artist-1")).collect::<Vec<_>>()
            }
        })),
        Some("artist-2") => ok(json!({
            "artist": {
                "id": "artist-2",
                "name": "The Rockers",
                "albumCount": 1,
                "album": [raw_album("album-rock", "Rock Album", "The Rockers", "artist-2", 2005, "Rock")]
            }
        })),
        _ => failed(70, "Artist not found"),
    }
}

async fn mock_song(Query(query): Query<HashMap<String, String>>) -> Json<Value> {
    let id = query.get("id").map(String::as_str).unwrap_or_default();
    match songs()
        .into_iter()
        .find(|song| song["id"].as_str() == Some(id))
    {
        Some(song) => ok(json!({ "song": song })),
        None => failed(70, "Song not found"),
    }
}

async fn mock_random_songs(
    State(mock): State<Arc<MockNavidrome>>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    mock.random_songs_hits.fetch_add(1, Ordering::SeqCst);
    let genre = query.get("genre").map(|value| value.to_lowercase());
    let mut all = songs();
    if let Some(genre) = genre {
        all.retain(|song| {
            song["genre"]
                .as_str()
                .map(|value| value.to_lowercase().contains(&genre))
                .unwrap_or(false)
        });
    }
    ok(json!({ "randomSongs": { "song": all } }))
}

async fn mock_similar_songs(Query(query): Query<HashMap<String, String>>) -> Json<Value> {
    let id = query.get("id").cloned().unwrap_or_default();
    let mut similar: Vec<Value> = songs()
        .into_iter()
        .filter(|song| song["artistId"].as_str() != Some(id.as_str()))
        .collect();
    if similar.is_empty() {
        similar = songs();
    }
    ok(json!({ "similarSongs2": { "song": similar } }))
}

async fn mock_cover() -> axum::response::Response {
    axum::response::Response::builder()
        .status(StatusCode::OK)
        .header("content-type", "image/png")
        .body(Body::from("PNG"))
        .unwrap()
}

async fn spawn_musicbrainz_mock() -> (String, Arc<AtomicUsize>, tokio::task::JoinHandle<()>) {
    let hits = Arc::new(AtomicUsize::new(0));
    let state = hits.clone();
    let router = Router::new().route(
        "/ws/2/release-group",
        get(move |Query(query): Query<HashMap<String, String>>| {
            let hits = state.clone();
            async move {
                hits.fetch_add(1, Ordering::SeqCst);
                assert_eq!(
                    query.get("artist").map(String::as_str),
                    Some("mbid-daft-punk")
                );
                Json(json!({
                    "release-groups": [
                        {
                            "id": "rg-local",
                            "title": "Discovery",
                            "first-release-date": "2001-03-12",
                            "primary-type": "Album"
                        },
                        {
                            "id": "rg-ram",
                            "title": "Random Access Memories",
                            "first-release-date": "2013-05-17",
                            "primary-type": "Album"
                        },
                        {
                            "id": "rg-tron",
                            "title": "Tron: Legacy",
                            "first-release-date": "2010-12-06",
                            "primary-type": "Album",
                            "secondary-types": ["Soundtrack"]
                        }
                    ]
                }))
            }
        }),
    );
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, router).await;
    });
    (format!("http://{addr}"), hits, handle)
}

async fn phase3_app() -> (TestApp, MockServer, Arc<AtomicUsize>) {
    let navidrome = spawn_navidrome_mock().await;
    let (musicbrainz_url, mb_hits, mb_handle) = spawn_musicbrainz_mock().await;
    // Le serveur MusicBrainz de test est arrêté avec le runtime du test.
    tokio::spawn(async move {
        let _ = mb_handle.await;
    });
    let mut config = test_config(temp_cache_dir());
    config.navidrome_url = Some(navidrome.base_url.clone());
    config.navidrome_service_username = "7mi-service".to_string();
    config.navidrome_service_password = Some("service-password".to_string());
    config.musicbrainz_url = musicbrainz_url;
    let app = TestApp::with_config(config).await;
    init_service_account(&app.state)
        .await
        .expect("initialisation compte de service");
    (app, navidrome, mb_hits)
}

async fn create_user_and_login(app: &TestApp, admin_cookie: &str, username: &str) -> String {
    let password = format!("{username}-password-123");
    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/admin/users",
            Some(json!({ "username": username, "password": password })),
        ),
        admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::CREATED, "create {username}: {body}");
    let req = json_request(
        Method::POST,
        "/api/auth/login",
        Some(json!({ "username": username, "password": password })),
    );
    let (status, headers, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK, "login {username}: {body}");
    common::session_cookie(&headers).expect("cookie session")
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

#[tokio::test]
async fn fts_search_supports_filters_typos_lyrics_and_user_isolation() {
    let (app, _navidrome, _hits) = phase3_app().await;
    let (admin_cookie, _) = app.setup_and_login_admin().await;
    let alice = create_user_and_login(&app, &admin_cookie, "alice").await;
    let bob = create_user_and_login(&app, &admin_cookie, "bob").await;

    // Un membre ne peut pas reconstruire l'index.
    let req = with_cookie(
        json_request(Method::POST, "/api/admin/search/reindex", None),
        &alice,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::FORBIDDEN, "{body}");

    let req = with_cookie(
        json_request(Method::POST, "/api/admin/search/reindex", None),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK, "reindex: {body}");
    assert_eq!(body["stats"]["artists"], 2);
    assert_eq!(body["stats"]["albums"], 3);
    assert_eq!(body["stats"]["tracks"], 6);

    let (status, status_body) = get_json(&app, "/api/admin/search/status", &admin_cookie).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(status_body["indexed"], true);
    assert_eq!(status_body["tracks"], 6);

    // Recherche plein texte FTS5.
    let (status, search) = get_json(&app, "/api/search?q=daft", &alice).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(search["source"], "fts5");
    let local = search["local"].as_array().unwrap();
    assert!(
        local
            .iter()
            .any(|item| item["kind"] == "artist" && item["title"] == "Daft Punk")
    );
    assert!(
        local
            .iter()
            .any(|item| item["kind"] == "album" && item["title"] == "Discovery")
    );
    assert!(
        local
            .iter()
            .any(|item| item["kind"] == "track" && item["title"] == "One More Time")
    );
    assert!(local.iter().all(|item| item["available"] == true));

    // Filtres combinés : format, année, artiste, type.
    let (_, flac) = get_json(&app, "/api/search?q=daft%20format:flac", &alice).await;
    let flac_items = flac["local"].as_array().unwrap();
    assert!(!flac_items.is_empty());
    assert!(
        flac_items
            .iter()
            .all(|item| item["kind"] == "track" && item["format"] == "flac")
    );

    let (_, year) = get_json(&app, "/api/search?q=year:1997", &alice).await;
    let year_items = year["local"].as_array().unwrap();
    assert!(!year_items.is_empty());
    assert!(year_items.iter().all(|item| item["year"] == 1997));

    let (_, filtered) = get_json(&app, "/api/search?q=artist:daft%20kind:track", &alice).await;
    let filtered_items = filtered["local"].as_array().unwrap();
    assert_eq!(filtered_items.len(), 4);
    assert!(
        filtered_items
            .iter()
            .all(|item| item["kind"] == "track" && item["artist"] == "Daft Punk")
    );

    // Tolérance aux fautes de frappe (repli flou quand FTS5 ne trouve rien).
    let (status, fuzzy) = get_json(&app, "/api/search?q=daft%20pnuk", &alice).await;
    assert_eq!(status, StatusCode::OK);
    assert!(!fuzzy["local"].as_array().unwrap().is_empty());
    assert!(
        fuzzy["local"]
            .as_array()
            .unwrap()
            .iter()
            .any(|item| item["title"] == "Daft Punk")
    );

    // Filtre personnel is:liked isolé par utilisateur.
    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/favorites",
            Some(json!({ "kind": "track", "id": "track-1", "favorite": true })),
        ),
        &alice,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);

    let (_, alice_liked) = get_json(&app, "/api/search?q=is:liked", &alice).await;
    let liked_items = alice_liked["local"].as_array().unwrap();
    assert_eq!(liked_items.len(), 1);
    assert_eq!(liked_items[0]["id"], "track-1");

    let (_, bob_liked) = get_json(&app, "/api/search?q=is:liked", &bob).await;
    assert!(bob_liked["local"].as_array().unwrap().is_empty());

    // Les paroles indexées sont cherchables.
    sevenmi_core::search::update_track_lyrics(&app.state, "track-2", "aerodynamic secretlyric")
        .await
        .unwrap();
    let (_, lyrics_search) = get_json(&app, "/api/search?q=secretlyric", &alice).await;
    let lyric_items = lyrics_search["local"].as_array().unwrap();
    assert_eq!(lyric_items.len(), 1);
    assert_eq!(lyric_items[0]["id"], "track-2");

    // Requêtes invalides / vides.
    let long = "a".repeat(101);
    let (status, body) = get_json(&app, &format!("/api/search?q={long}"), &alice).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "query_too_long");
    let (status, empty) = get_json(&app, "/api/search?q=", &alice).await;
    assert_eq!(status, StatusCode::OK);
    assert!(empty["local"].as_array().unwrap().is_empty());
}

async fn user_id(app: &TestApp, username: &str) -> String {
    sqlx::query_scalar("SELECT id FROM users WHERE username = ?")
        .bind(username)
        .fetch_one(&app.state.db)
        .await
        .unwrap()
}

#[tokio::test]
async fn mixes_are_personal_cached_and_built_from_history() {
    let (app, navidrome, _hits) = phase3_app().await;
    let (admin_cookie, _) = app.setup_and_login_admin().await;
    let alice = create_user_and_login(&app, &admin_cookie, "alice").await;
    let bob = create_user_and_login(&app, &admin_cookie, "bob").await;
    let alice_id = user_id(&app, "alice").await;
    let bob_id = user_id(&app, "bob").await;

    let now = sevenmi_core::crypto::now_unix();
    for (user, track, artist, played_at) in [
        (&alice_id, "track-1", "artist-1", now - 3600),
        (&alice_id, "track-1", "artist-1", now - 7_200),
        (&bob_id, "track-5", "artist-2", now - 600),
    ] {
        sqlx::query(
            "INSERT INTO plays (user_id, track_id, artist_id, played_at, completed) \
             VALUES (?, ?, ?, ?, 1)",
        )
        .bind(user)
        .bind(track)
        .bind(artist)
        .bind(played_at)
        .execute(&app.state.db)
        .await
        .unwrap();
    }

    let (status, alice_mixes) = get_json(&app, "/api/mixes", &alice).await;
    assert_eq!(status, StatusCode::OK, "{alice_mixes}");
    let mixes = alice_mixes["mixes"].as_array().unwrap();
    let daily: Vec<&Value> = mixes.iter().filter(|mix| mix["kind"] == "daily").collect();
    assert!(daily.len() >= 3, "daily mixes: {daily:?}");
    assert!(mixes.iter().any(|mix| mix["kind"] == "discover"));
    assert!(mixes.iter().any(|mix| mix["kind"] == "daylist"));
    assert!(mixes.iter().any(|mix| mix["kind"] == "radio"));
    assert!(
        mixes
            .iter()
            .all(|mix| !mix["track_ids"].as_array().unwrap().is_empty())
    );
    assert!(daily.iter().any(|mix| {
        mix["title"]
            .as_str()
            .unwrap_or_default()
            .contains("Electronic")
    }));
    let discover = mixes.iter().find(|mix| mix["kind"] == "discover").unwrap();
    // La piste déjà écoutée ne doit pas être en tête de Discover Weekly.
    assert_ne!(discover["track_ids"][0], "track-1");
    assert!(!discover["tracks"].as_array().unwrap().is_empty());

    let alice_mix_ids: Vec<String> = mixes
        .iter()
        .map(|mix| mix["id"].as_str().unwrap().to_string())
        .collect();
    let alice_track_ids: Vec<Value> = mixes.iter().map(|mix| mix["track_ids"].clone()).collect();

    let random_hits_after_first = navidrome.mock.random_songs_hits.load(Ordering::SeqCst);
    let (status, cached) = get_json(&app, "/api/mixes", &alice).await;
    assert_eq!(status, StatusCode::OK);
    let cached_mixes = cached["mixes"].as_array().unwrap();
    let cached_ids: Vec<String> = cached_mixes
        .iter()
        .map(|mix| mix["id"].as_str().unwrap().to_string())
        .collect();
    assert_eq!(cached_ids, alice_mix_ids);
    let cached_tracks: Vec<Value> = cached_mixes
        .iter()
        .map(|mix| mix["track_ids"].clone())
        .collect();
    assert_eq!(cached_tracks, alice_track_ids);
    assert_eq!(
        navidrome.mock.random_songs_hits.load(Ordering::SeqCst),
        random_hits_after_first,
        "les mixes en cache ne régénèrent pas d'appels Navidrome"
    );

    // Isolation : Bob a ses propres mixes, et ne peut pas lire ceux d'Alice.
    let (status, bob_mixes) = get_json(&app, "/api/mixes", &bob).await;
    assert_eq!(status, StatusCode::OK);
    let bob_mix_id = bob_mixes["mixes"][0]["id"].as_str().unwrap();
    assert!(!alice_mix_ids.iter().any(|id| id == bob_mix_id));
    let bob_discover = bob_mixes["mixes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|mix| mix["kind"] == "discover")
        .unwrap();
    assert_ne!(bob_discover["track_ids"][0], "track-5");

    let (status, body) = get_json(&app, &format!("/api/mixes/{}", alice_mix_ids[0]), &bob).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"]["code"], "mix_not_found");
    let (status, own_mix) =
        get_json(&app, &format!("/api/mixes/{}", alice_mix_ids[0]), &alice).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(own_mix["id"], alice_mix_ids[0].as_str());

    // Rafraîchissement explicite.
    let req = with_cookie(
        json_request(Method::POST, "/api/mixes/refresh", None),
        &alice,
    );
    let (status, _, refreshed) = app.json(req).await;
    assert_eq!(status, StatusCode::OK, "{refreshed}");
    assert!(!refreshed["mixes"].as_array().unwrap().is_empty());

    // Sans authentification.
    let (status, _, _) = app
        .json(Request::get("/api/mixes").body(Body::empty()).unwrap())
        .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn followed_artists_releases_merge_library_and_musicbrainz_with_cache() {
    let (app, _navidrome, mb_hits) = phase3_app().await;
    let (admin_cookie, _) = app.setup_and_login_admin().await;
    let alice = create_user_and_login(&app, &admin_cookie, "alice").await;
    let bob = create_user_and_login(&app, &admin_cookie, "bob").await;

    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/follows",
            Some(json!({
                "artist_id": "artist-1",
                "artist_name": "Daft Punk",
                "mbid": "mbid-daft-punk",
                "following": true
            })),
        ),
        &alice,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["following"], true);
    assert_eq!(body["follow"]["artist_name"], "Daft Punk");

    let (_, alice_follows) = get_json(&app, "/api/follows", &alice).await;
    assert_eq!(alice_follows["followed"].as_array().unwrap().len(), 1);
    let (_, bob_follows) = get_json(&app, "/api/follows", &bob).await;
    assert!(bob_follows["followed"].as_array().unwrap().is_empty());

    let (status, releases) = get_json(&app, "/api/follows/releases", &alice).await;
    assert_eq!(status, StatusCode::OK, "{releases}");
    assert_eq!(releases["followed_count"], 1);
    let items = releases["releases"].as_array().unwrap();
    let local: Vec<&Value> = items
        .iter()
        .filter(|item| item["source"] == "library")
        .collect();
    assert_eq!(local.len(), 2);
    assert!(local.iter().all(|item| item["available"] == true));
    assert!(local.iter().any(|item| item["title"] == "Discovery"));
    assert!(local[0]["artwork_url"].as_str().is_some());

    let remote: Vec<&Value> = items
        .iter()
        .filter(|item| item["source"] == "musicbrainz")
        .collect();
    assert_eq!(
        remote.len(),
        2,
        "Discovery locale ne doit pas être dupliquée"
    );
    assert!(remote.iter().all(|item| item["available"] == false));
    assert!(
        remote
            .iter()
            .any(|item| item["title"] == "Random Access Memories")
    );
    assert!(
        items
            .iter()
            .all(|item| item["title"] != "Discovery" || item["source"] == "library")
    );
    assert_eq!(mb_hits.load(Ordering::SeqCst), 1);

    // Deuxième appel : cache MusicBrainz (15 min).
    let (status, cached) = get_json(&app, "/api/follows/releases", &alice).await;
    assert_eq!(status, StatusCode::OK);
    let cached_items = cached["releases"].as_array().unwrap();
    assert_eq!(cached_items.len(), items.len());
    assert_eq!(
        mb_hits.load(Ordering::SeqCst),
        1,
        "réponse MusicBrainz en cache"
    );

    // Bob ne voit aucune release d'Alice.
    let (status, bob_releases) = get_json(&app, "/api/follows/releases", &bob).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(bob_releases["followed_count"], 0);
    assert!(bob_releases["releases"].as_array().unwrap().is_empty());

    // Validation.
    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/follows",
            Some(json!({ "artist_id": "artist-x", "artist_name": "X", "mbid": "bad mbid!" })),
        ),
        &alice,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "invalid_mbid");

    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/follows",
            Some(json!({ "artist_id": "artist-x", "following": true })),
        ),
        &alice,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "artist_name_required");

    // Unfollow via DELETE et via toggle.
    let req = with_cookie(
        json_request(Method::DELETE, "/api/follows/artist-1", None),
        &alice,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["following"], false);
    let (_, after) = get_json(&app, "/api/follows", &alice).await;
    assert!(after["followed"].as_array().unwrap().is_empty());
    let (_, releases_after) = get_json(&app, "/api/follows/releases", &alice).await;
    assert!(releases_after["releases"].as_array().unwrap().is_empty());
}
