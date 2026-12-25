mod common;

use axum::http::{Method, Request, StatusCode};
use common::{TestApp, json_request, session_cookie, with_cookie};
use serde_json::{Value, json};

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

async fn get(app: &TestApp, uri: &str, cookie: &str) -> (StatusCode, Value) {
    let (status, _, body) = app
        .json(with_cookie(
            Request::get(uri).body(axum::body::Body::empty()).unwrap(),
            cookie,
        ))
        .await;
    (status, body)
}

#[tokio::test]
async fn user_data_is_isolated_between_accounts() {
    let app = TestApp::new().await;
    let (admin_cookie, _) = app.setup_and_login_admin().await;

    for (username, password) in [("alice", "alice-password-123"), ("bob", "bob-password-123")] {
        let req = with_cookie(
            json_request(
                Method::POST,
                "/api/admin/users",
                Some(json!({ "username": username, "password": password })),
            ),
            &admin_cookie,
        );
        let (status, _, body) = app.json(req).await;
        assert_eq!(status, StatusCode::CREATED, "{body}");
    }

    let alice = login(&app, "alice", "alice-password-123").await;
    let bob = login(&app, "bob", "bob-password-123").await;

    // ── Favoris ────────────────────────────────────────────────────────────
    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/favorites",
            Some(json!({ "kind": "track", "id": "track-alice", "favorite": true })),
        ),
        &alice,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["favorited"], true);

    let (_, alice_favs) = get(&app, "/api/favorites", &alice).await;
    assert_eq!(alice_favs["favorites"].as_array().unwrap().len(), 1);
    assert_eq!(alice_favs["favorites"][0]["id"], "track-alice");

    let (_, bob_favs) = get(&app, "/api/favorites", &bob).await;
    assert!(bob_favs["favorites"].as_array().unwrap().is_empty());

    // Bob ne peut pas supprimer le favori d'Alice via un toggle.
    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/favorites",
            Some(json!({ "kind": "track", "id": "track-alice", "favorite": false })),
        ),
        &bob,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    let (_, alice_favs) = get(&app, "/api/favorites", &alice).await;
    assert_eq!(alice_favs["favorites"].as_array().unwrap().len(), 1);

    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/favorites",
            Some(json!({ "kind": "track", "id": "track-alice" })),
        ),
        &alice,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["favorited"], false);
    let (_, alice_favs) = get(&app, "/api/favorites", &alice).await;
    assert!(alice_favs["favorites"].as_array().unwrap().is_empty());

    // ── Notes ──────────────────────────────────────────────────────────────
    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/rating",
            Some(json!({ "kind": "track", "id": "shared-track", "rating": 5 })),
        ),
        &alice,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/rating",
            Some(json!({ "kind": "track", "id": "shared-track", "rating": 2 })),
        ),
        &bob,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);

    let (_, alice_ratings) = get(&app, "/api/ratings", &alice).await;
    let (_, bob_ratings) = get(&app, "/api/ratings", &bob).await;
    assert_eq!(alice_ratings["ratings"][0]["rating"], 5);
    assert_eq!(bob_ratings["ratings"][0]["rating"], 2);

    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/rating",
            Some(json!({ "kind": "track", "id": "shared-track", "rating": 0 })),
        ),
        &alice,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    let (_, alice_ratings) = get(&app, "/api/ratings", &alice).await;
    assert!(alice_ratings["ratings"].as_array().unwrap().is_empty());
    let (_, bob_ratings) = get(&app, "/api/ratings", &bob).await;
    assert_eq!(bob_ratings["ratings"][0]["rating"], 2);

    // ── Playlists ──────────────────────────────────────────────────────────
    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/playlists",
            Some(json!({
                "name": "Alice mix",
                "description": "Privée",
                "track_ids": ["t1", "t2", "t3"],
            })),
        ),
        &alice,
    );
    let (status, _, playlist) = app.json(req).await;
    assert_eq!(status, StatusCode::CREATED, "{playlist}");
    let alice_playlist_id = playlist["id"].as_str().unwrap().to_string();

    // Bob ne voit pas la playlist d'Alice.
    let (_, bob_playlists) = get(&app, "/api/playlists", &bob).await;
    assert!(bob_playlists["playlists"].as_array().unwrap().is_empty());

    // Bob ne peut ni lire, ni modifier, ni supprimer la playlist d'Alice (IDOR).
    let (status, body) = get(&app, &format!("/api/playlists/{alice_playlist_id}"), &bob).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"]["code"], "playlist_not_found");

    let req = with_cookie(
        json_request(
            Method::PATCH,
            &format!("/api/playlists/{alice_playlist_id}"),
            Some(json!({ "name": "Hacked" })),
        ),
        &bob,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"]["code"], "playlist_not_found");

    let req = with_cookie(
        json_request(
            Method::DELETE,
            &format!("/api/playlists/{alice_playlist_id}"),
            None,
        ),
        &bob,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // Alice manipule sa propre playlist : ajout, déplacement, retrait.
    let req = with_cookie(
        json_request(
            Method::PATCH,
            &format!("/api/playlists/{alice_playlist_id}"),
            Some(json!({ "add_track_ids": ["t4"], "name": "Alice mix 2" })),
        ),
        &alice,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);

    let req = with_cookie(
        json_request(
            Method::PATCH,
            &format!("/api/playlists/{alice_playlist_id}"),
            Some(json!({ "move": { "from": 0, "to": 2 } })),
        ),
        &alice,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);

    let (status, detail) = get(&app, &format!("/api/playlists/{alice_playlist_id}"), &alice).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(detail["playlist"]["name"], "Alice mix 2");
    assert_eq!(detail["track_ids"], json!(["t2", "t3", "t1", "t4"]));

    let req = with_cookie(
        json_request(
            Method::PATCH,
            &format!("/api/playlists/{alice_playlist_id}"),
            Some(json!({ "remove_track_ids": ["t3"] })),
        ),
        &alice,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    let (_, detail) = get(&app, &format!("/api/playlists/{alice_playlist_id}"), &alice).await;
    assert_eq!(detail["track_ids"], json!(["t2", "t1", "t4"]));

    // Remplacement complet (réordonnancement).
    let req = with_cookie(
        json_request(
            Method::PATCH,
            &format!("/api/playlists/{alice_playlist_id}"),
            Some(json!({ "track_ids": ["t4", "t2"] })),
        ),
        &alice,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    let (_, detail) = get(&app, &format!("/api/playlists/{alice_playlist_id}"), &alice).await;
    assert_eq!(detail["track_ids"], json!(["t4", "t2"]));

    // Bob crée sa propre playlist : les listes restent séparées.
    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/playlists",
            Some(json!({ "name": "Bob mix" })),
        ),
        &bob,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::CREATED);
    let (_, alice_playlists) = get(&app, "/api/playlists", &alice).await;
    let (_, bob_playlists) = get(&app, "/api/playlists", &bob).await;
    assert_eq!(alice_playlists["playlists"].as_array().unwrap().len(), 1);
    assert_eq!(bob_playlists["playlists"].as_array().unwrap().len(), 1);
    assert_eq!(alice_playlists["playlists"][0]["name"], "Alice mix 2");
    assert_eq!(bob_playlists["playlists"][0]["name"], "Bob mix");

    let req = with_cookie(
        json_request(
            Method::DELETE,
            &format!("/api/playlists/{alice_playlist_id}"),
            None,
        ),
        &alice,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    let (status, _) = get(&app, &format!("/api/playlists/{alice_playlist_id}"), &alice).await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // ── Préférences ────────────────────────────────────────────────────────
    let req = with_cookie(
        json_request(
            Method::PUT,
            "/api/preferences",
            Some(json!({ "key": "theme", "value": { "accent": "amber" } })),
        ),
        &alice,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    let req = with_cookie(
        json_request(
            Method::PUT,
            "/api/preferences",
            Some(json!({ "key": "theme", "value": { "accent": "cyan" } })),
        ),
        &bob,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);

    let (_, alice_prefs) = get(&app, "/api/preferences", &alice).await;
    let (_, bob_prefs) = get(&app, "/api/preferences", &bob).await;
    assert_eq!(alice_prefs["preferences"]["theme"]["accent"], "amber");
    assert_eq!(bob_prefs["preferences"]["theme"]["accent"], "cyan");

    let req = with_cookie(
        json_request(
            Method::PUT,
            "/api/preferences",
            Some(json!({ "key": "bad key!", "value": 1 })),
        ),
        &alice,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "invalid_preference_key");

    // ── Historique ─────────────────────────────────────────────────────────
    let alice_id: String = sqlx::query_scalar("SELECT id FROM users WHERE username = 'alice'")
        .fetch_one(&app.state.db)
        .await
        .unwrap();
    let bob_id: String = sqlx::query_scalar("SELECT id FROM users WHERE username = 'bob'")
        .fetch_one(&app.state.db)
        .await
        .unwrap();
    for (user_id, track_id, played_at) in [
        (&alice_id, "alice-track", 1_700_000_100),
        (&bob_id, "bob-track", 1_700_000_200),
    ] {
        sqlx::query(
            "INSERT INTO plays (user_id, track_id, played_at, completed) VALUES (?, ?, ?, 1)",
        )
        .bind(user_id)
        .bind(track_id)
        .bind(played_at)
        .execute(&app.state.db)
        .await
        .unwrap();
    }
    let (_, alice_history) = get(&app, "/api/history", &alice).await;
    let (_, bob_history) = get(&app, "/api/history", &bob).await;
    let alice_history = alice_history["history"].as_array().unwrap();
    let bob_history = bob_history["history"].as_array().unwrap();
    assert_eq!(alice_history.len(), 1);
    assert_eq!(alice_history[0]["track_id"], "alice-track");
    assert_eq!(bob_history.len(), 1);
    assert_eq!(bob_history[0]["track_id"], "bob-track");

    // ── Routes protégées sans session ──────────────────────────────────────
    for uri in [
        "/api/home",
        "/api/albums",
        "/api/search?q=test",
        "/api/favorites",
        "/api/playlists",
        "/api/preferences",
        "/api/history",
        "/api/admin/users",
    ] {
        let (status, _, body) = app
            .json(Request::get(uri).body(axum::body::Body::empty()).unwrap())
            .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "route {uri}: {body}");
    }
}
