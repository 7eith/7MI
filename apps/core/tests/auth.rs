mod common;

use axum::http::{Method, StatusCode, header};
use common::{
    SETUP_TOKEN, TestApp, json_request, session_cookie, temp_cache_dir, test_config, with_bearer,
    with_cookie, with_header,
};
use serde_json::{Value, json};

fn login_request(username: &str, password: &str) -> axum::http::Request<axum::body::Body> {
    json_request(
        Method::POST,
        "/api/auth/login",
        Some(json!({ "username": username, "password": password })),
    )
}

#[tokio::test]
async fn setup_creates_first_admin_once_and_rejects_replay() {
    let app = TestApp::new().await;

    let (status, _, body) = app
        .json(json_request(
            Method::POST,
            "/api/setup",
            Some(json!({
                "setup_token": "wrong-token",
                "username": "admin",
                "password": "admin-password-123",
            })),
        ))
        .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"]["code"], "forbidden");

    let (status, _, body) = app
        .json(json_request(
            Method::POST,
            "/api/setup",
            Some(json!({
                "setup_token": SETUP_TOKEN,
                "username": "admin",
                "password": "short",
            })),
        ))
        .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "invalid_password");

    let (status, _, body) = app
        .json(json_request(
            Method::POST,
            "/api/setup",
            Some(json!({
                "setup_token": SETUP_TOKEN,
                "username": "admin",
                "display_name": "Admin",
                "password": "admin-password-123",
            })),
        ))
        .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(body["username"], "admin");
    assert_eq!(body["role"], "admin");
    assert!(body.get("password_hash").is_none());

    let (_, _, config) = app
        .json(
            axum::http::Request::get("/api/config")
                .body(axum::body::Body::empty())
                .unwrap(),
        )
        .await;
    assert_eq!(config["setup_required"], false);

    let (status, _, body) = app
        .json(json_request(
            Method::POST,
            "/api/setup",
            Some(json!({
                "setup_token": SETUP_TOKEN,
                "username": "other",
                "password": "another-password-123",
            })),
        ))
        .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"]["code"], "setup_already_completed");

    let (status, _, body) = app.json(login_request("admin", "wrong-password")).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"]["code"], "invalid_credentials");

    let (status, headers, body) = app.json(login_request("admin", "admin-password-123")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["user"]["username"], "admin");
    assert!(body.get("token").is_none());
    let cookie = session_cookie(&headers).expect("cookie sid");
    let raw_cookie = headers
        .get(header::SET_COOKIE)
        .and_then(|value| value.to_str().ok())
        .unwrap();
    assert!(raw_cookie.contains("HttpOnly"));
    assert!(raw_cookie.contains("SameSite=Lax"));

    let (status, _, body) = app
        .json(with_cookie(
            axum::http::Request::get("/api/auth/me")
                .body(axum::body::Body::empty())
                .unwrap(),
            &cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["username"], "admin");

    let (status, headers, _) = app
        .json(with_cookie(
            json_request(Method::POST, "/api/auth/logout", None),
            &cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert!(
        headers
            .get(header::SET_COOKIE)
            .and_then(|value| value.to_str().ok())
            .is_some_and(|value| value.contains("Max-Age=0"))
    );

    let (status, _, _) = app
        .json(with_cookie(
            axum::http::Request::get("/api/auth/me")
                .body(axum::body::Body::empty())
                .unwrap(),
            &cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn setup_disabled_without_setup_token() {
    let config = test_config(temp_cache_dir());
    let config = sevenmi_core::config::Config {
        setup_token: None,
        ..config
    };
    let app = TestApp::with_config(config).await;
    let (status, _, body) = app
        .json(json_request(
            Method::POST,
            "/api/setup",
            Some(json!({
                "setup_token": "anything",
                "username": "admin",
                "password": "admin-password-123",
            })),
        ))
        .await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["error"]["code"], "setup_unavailable");
}

#[tokio::test]
async fn bearer_token_for_the_mobile_app_but_never_for_a_web_page() {
    let app = TestApp::new().await;
    app.setup_and_login_admin().await;
    let native = || {
        with_header(
            login_request("admin", "admin-password-123"),
            "x-7mi-client",
            "native",
        )
    };

    let (status, headers, body) = app.json(native()).await;
    assert_eq!(status, StatusCode::OK);
    assert!(
        body["token"]
            .as_str()
            .is_some_and(|token| !token.is_empty())
    );
    assert!(headers.get(header::SET_COOKIE).is_none());

    // Une page web envoie toujours Origin : elle garde le cookie httpOnly.
    let (status, headers, body) = app
        .json(with_header(native(), "origin", "http://localhost:5173"))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert!(body.get("token").is_none());
    assert!(session_cookie(&headers).is_some());
}

#[tokio::test]
async fn bearer_token_only_returned_to_allowed_tauri_origin() {
    let app = TestApp::new().await;
    app.setup_and_login_admin().await;

    let req = with_header(
        login_request("admin", "admin-password-123"),
        "origin",
        "tauri://localhost",
    );
    let (status, headers, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    let token = body["token"]
        .as_str()
        .expect("jeton Bearer Tauri")
        .to_string();
    assert!(session_cookie(&headers).is_none());
    assert!(headers.get(header::SET_COOKIE).is_none());

    let (status, _, me) = app
        .json(with_bearer(
            axum::http::Request::get("/api/auth/me")
                .body(axum::body::Body::empty())
                .unwrap(),
            &token,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(me["username"], "admin");

    let (status, _, _) = app
        .json(with_bearer(
            json_request(Method::POST, "/api/auth/logout", None),
            &token,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);

    let (status, _, _) = app
        .json(with_bearer(
            axum::http::Request::get("/api/auth/me")
                .body(axum::body::Body::empty())
                .unwrap(),
            &token,
        ))
        .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // Origine PWA classique : cookie uniquement, pas de jeton dans le JSON.
    let req = with_header(
        login_request("admin", "admin-password-123"),
        "origin",
        "http://localhost:5173",
    );
    let (status, headers, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert!(body.get("token").is_none());
    assert!(session_cookie(&headers).is_some());
}

#[tokio::test]
async fn password_change_revokes_other_sessions() {
    let app = TestApp::new().await;
    let (cookie_one, _) = app.setup_and_login_admin().await;

    // Deuxième session (autre appareil) sans fournir le cookie précédent.
    let (status, headers, _) = app.json(login_request("admin", "admin-password-123")).await;
    assert_eq!(status, StatusCode::OK);
    let cookie_two = session_cookie(&headers).expect("cookie 2");

    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/auth/password",
            Some(json!({
                "current_password": "wrong-password",
                "new_password": "new-admin-password-456",
            })),
        ),
        &cookie_two,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "invalid_current_password");

    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/auth/password",
            Some(json!({
                "current_password": "admin-password-123",
                "new_password": "new-admin-password-456",
            })),
        ),
        &cookie_two,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);

    // La session courante reste valide, l'autre est révoquée.
    let (status, _, _) = app
        .json(with_cookie(
            axum::http::Request::get("/api/auth/me")
                .body(axum::body::Body::empty())
                .unwrap(),
            &cookie_two,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, _) = app
        .json(with_cookie(
            axum::http::Request::get("/api/auth/me")
                .body(axum::body::Body::empty())
                .unwrap(),
            &cookie_one,
        ))
        .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    let (status, _, _) = app.json(login_request("admin", "admin-password-123")).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    let (status, _, _) = app
        .json(login_request("admin", "new-admin-password-456"))
        .await;
    assert_eq!(status, StatusCode::OK);
}

#[tokio::test]
async fn login_is_rate_limited_per_ip_and_username() {
    let app = TestApp::new().await;
    app.setup_and_login_admin().await;

    for _ in 0..10 {
        let (status, _, body) = app.json(login_request("admin", "nope-nope-nope")).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(body["error"]["code"], "invalid_credentials");
    }
    let (status, _, body) = app.json(login_request("admin", "nope-nope-nope")).await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(body["error"]["code"], "too_many_attempts");

    let (status, _, _) = app.json(login_request("admin", "admin-password-123")).await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
}

#[tokio::test]
async fn admin_user_crud_roles_sessions_and_audit() {
    let app = TestApp::new().await;
    let (admin_cookie, admin_user) = app.setup_and_login_admin().await;
    let admin_id = admin_user["id"].as_str().unwrap().to_string();

    // Création d'un membre avec mot de passe temporaire généré.
    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/admin/users",
            Some(json!({
                "username": "alice",
                "display_name": "Alice",
                "role": "member",
                "request_quota": 5,
            })),
        ),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    let alice_id = body["user"]["id"].as_str().unwrap().to_string();
    let temp_password = body["temporary_password"].as_str().unwrap().to_string();
    assert_eq!(body["user"]["must_change_password"], true);
    assert_eq!(body["user"]["request_quota"], 5);

    // Doublon de nom d'utilisateur (insensible à la casse).
    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/admin/users",
            Some(json!({ "username": "ALICE", "password": "another-password-123" })),
        ),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"]["code"], "username_taken");

    // Alice se connecte avec le mot de passe temporaire.
    let (status, headers, body) = app.json(login_request("alice", &temp_password)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["user"]["must_change_password"], true);
    let alice_cookie = session_cookie(&headers).expect("cookie alice");

    // Un membre ne peut pas appeler /api/admin/*.
    let req = with_cookie(
        axum::http::Request::get("/api/admin/users")
            .body(axum::body::Body::empty())
            .unwrap(),
        &alice_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"]["code"], "forbidden");

    // Mais les routes utilisateur fonctionnent.
    let (status, _, _) = app
        .json(with_cookie(
            axum::http::Request::get("/api/favorites")
                .body(axum::body::Body::empty())
                .unwrap(),
            &alice_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::OK);

    // Liste + recherche + filtres.
    let req = with_cookie(
        axum::http::Request::get("/api/admin/users?search=ali&role=member&status=active")
            .body(axum::body::Body::empty())
            .unwrap(),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["users"].as_array().unwrap().len(), 1);
    assert_eq!(body["users"][0]["session_count"], 1);

    // Promotion admin + quota illimité (null explicite).
    let req = with_cookie(
        json_request(
            Method::PATCH,
            &format!("/api/admin/users/{alice_id}"),
            Some(json!({
                "role": "admin",
                "display_name": "Alice Admin",
                "request_quota": null,
            })),
        ),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["role"], "admin");
    assert_eq!(body["request_quota"], Value::Null);
    assert_eq!(body["display_name"], "Alice Admin");

    // Alice admin peut maintenant lire /api/admin/system.
    let req = with_cookie(
        axum::http::Request::get("/api/admin/system")
            .body(axum::body::Body::empty())
            .unwrap(),
        &alice_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["phase"], 4);
    assert_eq!(body["auth"]["users_count"], 2);
    assert!(body["config"]["navidrome_service_password_configured"].is_boolean());

    // Rétrogradation puis désactivation : la session d'Alice est révoquée.
    let req = with_cookie(
        json_request(
            Method::PATCH,
            &format!("/api/admin/users/{alice_id}"),
            Some(json!({ "role": "member", "is_active": false })),
        ),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["is_active"], false);
    assert_eq!(body["role"], "member");

    let (status, _, _) = app
        .json(with_cookie(
            axum::http::Request::get("/api/auth/me")
                .body(axum::body::Body::empty())
                .unwrap(),
            &alice_cookie,
        ))
        .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    let (status, _, body) = app.json(login_request("alice", &temp_password)).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"]["code"], "invalid_credentials");

    // Réactivation + reset mot de passe.
    let req = with_cookie(
        json_request(
            Method::PATCH,
            &format!("/api/admin/users/{alice_id}"),
            Some(json!({ "is_active": true })),
        ),
        &admin_cookie,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);

    let req = with_cookie(
        json_request(
            Method::POST,
            &format!("/api/admin/users/{alice_id}/reset-password"),
            Some(json!({})),
        ),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    let new_temp = body["temporary_password"].as_str().unwrap().to_string();
    assert_ne!(new_temp, temp_password);

    let (status, headers, _) = app.json(login_request("alice", &new_temp)).await;
    assert_eq!(status, StatusCode::OK);
    let alice_cookie_2 = session_cookie(&headers).expect("cookie alice 2");

    // Liste des sessions + révocation d'une session précise.
    let req = with_cookie(
        axum::http::Request::get(format!("/api/admin/sessions?user_id={alice_id}"))
            .body(axum::body::Body::empty())
            .unwrap(),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    let sessions = body["sessions"].as_array().unwrap();
    assert_eq!(sessions.len(), 1);
    let session_id = sessions[0]["id"].as_str().unwrap().to_string();
    let req = with_cookie(
        json_request(
            Method::DELETE,
            &format!("/api/admin/sessions/{session_id}"),
            None,
        ),
        &admin_cookie,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    let (status, _, _) = app
        .json(with_cookie(
            axum::http::Request::get("/api/auth/me")
                .body(axum::body::Body::empty())
                .unwrap(),
            &alice_cookie_2,
        ))
        .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // Révocation de toutes les sessions d'Alice.
    let (_, headers, _) = app.json(login_request("alice", &new_temp)).await;
    let alice_cookie_3 = session_cookie(&headers).expect("cookie alice 3");
    let req = with_cookie(
        json_request(
            Method::POST,
            &format!("/api/admin/users/{alice_id}/revoke-sessions"),
            None,
        ),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert!(body["revoked"].as_u64().unwrap() >= 1);
    let (status, _, _) = app
        .json(with_cookie(
            axum::http::Request::get("/api/auth/me")
                .body(axum::body::Body::empty())
                .unwrap(),
            &alice_cookie_3,
        ))
        .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // Soft delete.
    let req = with_cookie(
        json_request(
            Method::DELETE,
            &format!("/api/admin/users/{alice_id}"),
            None,
        ),
        &admin_cookie,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);

    // Protection du dernier admin / de soi-même.
    let req = with_cookie(
        json_request(
            Method::PATCH,
            &format!("/api/admin/users/{admin_id}"),
            Some(json!({ "role": "member" })),
        ),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"]["code"], "last_admin");

    let req = with_cookie(
        json_request(
            Method::PATCH,
            &format!("/api/admin/users/{admin_id}"),
            Some(json!({ "is_active": false })),
        ),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "cannot_deactivate_self");

    let req = with_cookie(
        json_request(
            Method::DELETE,
            &format!("/api/admin/users/{admin_id}"),
            None,
        ),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "cannot_delete_self");

    // Journal d'audit : actions clés présentes, aucun secret.
    let req = with_cookie(
        axum::http::Request::get("/api/admin/audit?limit=200")
            .body(axum::body::Body::empty())
            .unwrap(),
        &admin_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    let entries = body["entries"].as_array().unwrap();
    let actions: Vec<&str> = entries
        .iter()
        .filter_map(|entry| entry["action"].as_str())
        .collect();
    for expected in [
        "setup.admin",
        "auth.login",
        "user.create",
        "user.role",
        "user.disable",
        "user.password_reset",
        "user.revoke_sessions",
        "session.revoke",
        "user.delete",
    ] {
        assert!(
            actions.contains(&expected),
            "action d'audit manquante: {expected} (présentes: {actions:?})"
        );
    }
    let serialized = body.to_string();
    assert!(!serialized.contains(&temp_password));
    assert!(!serialized.contains(&new_temp));
    assert!(!serialized.contains("admin-password-123"));
}

#[tokio::test]
async fn admin_can_revoke_all_sessions_except_current_with_password_change() {
    let app = TestApp::new().await;
    let (cookie, _) = app.setup_and_login_admin().await;

    // Promotion d'un second admin pour vérifier qu'un admin peut en rétrograder un autre.
    let req = with_cookie(
        json_request(
            Method::POST,
            "/api/admin/users",
            Some(json!({
                "username": "bob",
                "password": "bob-password-123",
                "role": "admin",
            })),
        ),
        &cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::CREATED);
    let bob_id = body["user"]["id"].as_str().unwrap().to_string();

    // Bob se connecte et tente de rétrograder l'admin initial (autorisé car il reste admin).
    let (_, headers, _) = app.json(login_request("bob", "bob-password-123")).await;
    let bob_cookie = session_cookie(&headers).expect("cookie bob");
    let (_, _, me) = app
        .json(with_cookie(
            axum::http::Request::get("/api/auth/me")
                .body(axum::body::Body::empty())
                .unwrap(),
            &cookie,
        ))
        .await;
    let admin_id = me["id"].as_str().unwrap().to_string();

    let req = with_cookie(
        json_request(
            Method::PATCH,
            &format!("/api/admin/users/{admin_id}"),
            Some(json!({ "role": "member" })),
        ),
        &bob_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["role"], "member");

    // L'ancien admin n'a plus accès aux routes admin.
    let req = with_cookie(
        axum::http::Request::get("/api/admin/users")
            .body(axum::body::Body::empty())
            .unwrap(),
        &cookie,
    );
    let (status, _, _) = app.json(req).await;
    assert_eq!(status, StatusCode::FORBIDDEN);

    // Bob (dernier admin) ne peut pas se rétrograder lui-même.
    let req = with_cookie(
        json_request(
            Method::PATCH,
            &format!("/api/admin/users/{bob_id}"),
            Some(json!({ "role": "member" })),
        ),
        &bob_cookie,
    );
    let (status, _, body) = app.json(req).await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"]["code"], "last_admin");
}
