use axum::{
    body::Body,
    http::{Request, StatusCode, header},
};
use http_body_util::BodyExt;
use serde_json::Value;
use sevenmi_core::{build_app, config::Config, db, state::AppState};
use tower::ServiceExt;

fn test_config() -> Config {
    Config {
        env: "test".to_string(),
        bind: "127.0.0.1:0".parse().expect("adresse de test valide"),
        base_url: "http://localhost".to_string(),
        database_url: "sqlite::memory:".to_string(),
        secret_key: None,
        allowed_origins: vec!["http://localhost:5173".to_string()],
        web_dist_dir: None,
        navidrome_url: None,
        lidarr_url: None,
    }
}

async fn test_app() -> axum::Router {
    let pool = db::connect("sqlite::memory:")
        .await
        .expect("base SQLite de test");
    build_app(AppState::new(pool, test_config()))
}

async fn json_body(response: axum::response::Response) -> Value {
    let bytes = response
        .into_body()
        .collect()
        .await
        .expect("corps de réponse")
        .to_bytes();
    serde_json::from_slice(&bytes).expect("JSON valide")
}

#[tokio::test]
async fn health_returns_ok_and_database_check() {
    let app = test_app().await;

    let response = app
        .oneshot(Request::get("/api/health").body(Body::empty()).unwrap())
        .await
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);

    let body = json_body(response).await;
    assert_eq!(body["status"], "ok");
    assert_eq!(body["service"], "7mi-core");
    assert_eq!(body["checks"]["database"], "ok");
    assert_eq!(body["checks"]["navidrome"], "not_configured");
}

#[tokio::test]
async fn config_exposes_public_metadata() {
    let app = test_app().await;

    let response = app
        .oneshot(Request::get("/api/config").body(Body::empty()).unwrap())
        .await
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);

    let body = json_body(response).await;
    assert_eq!(body["name"], "7MI");
    assert_eq!(body["api_version"], "v1");
    assert_eq!(body["phase"], 0);
    assert_eq!(body["features"]["auth"], "local");
    assert_eq!(body["features"]["multi_user"], true);
}

#[tokio::test]
async fn unknown_api_route_returns_json_404() {
    let app = test_app().await;

    let response = app
        .oneshot(Request::get("/api/nope").body(Body::empty()).unwrap())
        .await
        .unwrap();

    assert_eq!(response.status(), StatusCode::NOT_FOUND);

    let body = json_body(response).await;
    assert_eq!(body["error"]["code"], "not_found");
}

#[tokio::test]
async fn cors_allows_configured_origin() {
    let app = test_app().await;

    let response = app
        .oneshot(
            Request::builder()
                .uri("/api/health")
                .header(header::ORIGIN, "http://localhost:5173")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response
            .headers()
            .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .and_then(|value| value.to_str().ok()),
        Some("http://localhost:5173")
    );
}
