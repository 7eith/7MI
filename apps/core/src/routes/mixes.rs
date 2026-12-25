use axum::{
    Json,
    extract::{Path, Query, State},
};
use serde::{Deserialize, Serialize};

use crate::{
    auth::CurrentUser,
    error::ApiError,
    mixes::{self, MixView},
    state::AppState,
};

#[derive(Serialize)]
pub struct MixesResponse {
    pub date: String,
    pub mixes: Vec<MixView>,
}

#[derive(Deserialize, Default)]
pub struct MixesQuery {
    #[serde(default)]
    pub refresh: Option<String>,
}

fn wants_refresh(value: Option<&str>) -> bool {
    matches!(value, Some("1" | "true" | "yes" | "on"))
}

pub async fn list_mixes(
    State(state): State<AppState>,
    current: CurrentUser,
    Query(query): Query<MixesQuery>,
) -> Result<Json<MixesResponse>, ApiError> {
    let refresh = wants_refresh(query.refresh.as_deref());
    let mixes = mixes::list_mixes(&state, &current.user.id, refresh).await?;
    Ok(Json(MixesResponse {
        date: mixes::today_date(),
        mixes,
    }))
}

pub async fn refresh_mixes(
    State(state): State<AppState>,
    current: CurrentUser,
) -> Result<Json<MixesResponse>, ApiError> {
    let mixes = mixes::list_mixes(&state, &current.user.id, true).await?;
    Ok(Json(MixesResponse {
        date: mixes::today_date(),
        mixes,
    }))
}

pub async fn get_mix(
    State(state): State<AppState>,
    current: CurrentUser,
    Path(id): Path<String>,
) -> Result<Json<MixView>, ApiError> {
    let mix = mixes::get_mix(&state, &current.user.id, &id).await?;
    Ok(Json(mix))
}
