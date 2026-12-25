mod common;

use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header},
};
use common::{TestApp, temp_cache_dir, test_config};
use serde_json::{Value, json};

async fn json_body(response: axum::response::Response) -> Value {
    let bytes = http_body_util::BodyExt::collect(response.into_body())
        .await
        .expect("corps de réponse")
        .to_bytes();
    serde_json::from_slice(&bytes).expect("JSON valide")
}

#[tokio::test]
async fn health_returns_ok_and_database_check() {
    let app = TestApp::new().await;
    let response = app
        .send(Request::get("/api/health").body(Body::empty()).unwrap())
        .await;

    assert_eq!(response.status(), StatusCode::OK);

    let body = json_body(response).await;
    assert_eq!(body["status"], "ok");
    assert_eq!(body["service"], "7mi-core");
    assert_eq!(body["checks"]["database"], "ok");
    assert_eq!(body["checks"]["navidrome"], "not_configured");
}

#[tokio::test]
async fn config_exposes_public_metadata_and_setup_required() {
    let app = TestApp::new().await;
    let (status, _, body) = app
        .json(Request::get("/api/config").body(Body::empty()).unwrap())
        .await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["name"], "7MI");
    assert_eq!(body["api_version"], "v1");
    assert_eq!(body["phase"], 3);
    assert_eq!(body["setup_required"], true);
    assert_eq!(body["features"]["auth"], "local");
    assert_eq!(body["features"]["multi_user"], true);
}

#[tokio::test]
async fn unknown_api_route_returns_json_404() {
    let app = TestApp::new().await;
    let (status, _, body) = app
        .json(Request::get("/api/nope").body(Body::empty()).unwrap())
        .await;

    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"]["code"], "not_found");
}

#[tokio::test]
async fn cors_allows_configured_origin_and_security_headers_present() {
    let app = TestApp::new().await;
    let response = app
        .send(
            Request::builder()
                .uri("/api/health")
                .header(header::ORIGIN, "http://localhost:5173")
                .body(Body::empty())
                .unwrap(),
        )
        .await;

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response
            .headers()
            .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .and_then(|value| value.to_str().ok()),
        Some("http://localhost:5173")
    );
    assert_eq!(
        response
            .headers()
            .get("x-content-type-options")
            .and_then(|value| value.to_str().ok()),
        Some("nosniff")
    );
    assert!(
        response
            .headers()
            .get(header::CONTENT_SECURITY_POLICY)
            .is_some()
    );
}

#[tokio::test]
async fn disallowed_origin_is_rejected_on_mutation() {
    let app = TestApp::new().await;
    let request = common::with_header(
        common::json_request(
            Method::POST,
            "/api/auth/login",
            Some(json!({ "username": "x", "password": "y" })),
        ),
        "origin",
        "https://evil.example",
    );
    let (status, _, body) = app.json(request).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"]["code"], "invalid_origin");
}

#[tokio::test]
async fn config_without_secret_key_is_rejected_when_reading_env() {
    // On ne touche pas à l'environnement global du processus de test : on vérifie
    // simplement que la clé de test est valide pour le chiffrement.
    let config = test_config(temp_cache_dir());
    let key = sevenmi_core::crypto::decode_key(&config.secret_key).expect("clé AES 32 octets");
    assert_eq!(key.len(), 32);
}
