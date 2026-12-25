//! Coque Tauri 2 de 7MI (Option B — SPA embarquée).
//!
//! Le frontend React est embarqué via `frontendDist` ; toutes les requêtes API,
//! l'audio et les pochettes passent par le Core distant avec CORS et un jeton
//! Bearer. Le jeton n'est jamais écrit dans localStorage : il est conservé dans
//! le trousseau de l'OS (Secret Service / Keychain / Credential Manager).

use keyring::Entry;

const KEYCHAIN_SERVICE: &str = "online.7mi.desktop";
const KEYCHAIN_ACCOUNT: &str = "session-token";

fn keychain_entry() -> Result<Entry, String> {
    Entry::new(KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT).map_err(|error| error.to_string())
}

#[tauri::command]
fn store_session_token(token: String) -> Result<(), String> {
    if token.trim().is_empty() || token.len() > 4096 {
        return Err("invalid session token".to_string());
    }
    keychain_entry()?
        .set_password(&token)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn load_session_token() -> Result<Option<String>, String> {
    match keychain_entry()?.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
fn clear_session_token() -> Result<(), String> {
    match keychain_entry()?.delete_credential() {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            store_session_token,
            load_session_token,
            clear_session_token
        ])
        .run(tauri::generate_context!())
        .expect("error while running 7MI desktop");
}
