use sevenmi_core::{
    build_app, config::Config, db, imports, integrations::navidrome, notifications, requests,
    state::AppState,
};
use tokio::net::TcpListener;
use tracing_subscriber::{EnvFilter, fmt, layer::SubscriberExt, util::SubscriberInitExt};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    // Charge .env s'il existe (le Core est lancé depuis la racine du workspace via moon).
    dotenvy::dotenv().ok();
    init_tracing();

    let config = Config::from_env()?;
    let db = db::connect(&config.database_url).await?;
    let addr = config.bind;
    let env = config.env.clone();
    let state = AppState::new(db, config);

    if let Err(error) = navidrome::init_service_account(&state).await {
        tracing::warn!(%error, "initialisation du compte de service Navidrome impossible");
    }

    tokio::spawn(requests::run_worker(state.clone()));
    tokio::spawn(imports::run_worker(state.clone()));
    tokio::spawn(notifications::run_worker(state.clone()));

    let app = build_app(state);

    let listener = TcpListener::bind(addr).await?;
    tracing::info!(%addr, %env, "7MI Core écoute (Phase 5)");

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;

    Ok(())
}

fn init_tracing() {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info,tower_http=debug"));

    tracing_subscriber::registry()
        .with(filter)
        .with(fmt::layer().with_target(true))
        .init();
}

async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c()
            .await
            .expect("impossible d'installer le handler Ctrl+C");
    };

    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("impossible d'installer le handler SIGTERM")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }

    tracing::info!("Signal reçu — arrêt propre du Core");
}
