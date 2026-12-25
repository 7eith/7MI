use std::{path::Path, str::FromStr};

use sqlx::{
    SqlitePool,
    sqlite::{SqliteConnectOptions, SqlitePoolOptions},
};

/// Ouvre (et crée si besoin) la base SQLite puis applique les migrations.
pub async fn connect(database_url: &str) -> anyhow::Result<SqlitePool> {
    ensure_parent_dir(database_url)?;

    let options = SqliteConnectOptions::from_str(database_url)?
        .create_if_missing(true)
        .foreign_keys(true);

    let mut pool_options = SqlitePoolOptions::new();
    pool_options = if database_url.contains(":memory:") {
        pool_options.max_connections(1)
    } else {
        pool_options.max_connections(10)
    };

    let pool = pool_options.connect_with(options).await?;
    sqlx::migrate!("./migrations").run(&pool).await?;

    Ok(pool)
}

/// Crée le dossier parent d'un fichier SQLite (`sqlite://data/7mi.db`).
fn ensure_parent_dir(database_url: &str) -> anyhow::Result<()> {
    let Some(rest) = database_url.strip_prefix("sqlite://") else {
        return Ok(());
    };

    let path_part = rest.split('?').next().unwrap_or(rest);
    if path_part.is_empty() || path_part == ":memory:" || path_part.starts_with("file:") {
        return Ok(());
    }

    if let Some(parent) = Path::new(path_part).parent()
        && !parent.as_os_str().is_empty()
    {
        std::fs::create_dir_all(parent)?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::ensure_parent_dir;

    #[test]
    fn skips_memory_and_non_sqlite_urls() {
        ensure_parent_dir("sqlite::memory:").unwrap();
        ensure_parent_dir("postgres://localhost/db").unwrap();
    }
}
