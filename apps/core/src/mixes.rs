use std::{
    collections::{HashMap, HashSet},
    time::{SystemTime, UNIX_EPOCH},
};

use futures_util::future::join_all;
use serde::Serialize;
use serde_json::{Value, json};
use sqlx::FromRow;

use crate::{
    crypto::{now_unix, sha256_hex},
    error::ApiError,
    integrations::{navidrome::Track, subsonic_client},
    search,
    state::AppState,
};

const MIX_TRACK_LIMIT: usize = 15;
const DISCOVER_TRACK_LIMIT: usize = 20;
const DAYLIST_TRACK_LIMIT: usize = 20;
const RADIO_TRACK_LIMIT: usize = 25;
const RECENT_WINDOW_SECS: i64 = 7 * 86_400;

#[derive(Debug, Clone, FromRow)]
struct MixRow {
    id: String,
    kind: String,
    title: Option<String>,
    description: Option<String>,
    for_date: String,
    track_ids: String,
    meta: Option<String>,
    created_at: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct MixView {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub description: String,
    pub for_date: String,
    pub track_ids: Vec<String>,
    pub tracks: Vec<Track>,
    pub created_at: i64,
    pub meta: Value,
}

struct NewMix {
    id: String,
    kind: String,
    title: String,
    description: String,
    for_date: String,
    track_ids: Vec<String>,
    meta: Value,
    created_at: i64,
}

#[derive(Debug, Clone)]
struct MixContext {
    user_id: String,
    pool: Vec<Track>,
    play_counts: HashMap<String, i64>,
    last_played: HashMap<String, i64>,
    recent_played: HashSet<String>,
    artist_weights: HashMap<String, f64>,
    artist_labels: HashMap<String, String>,
    genre_weights: HashMap<String, f64>,
    genre_labels: HashMap<String, String>,
}

#[derive(Debug, Clone)]
struct Bucket {
    label: String,
    description: String,
    kind: BucketKind,
}

#[derive(Debug, Clone)]
enum BucketKind {
    Genre(String),
    Artist(String, String),
    Any,
}

pub async fn list_mixes(
    state: &AppState,
    user_id: &str,
    refresh: bool,
) -> Result<Vec<MixView>, ApiError> {
    let now = now_unix();
    let today_days = utc_days();
    let today = date_string(today_days);
    let week_start = date_string(today_days - weekday_monday(today_days));
    let hour = utc_hour();

    if refresh {
        sqlx::query(
            "DELETE FROM mixes WHERE user_id = ? AND \
             ((kind IN ('daily', 'daylist', 'radio') AND for_date = ?) OR \
              (kind = 'discover' AND for_date = ?))",
        )
        .bind(user_id)
        .bind(&today)
        .bind(&week_start)
        .execute(&state.db)
        .await
        .map_err(|error| ApiError::internal_from("réinitialisation des mixes", error))?;
    }

    let rows = load_rows(state, user_id, &today, &week_start).await?;
    let has_daily = rows.iter().any(|row| row.kind == "daily");
    let has_discover = rows
        .iter()
        .any(|row| row.kind == "discover" && row.for_date == week_start);
    let has_daylist = rows
        .iter()
        .any(|row| row.kind == "daylist" && row.for_date == today);
    let has_radio = rows
        .iter()
        .any(|row| row.kind == "radio" && row.for_date == today);

    if !(has_daily && has_discover && has_daylist && has_radio) {
        let context = load_context(state, user_id).await?;
        let mut generated: Vec<NewMix> = Vec::new();
        if !context.pool.is_empty() {
            if !has_daily {
                generated.extend(generate_daily(&context, &today));
            }
            if !has_discover {
                generated.extend(generate_discover(&context, &week_start));
            }
            if !has_daylist {
                generated.extend(generate_daylist(&context, &today, hour));
            }
            if !has_radio {
                generated.extend(generate_radio(state, &context, &today, now).await);
            }
        }
        insert_mixes(state, user_id, &generated).await?;
    }

    let rows = load_rows(state, user_id, &today, &week_start).await?;
    build_views(state, &rows).await
}

pub async fn get_mix(state: &AppState, user_id: &str, id: &str) -> Result<MixView, ApiError> {
    let row: Option<MixRow> = sqlx::query_as(
        "SELECT id, kind, title, description, for_date, track_ids, meta, created_at \
         FROM mixes WHERE id = ? AND user_id = ?",
    )
    .bind(id)
    .bind(user_id)
    .fetch_optional(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture mix", error))?;
    let Some(row) = row else {
        return Err(ApiError::not_found("mix_not_found", "Mix not found"));
    };
    let mut views = build_views(state, std::slice::from_ref(&row)).await?;
    views
        .pop()
        .ok_or_else(|| ApiError::not_found("mix_not_found", "Mix not found"))
}

async fn load_rows(
    state: &AppState,
    user_id: &str,
    today: &str,
    week_start: &str,
) -> Result<Vec<MixRow>, ApiError> {
    sqlx::query_as(
        "SELECT id, kind, title, description, for_date, track_ids, meta, created_at \
         FROM mixes WHERE user_id = ? AND \
         ((kind IN ('daily', 'daylist', 'radio') AND for_date = ?) OR \
          (kind = 'discover' AND for_date = ?)) \
         ORDER BY CASE kind WHEN 'daily' THEN 0 WHEN 'discover' THEN 1 \
                            WHEN 'daylist' THEN 2 ELSE 3 END, id",
    )
    .bind(user_id)
    .bind(today)
    .bind(week_start)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture des mixes", error))
}

async fn insert_mixes(state: &AppState, user_id: &str, mixes: &[NewMix]) -> Result<(), ApiError> {
    if mixes.is_empty() {
        return Ok(());
    }
    let mut tx = state
        .db
        .begin()
        .await
        .map_err(|error| ApiError::internal_from("transaction mixes", error))?;
    for mix in mixes {
        let track_ids = serde_json::to_string(&mix.track_ids)
            .map_err(|error| ApiError::internal_from("sérialisation pistes mix", error))?;
        let meta = mix.meta.to_string();
        sqlx::query(
            "INSERT OR REPLACE INTO mixes \
             (id, user_id, kind, for_date, track_ids, created_at, title, description, meta) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&mix.id)
        .bind(user_id)
        .bind(&mix.kind)
        .bind(&mix.for_date)
        .bind(track_ids)
        .bind(mix.created_at)
        .bind(&mix.title)
        .bind(&mix.description)
        .bind(meta)
        .execute(&mut *tx)
        .await
        .map_err(|error| ApiError::internal_from("enregistrement mix", error))?;
    }
    tx.commit()
        .await
        .map_err(|error| ApiError::internal_from("validation mixes", error))?;
    Ok(())
}

async fn build_views(state: &AppState, rows: &[MixRow]) -> Result<Vec<MixView>, ApiError> {
    let parsed_ids: Vec<Vec<String>> = rows
        .iter()
        .map(|row| serde_json::from_str::<Vec<String>>(&row.track_ids).unwrap_or_default())
        .collect();

    let mut tracks: HashMap<String, Track> = HashMap::new();
    let indexed = search::indexed_tracks(state, 2_000)
        .await
        .unwrap_or_default();
    for meta in indexed {
        tracks.insert(meta.ref_id.clone(), meta.to_track());
    }

    let mut missing: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for ids in &parsed_ids {
        for id in ids {
            if !tracks.contains_key(id) && seen.insert(id.clone()) {
                missing.push(id.clone());
            }
        }
    }
    if !missing.is_empty()
        && let Ok(client) = subsonic_client(state).await
    {
        let results = join_all(missing.iter().map(|id| client.get_song(id))).await;
        for result in results.into_iter().flatten() {
            tracks.insert(result.id.clone(), result);
        }
    }

    Ok(rows
        .iter()
        .zip(parsed_ids)
        .map(|(row, ids)| MixView {
            id: row.id.clone(),
            kind: row.kind.clone(),
            title: row
                .title
                .clone()
                .unwrap_or_else(|| default_title(&row.kind)),
            description: row.description.clone().unwrap_or_default(),
            for_date: row.for_date.clone(),
            tracks: ids
                .iter()
                .filter_map(|id| tracks.get(id).cloned())
                .collect(),
            track_ids: ids,
            created_at: row.created_at,
            meta: row
                .meta
                .as_deref()
                .and_then(|raw| serde_json::from_str::<Value>(raw).ok())
                .unwrap_or(Value::Null),
        })
        .collect())
}

fn default_title(kind: &str) -> String {
    match kind {
        "daily" => "Daily Mix".to_string(),
        "discover" => "Discover Weekly".to_string(),
        "daylist" => "Daylist".to_string(),
        "radio" => "Radio".to_string(),
        _ => "Mix".to_string(),
    }
}

async fn load_context(state: &AppState, user_id: &str) -> Result<MixContext, ApiError> {
    let client = subsonic_client(state).await.ok();
    let mut pool_by_id: HashMap<String, Track> = HashMap::new();

    for meta in search::indexed_tracks(state, 500).await.unwrap_or_default() {
        pool_by_id.insert(meta.ref_id.clone(), meta.to_track());
    }

    if let Some(client) = &client
        && pool_by_id.len() < 40
        && let Ok(random) = client.get_random_songs(100, None).await
    {
        for track in random {
            pool_by_id.entry(track.id.clone()).or_insert(track);
        }
    }

    let favorites: Vec<(String, String)> = sqlx::query_as(
        "SELECT item_kind, item_id FROM favorites WHERE user_id = ? ORDER BY created_at DESC LIMIT 200",
    )
    .bind(user_id)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture favoris pour mixes", error))?;

    let mut favorite_tracks: Vec<String> = Vec::new();
    let mut favorite_artists: Vec<String> = Vec::new();
    for (kind, id) in &favorites {
        match kind.as_str() {
            "track" => favorite_tracks.push(id.clone()),
            "artist" => favorite_artists.push(id.clone()),
            _ => {}
        }
    }

    // Complète les pistes favorites absentes de l'index / du tirage aléatoire.
    let mut missing_favorites: Vec<String> = Vec::new();
    for id in &favorite_tracks {
        if !pool_by_id.contains_key(id)
            && let Ok(Some(meta)) = search::track_meta_by_id(state, id).await
        {
            pool_by_id.insert(id.clone(), meta.to_track());
        } else if !pool_by_id.contains_key(id) {
            missing_favorites.push(id.clone());
        }
    }
    if let Some(client) = &client
        && !missing_favorites.is_empty()
    {
        let results = join_all(missing_favorites.iter().map(|id| client.get_song(id))).await;
        for track in results.into_iter().flatten() {
            pool_by_id.insert(track.id.clone(), track);
        }
    }

    #[derive(FromRow)]
    struct PlayRow {
        track_id: String,
        artist_id: Option<String>,
        played_at: i64,
    }

    let plays: Vec<PlayRow> = sqlx::query_as(
        "SELECT track_id, artist_id, played_at FROM plays \
         WHERE user_id = ? ORDER BY played_at DESC LIMIT 500",
    )
    .bind(user_id)
    .fetch_all(&state.db)
    .await
    .map_err(|error| ApiError::internal_from("lecture historique pour mixes", error))?;

    let now = now_unix();
    let mut play_counts: HashMap<String, i64> = HashMap::new();
    let mut last_played: HashMap<String, i64> = HashMap::new();
    let mut recent_played: HashSet<String> = HashSet::new();
    for play in &plays {
        *play_counts.entry(play.track_id.clone()).or_insert(0) += 1;
        last_played
            .entry(play.track_id.clone())
            .and_modify(|value| *value = (*value).max(play.played_at))
            .or_insert(play.played_at);
        if now - play.played_at <= RECENT_WINDOW_SECS {
            recent_played.insert(play.track_id.clone());
        }
    }

    // Résout les morceaux écoutés absents de la bibliothèque chargée (limité).
    let mut missing_plays: Vec<String> = plays
        .iter()
        .filter(|play| !pool_by_id.contains_key(&play.track_id))
        .map(|play| play.track_id.clone())
        .collect();
    missing_plays.sort();
    missing_plays.dedup();
    missing_plays.truncate(100);
    if let Some(client) = &client
        && !missing_plays.is_empty()
    {
        let results = join_all(missing_plays.iter().map(|id| client.get_song(id))).await;
        for track in results.into_iter().flatten() {
            pool_by_id.insert(track.id.clone(), track);
        }
    }

    let mut artist_weights: HashMap<String, f64> = HashMap::new();
    let mut artist_labels: HashMap<String, String> = HashMap::new();
    let mut genre_weights: HashMap<String, f64> = HashMap::new();
    let mut genre_labels: HashMap<String, String> = HashMap::new();

    for play in &plays {
        let weight = if now - play.played_at <= 30 * 86_400 {
            3.0
        } else if now - play.played_at <= 90 * 86_400 {
            2.0
        } else {
            1.0
        };
        if let Some(track) = pool_by_id.get(&play.track_id) {
            add_track_weights(
                track,
                weight,
                &mut artist_weights,
                &mut artist_labels,
                &mut genre_weights,
                &mut genre_labels,
            );
        } else if let Some(artist_id) = &play.artist_id {
            *artist_weights.entry(artist_id.clone()).or_insert(0.0) += weight;
        }
    }
    for id in &favorite_tracks {
        if let Some(track) = pool_by_id.get(id) {
            add_track_weights(
                track,
                2.0,
                &mut artist_weights,
                &mut artist_labels,
                &mut genre_weights,
                &mut genre_labels,
            );
        }
    }
    for artist_id in &favorite_artists {
        if let Some(track) = pool_by_id
            .values()
            .find(|track| track.artist_id.as_deref() == Some(artist_id.as_str()))
        {
            let label = track.artist.clone().unwrap_or_else(|| artist_id.clone());
            artist_labels
                .entry(artist_id.clone())
                .or_insert_with(|| label.clone());
            *artist_weights.entry(artist_id.clone()).or_insert(0.0) += 3.0;
        } else {
            *artist_weights.entry(artist_id.clone()).or_insert(0.0) += 3.0;
        }
    }

    if let Some(client) = &client {
        // Récupère le nom des artistes favoris pas encore connus (best-effort).
        let unknown: Vec<String> = artist_weights
            .keys()
            .filter(|key| !artist_labels.contains_key(*key))
            .take(10)
            .cloned()
            .collect();
        if !unknown.is_empty() {
            let results = join_all(unknown.iter().map(|id| client.get_artist(id))).await;
            for (id, result) in unknown.into_iter().zip(results) {
                if let Ok((artist, _)) = result {
                    artist_labels.insert(id, artist.name);
                }
            }
        }
    }

    let mut pool: Vec<Track> = pool_by_id.into_values().collect();
    pool.sort_by(|left, right| left.id.cmp(&right.id));

    Ok(MixContext {
        user_id: user_id.to_string(),
        pool,
        play_counts,
        last_played,
        recent_played,
        artist_weights,
        artist_labels,
        genre_weights,
        genre_labels,
    })
}

fn add_track_weights(
    track: &Track,
    weight: f64,
    artist_weights: &mut HashMap<String, f64>,
    artist_labels: &mut HashMap<String, String>,
    genre_weights: &mut HashMap<String, f64>,
    genre_labels: &mut HashMap<String, String>,
) {
    if let Some(artist) = track
        .artist
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        let key = track
            .artist_id
            .clone()
            .unwrap_or_else(|| artist.to_lowercase());
        *artist_weights.entry(key.clone()).or_insert(0.0) += weight;
        artist_labels
            .entry(key)
            .or_insert_with(|| artist.to_string());
    }
    if let Some(genre) = track
        .genre
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        let key = genre.to_lowercase();
        *genre_weights.entry(key.clone()).or_insert(0.0) += weight;
        genre_labels.entry(key).or_insert_with(|| genre.to_string());
    }
}

fn sorted_weights(weights: &HashMap<String, f64>) -> Vec<(String, f64)> {
    let mut items: Vec<(String, f64)> = weights
        .iter()
        .filter(|(_, weight)| **weight > 0.0)
        .map(|(key, weight)| (key.clone(), *weight))
        .collect();
    items.sort_by(|left, right| {
        right
            .1
            .partial_cmp(&left.1)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| left.0.cmp(&right.0))
    });
    items
}

fn generate_daily(context: &MixContext, date: &str) -> Vec<NewMix> {
    if context.pool.is_empty() {
        return Vec::new();
    }
    let mut buckets: Vec<Bucket> = Vec::new();
    for (genre_key, _) in sorted_weights(&context.genre_weights).into_iter().take(4) {
        let label = context
            .genre_labels
            .get(&genre_key)
            .cloned()
            .unwrap_or_else(|| genre_key.clone());
        buckets.push(Bucket {
            description: format!("{label} picks shaped by your recent listening."),
            label,
            kind: BucketKind::Genre(genre_key),
        });
    }
    for (artist_key, _) in sorted_weights(&context.artist_weights).into_iter().take(2) {
        if let Some(label) = context.artist_labels.get(&artist_key)
            && !buckets
                .iter()
                .any(|bucket| bucket.label.eq_ignore_ascii_case(label))
        {
            buckets.push(Bucket {
                description: format!("Tracks from and around {label}."),
                label: label.clone(),
                kind: BucketKind::Artist(artist_key, label.clone()),
            });
        }
    }
    let target = if context.pool.len() >= 3 { 3 } else { 1 };
    while buckets.len() < target {
        buckets.push(Bucket {
            description: "A hand-picked blend from your library.".to_string(),
            label: String::new(),
            kind: BucketKind::Any,
        });
    }
    buckets.truncate(6);

    let mut used: HashSet<String> = HashSet::new();
    let mut mixes: Vec<NewMix> = Vec::new();
    let created_at = now_unix();
    for (index, bucket) in buckets.into_iter().enumerate() {
        let matching: Vec<Track> = context
            .pool
            .iter()
            .filter(|track| match &bucket.kind {
                BucketKind::Genre(key) => track
                    .genre
                    .as_deref()
                    .map(|genre| genre.to_lowercase().contains(key))
                    .unwrap_or(false),
                BucketKind::Artist(id, label) => {
                    track.artist_id.as_deref() == Some(id.as_str())
                        || track
                            .artist
                            .as_deref()
                            .map(|artist| artist.eq_ignore_ascii_case(label))
                            .unwrap_or(false)
                }
                BucketKind::Any => true,
            })
            .cloned()
            .collect();

        let seed_key = format!("{index}:{}", bucket.label);
        let mut ordered = seeded_order(&context.user_id, "daily", date, &seed_key, matching);
        // Évite les écoutes récentes en priorité.
        ordered.sort_by_key(|track| context.recent_played.contains(&track.id));

        let mut picked: Vec<Track> = Vec::new();
        for track in ordered {
            if picked.len() >= MIX_TRACK_LIMIT {
                break;
            }
            if used.contains(&track.id) && context.pool.len() > MIX_TRACK_LIMIT {
                continue;
            }
            if picked.iter().any(|item| item.id == track.id) {
                continue;
            }
            picked.push(track);
        }
        // Complète avec le reste du catalogue si le bucket est trop petit.
        if picked.len() < 5 && context.pool.len() > picked.len() {
            let mut rest: Vec<Track> = context
                .pool
                .iter()
                .filter(|track| {
                    !picked.iter().any(|item| item.id == track.id) && !used.contains(&track.id)
                })
                .cloned()
                .collect();
            let mut rest_ordered = seeded_order(
                &context.user_id,
                "daily",
                date,
                &format!("fill:{index}"),
                rest.clone(),
            );
            rest_ordered.sort_by_key(|track| context.recent_played.contains(&track.id));
            rest.clear();
            for track in rest_ordered {
                if picked.len() >= MIX_TRACK_LIMIT {
                    break;
                }
                picked.push(track);
            }
        }
        if picked.is_empty() {
            continue;
        }
        for track in &picked {
            used.insert(track.id.clone());
        }
        let title = if bucket.label.is_empty() {
            format!("Daily Mix {}", index + 1)
        } else {
            format!("Daily Mix {} · {}", index + 1, bucket.label)
        };
        let id = format!(
            "daily-{}",
            &sha256_hex(&format!(
                "{}:{}:{}:{}",
                context.user_id, date, index, bucket.label
            ))[..12]
        );
        mixes.push(NewMix {
            id,
            kind: "daily".to_string(),
            title,
            description: bucket.description,
            for_date: date.to_string(),
            track_ids: picked.into_iter().map(|track| track.id).collect(),
            meta: json!({ "label": bucket.label }),
            created_at,
        });
    }
    mixes
}

fn generate_discover(context: &MixContext, week_start: &str) -> Vec<NewMix> {
    if context.pool.is_empty() {
        return Vec::new();
    }
    let mut scored: Vec<(i64, u8, i64, i64, String, Track)> = context
        .pool
        .iter()
        .map(|track| {
            let play_count = context.play_counts.get(&track.id).copied().unwrap_or(0);
            let affinity = affinity_score(context, track);
            let recent = u8::from(context.recent_played.contains(&track.id));
            let last_played = context.last_played.get(&track.id).copied().unwrap_or(0);
            let hash = sha256_hex(&format!(
                "{}:discover:{}:{}",
                context.user_id, week_start, track.id
            ));
            (
                play_count,
                recent,
                last_played,
                -(affinity * 100.0).round() as i64,
                hash,
                track.clone(),
            )
        })
        .collect();
    scored.sort_by(|left, right| {
        left.0
            .cmp(&right.0)
            .then_with(|| left.1.cmp(&right.1))
            .then_with(|| left.2.cmp(&right.2))
            .then_with(|| left.3.cmp(&right.3))
            .then_with(|| left.4.cmp(&right.4))
    });
    let picked: Vec<String> = scored
        .into_iter()
        .take(DISCOVER_TRACK_LIMIT)
        .map(|(_, _, _, _, _, track)| track.id)
        .collect();
    if picked.is_empty() {
        return Vec::new();
    }
    vec![NewMix {
        id: format!(
            "discover-{}",
            &sha256_hex(&format!("{}:discover:{}", context.user_id, week_start))[..12]
        ),
        kind: "discover".to_string(),
        title: "Discover Weekly".to_string(),
        description: "Unplayed tracks from your library, tuned to your taste.".to_string(),
        for_date: week_start.to_string(),
        track_ids: picked,
        meta: json!({ "week_start": week_start }),
        created_at: now_unix(),
    }]
}

fn generate_daylist(context: &MixContext, date: &str, hour: u32) -> Vec<NewMix> {
    if context.pool.is_empty() {
        return Vec::new();
    }
    let (period, title, description, keywords): (&str, &str, &str, &[&str]) = match hour {
        0..=5 => (
            "night",
            "Night daylist",
            "Late-night electronic, ambient and downtempo.",
            &[
                "ambient",
                "electronic",
                "downtempo",
                "chill",
                "trip",
                "lo-fi",
                "lofi",
                "jazz",
            ],
        ),
        6..=11 => (
            "morning",
            "Morning daylist",
            "Fresh indie, pop and acoustic to start the day.",
            &[
                "pop",
                "indie",
                "folk",
                "acoustic",
                "classical",
                "jazz",
                "singer",
            ],
        ),
        12..=17 => (
            "afternoon",
            "Afternoon daylist",
            "Upbeat rock, funk, hip hop and dance for the afternoon.",
            &[
                "rock",
                "funk",
                "hip hop",
                "rap",
                "dance",
                "electronic",
                "house",
                "punk",
            ],
        ),
        _ => (
            "evening",
            "Evening daylist",
            "Warm soul, jazz, indie and electronic for the evening.",
            &[
                "soul",
                "jazz",
                "indie",
                "r&b",
                "rnb",
                "electronic",
                "synth",
                "rock",
            ],
        ),
    };

    let mut scored: Vec<(u8, i64, String, Track)> = context
        .pool
        .iter()
        .map(|track| {
            let haystack = format!(
                "{} {} {}",
                track.genre.as_deref().unwrap_or_default(),
                track.artist.as_deref().unwrap_or_default(),
                track.title
            )
            .to_lowercase();
            let keyword_score = keywords
                .iter()
                .filter(|keyword| haystack.contains(*keyword))
                .count() as f64
                * 2.0;
            let score = keyword_score + affinity_score(context, track);
            let recent = u8::from(context.recent_played.contains(&track.id));
            let hash = sha256_hex(&format!(
                "{}:daylist:{}:{}:{}",
                context.user_id, date, period, track.id
            ));
            (recent, -(score * 100.0).round() as i64, hash, track.clone())
        })
        .collect();
    scored.sort_by(|left, right| {
        left.0
            .cmp(&right.0)
            .then_with(|| left.1.cmp(&right.1))
            .then_with(|| left.2.cmp(&right.2))
    });
    let picked: Vec<String> = scored
        .into_iter()
        .take(DAYLIST_TRACK_LIMIT)
        .map(|(_, _, _, track)| track.id)
        .collect();
    if picked.is_empty() {
        return Vec::new();
    }
    vec![NewMix {
        id: format!(
            "daylist-{}",
            &sha256_hex(&format!("{}:daylist:{}", context.user_id, date))[..12]
        ),
        kind: "daylist".to_string(),
        title: title.to_string(),
        description: description.to_string(),
        for_date: date.to_string(),
        track_ids: picked,
        meta: json!({ "period": period }),
        created_at: now_unix(),
    }]
}

async fn generate_radio(
    state: &AppState,
    context: &MixContext,
    date: &str,
    created_at: i64,
) -> Vec<NewMix> {
    if context.pool.is_empty() && context.artist_weights.is_empty() {
        return Vec::new();
    }
    let client = subsonic_client(state).await.ok();
    let mut tracks: Vec<Track> = Vec::new();
    let mut description = "A random selection from your library.".to_string();

    let top_artist = sorted_weights(&context.artist_weights)
        .into_iter()
        .next()
        .and_then(|(key, _)| {
            context
                .artist_labels
                .get(&key)
                .map(|label| (key, label.clone()))
        });
    let top_genre = sorted_weights(&context.genre_weights)
        .into_iter()
        .next()
        .and_then(|(key, _)| context.genre_labels.get(&key).cloned());

    if let Some(client) = &client {
        if let Some((artist_id, label)) = &top_artist
            && let Ok(found) = client.get_similar_songs2(artist_id, 30).await
            && !found.is_empty()
        {
            tracks = found;
            description = format!("Similar tracks around {label}.");
        } else if let Some(genre) = &top_genre
            && let Ok(found) = client.get_random_songs(30, Some(genre)).await
            && !found.is_empty()
        {
            tracks = found;
            description = format!("{genre} radio from your library.");
        }
    }

    if tracks.is_empty() {
        tracks = seeded_order(
            &context.user_id,
            "radio",
            date,
            "pool",
            context.pool.clone(),
        );
        tracks.truncate(RADIO_TRACK_LIMIT);
    }
    let mut seen = HashSet::new();
    tracks.retain(|track| seen.insert(track.id.clone()));
    tracks.truncate(RADIO_TRACK_LIMIT);
    if tracks.is_empty() {
        return Vec::new();
    }
    let track_ids = tracks.into_iter().map(|track| track.id).collect();
    vec![NewMix {
        id: format!(
            "radio-{}",
            &sha256_hex(&format!("{}:radio:{}", context.user_id, date))[..12]
        ),
        kind: "radio".to_string(),
        title: "Radio".to_string(),
        description,
        for_date: date.to_string(),
        track_ids,
        meta: json!({}),
        created_at,
    }]
}

fn affinity_score(context: &MixContext, track: &Track) -> f64 {
    let mut score = 0.0;
    if let Some(artist) = track
        .artist
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        let key = track
            .artist_id
            .clone()
            .unwrap_or_else(|| artist.to_lowercase());
        score += context.artist_weights.get(&key).copied().unwrap_or(0.0);
    }
    if let Some(genre) = track.genre.as_deref() {
        score += context
            .genre_weights
            .get(&genre.to_lowercase())
            .copied()
            .unwrap_or(0.0);
    }
    score
}

fn seeded_order(
    user_id: &str,
    kind: &str,
    date: &str,
    seed: &str,
    tracks: Vec<Track>,
) -> Vec<Track> {
    let mut keyed: Vec<(String, Track)> = tracks
        .into_iter()
        .map(|track| {
            let key = sha256_hex(&format!("{user_id}:{kind}:{date}:{seed}:{}", track.id));
            (key, track)
        })
        .collect();
    keyed.sort_by(|left, right| {
        left.0
            .cmp(&right.0)
            .then_with(|| left.1.id.cmp(&right.1.id))
    });
    keyed.into_iter().map(|(_, track)| track).collect()
}

fn utc_seconds() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or(0)
}

/// Date UTC courante au format `YYYY-MM-DD` (exposée pour les réponses API).
pub fn today_date() -> String {
    date_string(utc_days())
}

fn utc_days() -> i64 {
    utc_seconds().div_euclid(86_400)
}

fn utc_hour() -> u32 {
    utc_seconds().rem_euclid(86_400) as u32 / 3_600
}

fn weekday_monday(days: i64) -> i64 {
    // 1970-01-01 était un jeudi (index 3 avec lundi = 0).
    (days + 3).rem_euclid(7)
}

fn date_string(days: i64) -> String {
    let (year, month, day) = civil_from_days(days);
    format!("{year:04}-{month:02}-{day:02}")
}

fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let year = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { year + 1 } else { year };
    (year, month as u32, day as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_dates_and_week_start() {
        assert_eq!(date_string(0), "1970-01-01");
        assert_eq!(date_string(20_000), "2024-10-04");
        assert_eq!(weekday_monday(0), 3);
        // 2024-10-04 est un vendredi : lundi = 2024-09-30.
        assert_eq!(date_string(20_000 - weekday_monday(20_000)), "2024-09-30");
    }

    #[test]
    fn deterministic_order_is_stable() {
        let track = |id: &str| Track {
            id: id.to_string(),
            title: id.to_string(),
            artist: None,
            artist_id: None,
            album: None,
            album_id: None,
            album_artist: None,
            track_number: None,
            disc_number: None,
            year: None,
            genre: None,
            duration: None,
            bit_rate: None,
            size: None,
            content_type: None,
            suffix: None,
            cover_art: None,
            artwork_url: None,
            play_count: None,
            replay_gain: None,
            music_brainz_id: None,
        };
        let input = vec![track("a"), track("b"), track("c")];
        let first: Vec<String> = seeded_order("u", "daily", "2026-01-01", "s", input.clone())
            .into_iter()
            .map(|t| t.id)
            .collect();
        let second: Vec<String> = seeded_order("u", "daily", "2026-01-01", "s", input)
            .into_iter()
            .map(|t| t.id)
            .collect();
        assert_eq!(first, second);
        assert_eq!(first.len(), 3);
    }
}
