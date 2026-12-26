use std::time::Duration;

use serde::Deserialize;

use crate::{
    integrations::{metadata::metadata_client, musicbrainz::MbAlbum},
    state::AppState,
};

const IMAGE_TIMEOUT: Duration = Duration::from_secs(20);
/// Les pochettes haute résolution (2000 px) peuvent dépasser 5 Mo en PNG.
const MAX_IMAGE_BYTES: usize = 10 * 1024 * 1024;

#[derive(Debug)]
pub struct CoverImage {
    pub bytes: Vec<u8>,
    pub content_type: String,
}

#[derive(Debug, thiserror::Error)]
pub enum CoverError {
    #[error("cover providers are unreachable")]
    Unreachable,
}

enum Fetch {
    Found(CoverImage),
    NotFound,
    Failed(String),
}

/// Cherche la meilleure pochette disponible : Cover Art Archive en 1200 px d'abord,
/// puis iTunes (jusqu'à 2000 px) et Deezer (1000 px) à partir des métadonnées de l'album.
///
/// `Ok(None)` signifie qu'aucune source ne possède la pochette ; `Err(Unreachable)`
/// qu'au moins une source a échoué sans réponse « introuvable » (pas de cache négatif).
pub async fn fetch_cover(state: &AppState, mbid: &str) -> Result<Option<CoverImage>, CoverError> {
    let http = &state.http;
    let mut failed = false;

    let coverart = format!(
        "{}/release-group/{mbid}/front-1200",
        state.config.coverart_url.trim_end_matches('/')
    );
    match fetch_image(http, &coverart).await {
        Fetch::Found(image) => return Ok(Some(image)),
        Fetch::NotFound => {}
        Fetch::Failed(error) => {
            failed = true;
            tracing::debug!(%error, mbid, "Cover Art Archive indisponible");
        }
    }

    let album = match metadata_client(state).release_group(mbid).await {
        Ok(album) => album,
        Err(error) => {
            failed = true;
            tracing::debug!(%error, mbid, "métadonnées indisponibles pour la pochette");
            None
        }
    };
    if let Some(album) = album {
        match itunes_cover(http, &state.config.itunes_url, &album).await {
            Fetch::Found(image) => return Ok(Some(image)),
            Fetch::NotFound => {}
            Fetch::Failed(error) => {
                failed = true;
                tracing::debug!(%error, mbid, "recherche iTunes indisponible");
            }
        }
        match deezer_cover(http, &state.config.deezer_url, &album).await {
            Fetch::Found(image) => return Ok(Some(image)),
            Fetch::NotFound => {}
            Fetch::Failed(error) => {
                failed = true;
                tracing::debug!(%error, mbid, "recherche Deezer indisponible");
            }
        }
    }

    if failed {
        Err(CoverError::Unreachable)
    } else {
        Ok(None)
    }
}

async fn fetch_image(http: &reqwest::Client, url: &str) -> Fetch {
    let response = match http.get(url).timeout(IMAGE_TIMEOUT).send().await {
        Ok(response) => response,
        Err(error) => return Fetch::Failed(error.to_string()),
    };
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Fetch::NotFound;
    }
    if !response.status().is_success() {
        return Fetch::Failed(format!("HTTP {}", response.status().as_u16()));
    }
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(';').next())
        .map(str::trim)
        .filter(|value| value.starts_with("image/") && !value.contains("svg"))
        .map(str::to_string);
    let Some(content_type) = content_type else {
        return Fetch::Failed("contenu non image".to_string());
    };
    let bytes = match response.bytes().await {
        Ok(bytes) => bytes.to_vec(),
        Err(error) => return Fetch::Failed(error.to_string()),
    };
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_BYTES {
        return Fetch::Failed("taille d'image invalide".to_string());
    }
    Fetch::Found(CoverImage {
        bytes,
        content_type,
    })
}

struct ArtCandidate {
    title: String,
    artist: String,
    /// URLs par ordre de qualité décroissante.
    urls: Vec<String>,
}

fn normalize(value: &str) -> String {
    value
        .chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// Score de correspondance titre + artiste ; `None` si l'un des deux ne correspond pas.
fn match_score(album: &MbAlbum, title: &str, artist: &str) -> Option<i64> {
    let wanted_title = normalize(&album.title);
    let candidate_title = normalize(title);
    let wanted_artist = normalize(&album.artist);
    let candidate_artist = normalize(artist);
    if wanted_title.is_empty()
        || candidate_title.is_empty()
        || wanted_artist.is_empty()
        || candidate_artist.is_empty()
    {
        return None;
    }
    let title_score = if candidate_title == wanted_title {
        100
    } else if candidate_title.contains(&wanted_title) || wanted_title.contains(&candidate_title) {
        60
    } else {
        return None;
    };
    let artist_score = if candidate_artist == wanted_artist {
        100
    } else if candidate_artist.contains(&wanted_artist) || wanted_artist.contains(&candidate_artist)
    {
        60
    } else {
        return None;
    };
    Some(title_score + artist_score)
}

async fn fetch_best_candidate(
    http: &reqwest::Client,
    candidates: &[ArtCandidate],
    album: &MbAlbum,
) -> Fetch {
    let mut ranked: Vec<(i64, &ArtCandidate)> = candidates
        .iter()
        .filter_map(|candidate| {
            match_score(album, &candidate.title, &candidate.artist).map(|score| (score, candidate))
        })
        .collect();
    ranked.sort_by_key(|(score, _)| std::cmp::Reverse(*score));

    let mut failed = None;
    for (_, candidate) in ranked {
        for url in &candidate.urls {
            match fetch_image(http, url).await {
                Fetch::Found(image) => return Fetch::Found(image),
                Fetch::NotFound => {}
                Fetch::Failed(error) => failed = Some(error),
            }
        }
    }
    match failed {
        Some(error) => Fetch::Failed(error),
        None => Fetch::NotFound,
    }
}

#[derive(Debug, Deserialize, Default)]
struct ItunesSearch {
    #[serde(default)]
    results: Vec<ItunesAlbum>,
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct ItunesAlbum {
    #[serde(default)]
    collection_name: String,
    #[serde(default)]
    artist_name: String,
    #[serde(default)]
    artwork_url100: String,
}

/// L'API iTunes ne donne qu'une URL 100 px ; le CDN Apple sert la même image jusqu'en 2000 px.
fn itunes_artwork_candidates(url: &str) -> Vec<String> {
    let url = url.trim();
    if url.is_empty() {
        return Vec::new();
    }
    if url.contains("100x100bb") {
        ["2000x2000bb", "1200x1200bb", "600x600bb"]
            .into_iter()
            .map(|size| url.replace("100x100bb", size))
            .collect()
    } else {
        vec![url.to_string()]
    }
}

async fn itunes_cover(http: &reqwest::Client, base_url: &str, album: &MbAlbum) -> Fetch {
    let term = format!("{} {}", album.artist, album.title);
    let response = match http
        .get(format!("{}/search", base_url.trim_end_matches('/')))
        .query(&[
            ("term", term.as_str()),
            ("media", "music"),
            ("entity", "album"),
            ("limit", "10"),
        ])
        .timeout(IMAGE_TIMEOUT)
        .send()
        .await
    {
        Ok(response) => response,
        Err(error) => return Fetch::Failed(error.to_string()),
    };
    if !response.status().is_success() {
        return Fetch::Failed(format!("HTTP {}", response.status().as_u16()));
    }
    let payload: ItunesSearch = match response.json().await {
        Ok(payload) => payload,
        Err(error) => return Fetch::Failed(error.to_string()),
    };
    let candidates: Vec<ArtCandidate> = payload
        .results
        .into_iter()
        .filter_map(|item| {
            let urls = itunes_artwork_candidates(&item.artwork_url100);
            if urls.is_empty() {
                return None;
            }
            Some(ArtCandidate {
                title: item.collection_name,
                artist: item.artist_name,
                urls,
            })
        })
        .collect();
    fetch_best_candidate(http, &candidates, album).await
}

#[derive(Debug, Deserialize, Default)]
struct DeezerSearch {
    #[serde(default)]
    data: Vec<DeezerAlbum>,
}

#[derive(Debug, Deserialize, Default)]
struct DeezerAlbum {
    #[serde(default)]
    title: String,
    #[serde(default)]
    artist: Option<DeezerArtist>,
    #[serde(default)]
    cover_xl: Option<String>,
    #[serde(default)]
    cover_big: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
struct DeezerArtist {
    #[serde(default)]
    name: String,
}

async fn deezer_cover(http: &reqwest::Client, base_url: &str, album: &MbAlbum) -> Fetch {
    let term = format!("{} {}", album.artist, album.title);
    let response = match http
        .get(format!("{}/search/album", base_url.trim_end_matches('/')))
        .query(&[("q", term.as_str()), ("limit", "10")])
        .timeout(IMAGE_TIMEOUT)
        .send()
        .await
    {
        Ok(response) => response,
        Err(error) => return Fetch::Failed(error.to_string()),
    };
    if !response.status().is_success() {
        return Fetch::Failed(format!("HTTP {}", response.status().as_u16()));
    }
    let payload: DeezerSearch = match response.json().await {
        Ok(payload) => payload,
        Err(error) => return Fetch::Failed(error.to_string()),
    };
    let candidates: Vec<ArtCandidate> = payload
        .data
        .into_iter()
        .filter_map(|item| {
            let artist = item.artist.map(|artist| artist.name).unwrap_or_default();
            let mut urls = Vec::new();
            if let Some(url) = item.cover_xl.filter(|url| !url.trim().is_empty()) {
                urls.push(url);
            }
            if let Some(url) = item.cover_big.filter(|url| !url.trim().is_empty()) {
                urls.push(url);
            }
            if urls.is_empty() {
                return None;
            }
            Some(ArtCandidate {
                title: item.title,
                artist,
                urls,
            })
        })
        .collect();
    fetch_best_candidate(http, &candidates, album).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn album() -> MbAlbum {
        MbAlbum::new(
            "rg-1",
            "Discovery",
            "Daft Punk",
            Some(2001),
            Some("Album".to_string()),
            Vec::new(),
            0,
        )
        .unwrap()
    }

    #[test]
    fn itunes_artwork_is_upgraded_to_high_resolution() {
        let urls = itunes_artwork_candidates(
            "https://is1-ssl.mzstatic.com/image/thumb/Music/x.jpg/100x100bb.jpg",
        );
        assert_eq!(
            urls[0],
            "https://is1-ssl.mzstatic.com/image/thumb/Music/x.jpg/2000x2000bb.jpg"
        );
        assert_eq!(urls.len(), 3);
        assert!(itunes_artwork_candidates("  ").is_empty());
    }

    #[test]
    fn matching_prefers_exact_title_and_artist() {
        let album = album();
        assert_eq!(match_score(&album, "Discovery", "Daft Punk"), Some(200));
        assert_eq!(
            match_score(&album, "Discovery (Deluxe Edition)", "Daft Punk"),
            Some(160)
        );
        assert!(match_score(&album, "Discovery", "Someone Else").is_none());
        assert!(match_score(&album, "Random Access Memories", "Daft Punk").is_none());
    }
}
