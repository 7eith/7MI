#![allow(dead_code)]

use std::path::PathBuf;

use axum::{
    Router,
    body::Body,
    http::{HeaderMap, HeaderValue, Method, Request, StatusCode, header},
    response::Response,
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sevenmi_core::{build_app, config::Config, db, state::AppState};
use tower::ServiceExt;

pub const SETUP_TOKEN: &str = "test-setup-token";

pub fn test_config(cache_dir: PathBuf) -> Config {
    let staging_dir = cache_dir.join("staging");
    Config {
        env: "test".to_string(),
        bind: "127.0.0.1:0".parse().expect("adresse de test valide"),
        base_url: "http://localhost".to_string(),
        database_url: "sqlite::memory:".to_string(),
        // 32 octets nuls encodés en base64.
        secret_key: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=".to_string(),
        secure_cookies: false,
        allowed_origins: vec![
            "http://localhost:5173".to_string(),
            "tauri://localhost".to_string(),
            "http://tauri.localhost".to_string(),
        ],
        web_dist_dir: None,
        cache_dir,
        setup_token: Some(SETUP_TOKEN.to_string()),
        registration_enabled: false,
        requests_admin_only: false,
        session_ttl_days: 30,
        navidrome_url: None,
        navidrome_service_username: "7mi-service".to_string(),
        navidrome_service_password: None,
        navidrome_client_name: "7mi".to_string(),
        lidarr_url: None,
        lidarr_api_key: None,
        musicbrainz_url: "https://musicbrainz.org".to_string(),
        musicbrainz_user_agent: "7MI/test (test@example.com)".to_string(),
        coverart_url: "https://coverartarchive.org".to_string(),
        itunes_url: "https://itunes.apple.com".to_string(),
        deezer_url: "https://api.deezer.com".to_string(),
        lrclib_url: "https://lrclib.net".to_string(),
        staging_dir,
        music_dir: None,
        beets_binary: None,
        beets_config: None,
        import_max_file_mb: 500,
    }
}

pub fn temp_cache_dir() -> PathBuf {
    let dir = std::env::temp_dir().join(format!("7mi-test-{}", sevenmi_core::crypto::new_id()));
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub struct TestApp {
    pub app: Router,
    pub state: AppState,
}

impl TestApp {
    pub async fn new() -> Self {
        Self::with_config(test_config(temp_cache_dir())).await
    }

    pub async fn with_config(config: Config) -> Self {
        let pool = db::connect("sqlite::memory:")
            .await
            .expect("base SQLite de test");
        let state = AppState::new(pool, config);
        let app = build_app(state.clone());
        Self { app, state }
    }

    pub async fn send(&self, request: Request<Body>) -> Response {
        self.app
            .clone()
            .oneshot(request)
            .await
            .expect("réponse du routeur")
    }

    pub async fn json(&self, request: Request<Body>) -> (StatusCode, HeaderMap, Value) {
        let response = self.send(request).await;
        let status = response.status();
        let headers = response.headers().clone();
        let bytes = response
            .into_body()
            .collect()
            .await
            .expect("corps de réponse")
            .to_bytes();
        let value = if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes).unwrap_or(Value::Null)
        };
        (status, headers, value)
    }

    /// Crée l'admin initial puis se connecte et retourne le cookie `sid=...`.
    pub async fn setup_and_login_admin(&self) -> (String, Value) {
        let req = json_request(
            Method::POST,
            "/api/setup",
            Some(json!({
                "setup_token": SETUP_TOKEN,
                "username": "admin",
                "display_name": "Administrator",
                "password": "admin-password-123",
            })),
        );
        let (status, _, body) = self.json(req).await;
        assert_eq!(status, StatusCode::CREATED, "setup admin: {body}");

        let req = json_request(
            Method::POST,
            "/api/auth/login",
            Some(json!({
                "username": "admin",
                "password": "admin-password-123",
            })),
        );
        let (status, headers, body) = self.json(req).await;
        assert_eq!(status, StatusCode::OK, "login admin: {body}");
        let cookie = session_cookie(&headers).expect("cookie sid");
        (cookie, body["user"].clone())
    }
}

pub fn json_request(method: Method, uri: &str, body: Option<Value>) -> Request<Body> {
    let mut builder = Request::builder().method(method).uri(uri);
    if body.is_some() {
        builder = builder.header(header::CONTENT_TYPE, "application/json");
    }
    let body = match body {
        Some(value) => Body::from(value.to_string()),
        None => Body::empty(),
    };
    builder.body(body).expect("requête valide")
}

pub fn with_header(mut request: Request<Body>, name: &str, value: &str) -> Request<Body> {
    request.headers_mut().insert(
        header::HeaderName::from_bytes(name.as_bytes()).expect("nom d'en-tête"),
        HeaderValue::from_str(value).expect("valeur d'en-tête"),
    );
    request
}

pub fn with_cookie(request: Request<Body>, cookie: &str) -> Request<Body> {
    with_header(request, "cookie", cookie)
}

pub fn with_bearer(request: Request<Body>, token: &str) -> Request<Body> {
    with_header(request, "authorization", &format!("Bearer {token}"))
}

pub fn session_cookie(headers: &HeaderMap) -> Option<String> {
    let raw = headers.get(header::SET_COOKIE)?.to_str().ok()?;
    let first = raw.split(';').next()?.trim();
    if first.starts_with("sid=") {
        Some(first.to_string())
    } else {
        None
    }
}

pub async fn response_bytes(response: Response) -> Vec<u8> {
    response
        .into_body()
        .collect()
        .await
        .expect("corps binaire")
        .to_bytes()
        .to_vec()
}
