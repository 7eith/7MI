use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{
    crypto::now_unix,
    error::ApiError,
    integrations::{navidrome::NavidromeTrackMeta, subsonic_client},
    state::AppState,
};

const LRCLIB_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_LYRICS_BYTES: usize = 512 * 1024;
const POSITIVE_TTL_SECS: i64 = 7 * 86_400;
const NEGATIVE_TTL_SECS: i64 = 86_400;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LyricWord {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LyricLine {
    /// Start time in seconds (absent for unsynchronized lyrics).
    pub start: Option<f64>,
    /// End time in seconds when known (next line start or OpenSubsonic end).
    pub end: Option<f64>,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub words: Option<Vec<LyricWord>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LyricsPayload {
    /// `navidrome`, `lrclib` or `none`.
    pub source: String,
    pub synced: bool,
    pub lines: Vec<LyricLine>,
    pub plain: Option<String>,
}

impl LyricsPayload {
    pub fn none() -> Self {
        Self {
            source: "none".to_string(),
            synced: false,
            lines: Vec::new(),
            plain: None,
        }
    }

    pub fn is_empty(&self) -> bool {
        self.lines.is_empty() && self.plain.as_deref().unwrap_or_default().trim().is_empty()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CachedLyrics {
    expires_at: i64,
    lyrics: LyricsPayload,
}

/// Résout les paroles d'un morceau : OpenSubsonic (`getLyricsBySongId`) d'abord,
/// puis repli LRCLIB (recherche par artiste/titre/album/durée). Le résultat est
/// mis en cache disque, y compris les résultats négatifs (TTL plus court).
pub async fn resolve_lyrics(state: &AppState, track_id: &str) -> Result<LyricsPayload, ApiError> {
    let now = now_unix();
    let cache_dir = state.config.cache_dir.join("lyrics");
    let cache_key = crate::crypto::sha256_hex(&format!("lyrics:v2:{track_id}"));
    let cache_path = cache_dir.join(format!("{cache_key}.json"));
    if let Ok(raw) = std::fs::read_to_string(&cache_path)
        && let Ok(cached) = serde_json::from_str::<CachedLyrics>(&raw)
        && cached.expires_at > now
    {
        return Ok(cached.lyrics);
    }

    let client = subsonic_client(state).await?;

    let mut lyrics = LyricsPayload::none();
    let mut found = false;
    match client.get_lyrics_by_song_id(track_id).await {
        Ok(value) => {
            if let Some(payload) = normalize_navidrome_lyrics(&value)
                && !payload.is_empty()
            {
                lyrics = payload;
                found = true;
            }
        }
        Err(error) => {
            tracing::debug!(%error, track_id, "paroles OpenSubsonic indisponibles — repli LRCLIB");
        }
    }

    if !found {
        let meta = client
            .get_song_meta(track_id)
            .await
            .map_err(ApiError::from)?;
        if let Some(payload) = fetch_lrclib(state, &meta).await {
            lyrics = payload;
        }
    }

    let ttl = if lyrics.is_empty() {
        NEGATIVE_TTL_SECS
    } else {
        POSITIVE_TTL_SECS
    };
    let cached = CachedLyrics {
        expires_at: now + ttl,
        lyrics: lyrics.clone(),
    };
    if let Err(error) = write_cached_lyrics(&cache_dir, &cache_key, &cached) {
        tracing::warn!(%error, "écriture cache paroles impossible");
    }

    Ok(lyrics)
}

fn write_cached_lyrics(
    dir: &std::path::Path,
    key: &str,
    value: &CachedLyrics,
) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let tmp = dir.join(format!("{key}.{}.tmp", std::process::id()));
    std::fs::write(&tmp, serde_json::to_vec(value).unwrap_or_default())?;
    std::fs::rename(&tmp, dir.join(format!("{key}.json")))?;
    Ok(())
}

/// Normalise `lyricsList` (OpenSubsonic) en lignes horodatées en secondes.
pub fn normalize_navidrome_lyrics(value: &Value) -> Option<LyricsPayload> {
    let list = value.get("structuredLyrics").and_then(Value::as_array)?;
    if list.is_empty() {
        return None;
    }
    // Préférer la première version synchronisée, sinon la première disponible.
    let chosen = list
        .iter()
        .find(|item| item.get("synced").and_then(Value::as_bool) == Some(true))
        .or_else(|| list.first())?;

    let synced = chosen
        .get("synced")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let mut lines: Vec<LyricLine> = chosen
        .get("line")
        .and_then(Value::as_array)
        .map(|raw_lines| {
            raw_lines
                .iter()
                .filter_map(|raw| {
                    let text = raw
                        .get("value")
                        .and_then(Value::as_str)
                        .unwrap_or_default()
                        .to_string();
                    if text.trim().is_empty() {
                        return None;
                    }
                    let start = raw
                        .get("start")
                        .and_then(Value::as_f64)
                        .map(|ms| ms / 1000.0);
                    let end = raw.get("end").and_then(Value::as_f64).map(|ms| ms / 1000.0);
                    Some(LyricLine {
                        start,
                        end,
                        text,
                        words: None,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    if synced {
        lines.sort_by(|a, b| {
            a.start
                .unwrap_or(0.0)
                .partial_cmp(&b.start.unwrap_or(0.0))
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        fill_line_ends(&mut lines);
    }

    let plain = if lines.is_empty() {
        chosen
            .get("value")
            .and_then(Value::as_str)
            .map(ToOwned::to_owned)
    } else {
        None
    };
    if lines.is_empty() && plain.as_deref().unwrap_or_default().trim().is_empty() {
        return None;
    }
    if lines.is_empty()
        && let Some(text) = plain.as_ref()
    {
        lines = text
            .lines()
            .map(|line| LyricLine {
                start: None,
                end: None,
                text: line.to_string(),
                words: None,
            })
            .collect();
    }

    Some(LyricsPayload {
        source: "navidrome".to_string(),
        synced: synced && lines.iter().any(|line| line.start.is_some()),
        lines,
        plain,
    })
}

async fn fetch_lrclib(state: &AppState, meta: &NavidromeTrackMeta) -> Option<LyricsPayload> {
    if meta.title.trim().is_empty() || meta.artist.trim().is_empty() {
        return None;
    }
    {
        let mut limiter = state.lrclib_limiter.lock().await;
        if !limiter.check("lrclib") {
            tracing::warn!("limiteur LRCLIB atteint — paroles ignorées pour ce morceau");
            return None;
        }
        limiter.record("lrclib");
    }

    let base = state.config.lrclib_url.trim_end_matches('/');
    let client = &state.http;
    let user_agent = &state.config.musicbrainz_user_agent;

    // 1) Correspondance exacte par métadonnées + durée.
    let mut query: Vec<(&str, String)> = vec![
        ("artist_name", meta.artist.clone()),
        ("track_name", meta.title.clone()),
    ];
    if let Some(album) = meta.album.as_ref().filter(|value| !value.trim().is_empty()) {
        query.push(("album_name", album.clone()));
    }
    if let Some(duration) = meta.duration.filter(|value| *value > 0) {
        query.push(("duration", duration.to_string()));
    }
    let exact = client
        .get(format!("{base}/api/get"))
        .query(&query)
        .header(reqwest::header::USER_AGENT, user_agent)
        .timeout(LRCLIB_TIMEOUT)
        .send()
        .await;
    if let Ok(response) = exact
        && response.status().is_success()
        && let Some(payload) = decode_lrclib_body(client_response_bytes(response).await, true).await
    {
        return Some(payload);
    }

    // 2) Recherche libre, on retient le premier résultat exploitable.
    let search = client
        .get(format!("{base}/api/search"))
        .query(&[
            ("track_name", meta.title.as_str()),
            ("artist_name", meta.artist.as_str()),
        ])
        .header(reqwest::header::USER_AGENT, user_agent)
        .timeout(LRCLIB_TIMEOUT)
        .send()
        .await;
    match search {
        Ok(response) if response.status().is_success() => {
            if let Some(bytes) = client_response_bytes(response).await
                && let Ok(items) = serde_json::from_slice::<Vec<Value>>(&bytes)
            {
                for item in items {
                    if let Some(payload) = lyrics_from_lrclib_json(&item) {
                        return Some(payload);
                    }
                }
            }
        }
        Ok(response) => {
            tracing::debug!(status = %response.status(), "recherche LRCLIB sans succès");
        }
        Err(error) => {
            tracing::debug!(%error, "LRCLIB injoignable");
        }
    }
    None
}

async fn client_response_bytes(response: reqwest::Response) -> Option<Vec<u8>> {
    if let Some(length) = response.content_length()
        && length as usize > MAX_LYRICS_BYTES
    {
        return None;
    }
    let bytes = response.bytes().await.ok()?;
    if bytes.len() > MAX_LYRICS_BYTES {
        return None;
    }
    Some(bytes.to_vec())
}

async fn decode_lrclib_body(bytes: Option<Vec<u8>>, synced_only: bool) -> Option<LyricsPayload> {
    let bytes = bytes?;
    let value = serde_json::from_slice::<Value>(&bytes).ok()?;
    let payload = lyrics_from_lrclib_json(&value)?;
    if synced_only && !payload.synced {
        return None;
    }
    Some(payload)
}

fn lyrics_from_lrclib_json(value: &Value) -> Option<LyricsPayload> {
    let synced_lyrics = value
        .get("syncedLyrics")
        .and_then(Value::as_str)
        .filter(|text| !text.trim().is_empty());
    let plain_lyrics = value
        .get("plainLyrics")
        .and_then(Value::as_str)
        .filter(|text| !text.trim().is_empty());

    if let Some(lrc) = synced_lyrics {
        let mut lines = parse_lrc(lrc);
        if !lines.is_empty() {
            fill_line_ends(&mut lines);
            return Some(LyricsPayload {
                source: "lrclib".to_string(),
                synced: true,
                lines,
                plain: plain_lyrics.map(ToOwned::to_owned),
            });
        }
    }

    let plain = plain_lyrics?;
    let lines = plain
        .lines()
        .map(|line| LyricLine {
            start: None,
            end: None,
            text: line.to_string(),
            words: None,
        })
        .collect();
    Some(LyricsPayload {
        source: "lrclib".to_string(),
        synced: false,
        lines,
        plain: Some(plain.to_string()),
    })
}

type RawWord = (f64, String);
type ParsedLrcLine = (f64, String, Option<Vec<RawWord>>);

/// Parse un LRC (lignes `[mm:ss.xx]` et timings mot à mot `<mm:ss.xx>`).
pub fn parse_lrc(input: &str) -> Vec<LyricLine> {
    let mut parsed: Vec<ParsedLrcLine> = Vec::new();
    for raw in input.lines() {
        let mut rest = raw.trim_start();
        let mut timestamps: Vec<f64> = Vec::new();
        while let Some(after_open) = rest.strip_prefix('[') {
            let Some(close) = after_open.find(']') else {
                break;
            };
            let inside = &after_open[..close];
            if let Some(seconds) = parse_lrc_timestamp(inside) {
                timestamps.push(seconds);
                rest = &after_open[close + 1..];
            } else {
                // Métadonnée ([ar:...], [ti:...]) : ignorer la ligne complète.
                rest = "";
                break;
            }
        }
        if timestamps.is_empty() {
            continue;
        }
        let (text, words) = parse_inline_words(rest.trim());
        for start in timestamps {
            parsed.push((start, text.clone(), words.clone()));
        }
    }
    parsed.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));

    // Supprime les doublons exacts (même horodatage et même texte).
    let mut lines: Vec<LyricLine> = Vec::with_capacity(parsed.len());
    for (start, text, raw_words) in parsed {
        if lines
            .last()
            .is_some_and(|last| last.start == Some(start) && last.text == text)
        {
            continue;
        }
        let words = raw_words.map(|items| {
            let mut finished: Vec<LyricWord> = items
                .into_iter()
                .map(|(word_start, text)| LyricWord {
                    start: word_start,
                    end: word_start,
                    text,
                })
                .collect();
            for index in 0..finished.len() {
                let next_end = finished
                    .get(index + 1)
                    .map(|next| next.start)
                    .unwrap_or(start);
                finished[index].end = next_end.max(finished[index].start);
            }
            finished
        });
        lines.push(LyricLine {
            start: Some(start),
            end: None,
            text,
            words,
        });
    }
    fill_line_ends(&mut lines);
    lines
}

fn parse_inline_words(text: &str) -> (String, Option<Vec<RawWord>>) {
    if !text.contains('<') {
        return (text.to_string(), None);
    }
    let bytes = text.as_bytes();
    let mut output = String::new();
    let mut words: Vec<RawWord> = Vec::new();
    let mut current_start: Option<f64> = None;
    let mut cursor = 0usize;
    let mut pending_text = String::new();

    while cursor < bytes.len() {
        if bytes[cursor] == b'<'
            && let Some(close_rel) = text[cursor + 1..].find('>')
        {
            let inside = &text[cursor + 1..cursor + 1 + close_rel];
            if let Some(seconds) = parse_lrc_timestamp(inside) {
                if let Some(start) = current_start {
                    let chunk = std::mem::take(&mut pending_text);
                    if !chunk.is_empty() {
                        words.push((start, chunk));
                    }
                } else {
                    pending_text.clear();
                }
                current_start = Some(seconds);
                cursor += close_rel + 2;
                continue;
            }
        }
        let ch = text[cursor..].chars().next().unwrap_or(' ');
        pending_text.push(ch);
        output.push(ch);
        cursor += ch.len_utf8();
    }
    if let Some(start) = current_start {
        let chunk = std::mem::take(&mut pending_text);
        if !chunk.is_empty() {
            words.push((start, chunk));
        }
    } else {
        output.push_str(&pending_text);
    }

    if words.is_empty() {
        (output.trim().to_string(), None)
    } else {
        (output.trim().to_string(), Some(words))
    }
}

/// Accepte `mm:ss`, `mm:ss.xx`, `mm:ss.xxx` (ou `mm:ss:xx`).
pub fn parse_lrc_timestamp(raw: &str) -> Option<f64> {
    let raw = raw.trim();
    let (minutes_raw, rest) = raw.split_once(':')?;
    let minutes: u64 = minutes_raw.trim().parse().ok()?;
    let (seconds_raw, fraction_raw) = match rest.split_once(['.', ':']) {
        Some((seconds, fraction)) => (seconds, Some(fraction)),
        None => (rest, None),
    };
    let seconds: u64 = seconds_raw.trim().parse().ok()?;
    if seconds >= 60 {
        return None;
    }
    let fraction = match fraction_raw {
        Some(raw) if !raw.is_empty() && raw.chars().all(|c| c.is_ascii_digit()) => {
            let mut digits = raw.chars().take(3).collect::<String>();
            while digits.len() < 3 {
                digits.push('0');
            }
            digits.parse::<u64>().ok()?
        }
        Some(_) => return None,
        None => 0,
    };
    Some(minutes as f64 * 60.0 + seconds as f64 + fraction as f64 / 1000.0)
}

fn fill_line_ends(lines: &mut [LyricLine]) {
    for index in 0..lines.len() {
        if lines[index].end.is_some() {
            continue;
        }
        let next_start = lines[index + 1..].iter().find_map(|line| line.start);
        if let Some(next_start) = next_start
            && let Some(start) = lines[index].start
        {
            lines[index].end = Some(next_start.max(start));
        }
        if let Some(words) = lines[index].words.as_mut() {
            let line_end = lines[index].end;
            for word_index in 0..words.len() {
                let next = words
                    .get(word_index + 1)
                    .map(|word| word.start)
                    .or(line_end)
                    .unwrap_or(words[word_index].start);
                words[word_index].end = next.max(words[word_index].start);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_timestamps_variants() {
        assert_eq!(parse_lrc_timestamp("01:02"), Some(62.0));
        assert_eq!(parse_lrc_timestamp("01:02.5"), Some(62.5));
        assert_eq!(parse_lrc_timestamp("01:02.34"), Some(62.34));
        assert_eq!(parse_lrc_timestamp("01:02.345"), Some(62.345));
        assert_eq!(parse_lrc_timestamp("ar:Artist"), None);
        assert_eq!(parse_lrc_timestamp("01:75.00"), None);
    }

    #[test]
    fn parses_lrc_lines_and_repeated_timestamps() {
        let lrc =
            "[ar:Daft Punk]\n[00:01.00]One more time\n[00:03.50][00:05.00]We're gonna celebrate\n";
        let lines = parse_lrc(lrc);
        assert_eq!(lines.len(), 3);
        assert_eq!(lines[0].start, Some(1.0));
        assert_eq!(lines[0].text, "One more time");
        assert_eq!(lines[1].start, Some(3.5));
        assert_eq!(lines[1].end, Some(5.0));
        assert_eq!(lines[2].start, Some(5.0));
        assert_eq!(lines[2].end, None);
    }

    #[test]
    fn parses_word_level_timings() {
        let lrc = "[00:10.00]<00:10.00>One <00:10.40>more <00:10.80>time\n[00:12.00]end";
        let lines = parse_lrc(lrc);
        assert_eq!(lines[0].text, "One more time");
        let words = lines[0].words.as_ref().expect("mots");
        assert_eq!(words.len(), 3);
        assert_eq!(words[0].start, 10.0);
        assert_eq!(words[0].end, 10.4);
        assert_eq!(words[2].end, 12.0);
    }

    #[test]
    fn normalizes_navidrome_lyrics_preferring_synced() {
        let value = json!({
            "structuredLyrics": [
                { "synced": false, "value": "plain version" },
                {
                    "synced": true,
                    "line": [
                        { "start": 1000, "value": "First" },
                        { "start": 2500, "value": "Second" }
                    ]
                }
            ]
        });
        let payload = normalize_navidrome_lyrics(&value).expect("paroles");
        assert_eq!(payload.source, "navidrome");
        assert!(payload.synced);
        assert_eq!(payload.lines.len(), 2);
        assert_eq!(payload.lines[0].start, Some(1.0));
        assert_eq!(payload.lines[0].end, Some(2.5));
    }

    #[test]
    fn builds_plain_fallback_from_lrclib() {
        let payload = lyrics_from_lrclib_json(&json!({
            "syncedLyrics": null,
            "plainLyrics": "line one\nline two"
        }))
        .expect("paroles");
        assert_eq!(payload.source, "lrclib");
        assert!(!payload.synced);
        assert_eq!(payload.lines.len(), 2);
        assert_eq!(payload.lines[1].text, "line two");
    }
}
