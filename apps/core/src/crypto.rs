use aes_gcm::{
    Aes256Gcm, KeyInit, Nonce,
    aead::{Aead, Payload},
};
use argon2::{
    Argon2,
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use md5::{Digest as Md5Digest, Md5};
use rand::{RngCore, rngs::OsRng};
use sha2::{Digest as Sha256Digest, Sha256};
use std::time::{SystemTime, UNIX_EPOCH};

pub const MIN_PASSWORD_LEN: usize = 8;
pub const MAX_PASSWORD_LEN: usize = 256;

pub fn now_unix() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or_default()
}

pub fn now_unix_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or_default()
}

pub fn random_bytes<const N: usize>() -> [u8; N] {
    let mut bytes = [0u8; N];
    OsRng.fill_bytes(&mut bytes);
    bytes
}

/// Jeton de session opaque : 32 octets aléatoires en base64url sans padding.
pub fn generate_session_token() -> String {
    URL_SAFE_NO_PAD.encode(random_bytes::<32>())
}

/// SHA-256 hexadécimal du jeton (seule valeur stockée en base).
pub fn hash_token(token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(token.as_bytes());
    hex::encode(hasher.finalize())
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

pub fn generate_salt() -> String {
    hex::encode(random_bytes::<8>())
}

/// Mot de passe temporaire lisible (sans caractères ambigus).
pub fn generate_temporary_password() -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    let mut out = String::with_capacity(16);
    for _ in 0..16 {
        let value = OsRng.next_u32() as usize % ALPHABET.len();
        out.push(ALPHABET[value] as char);
    }
    out
}

pub fn validate_password(password: &str) -> Result<(), String> {
    let len = password.chars().count();
    if len < MIN_PASSWORD_LEN {
        return Err(format!(
            "Password must contain at least {MIN_PASSWORD_LEN} characters"
        ));
    }
    if len > MAX_PASSWORD_LEN {
        return Err(format!(
            "Password must not exceed {MAX_PASSWORD_LEN} characters"
        ));
    }
    Ok(())
}

pub fn hash_password(password: &str) -> Result<String, argon2::password_hash::Error> {
    let salt_bytes = random_bytes::<16>();
    let salt = SaltString::encode_b64(&salt_bytes)?;
    let hash = Argon2::default().hash_password(password.as_bytes(), &salt)?;
    Ok(hash.to_string())
}

pub fn verify_password(password: &str, password_hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(password_hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
}

pub async fn hash_password_async(password: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || hash_password(&password))
        .await
        .map_err(|error| format!("tâche de hachage interrompue: {error}"))?
        .map_err(|error| format!("hachage Argon2id impossible: {error}"))
}

pub async fn verify_password_async(password: String, password_hash: String) -> bool {
    tokio::task::spawn_blocking(move || verify_password(&password, &password_hash))
        .await
        .unwrap_or(false)
}

/// Jeton Subsonic : md5(password + salt) en hexadécimal.
pub fn subsonic_token(password: &str, salt: &str) -> String {
    let mut hasher = Md5::new();
    hasher.update(password.as_bytes());
    hasher.update(salt.as_bytes());
    hex::encode(hasher.finalize())
}

/// Décode la clé AES-256 (32 octets base64) depuis la configuration.
pub fn decode_key(base64_key: &str) -> Result<[u8; 32], String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_key.trim())
        .map_err(|error| format!("base64 invalide: {error}"))?;
    let key: [u8; 32] = bytes
        .try_into()
        .map_err(|bytes: Vec<u8>| format!("clé de {} octets au lieu de 32", bytes.len()))?;
    Ok(key)
}

/// Chiffre un secret avec AES-256-GCM. Format : nonce (12 octets) || ciphertext.
pub fn encrypt_secret(key: &[u8; 32], plaintext: &str) -> Result<Vec<u8>, String> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|error| error.to_string())?;
    let nonce_bytes = random_bytes::<12>();
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(nonce, Payload::from(plaintext.as_bytes()))
        .map_err(|error| error.to_string())?;
    let mut out = Vec::with_capacity(12 + ciphertext.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

pub fn decrypt_secret(key: &[u8; 32], blob: &[u8]) -> Result<String, String> {
    if blob.len() < 12 + 16 {
        return Err("secret chiffré trop court".to_string());
    }
    let (nonce_bytes, ciphertext) = blob.split_at(12);
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|error| error.to_string())?;
    let nonce = Nonce::from_slice(nonce_bytes);
    let plaintext = cipher
        .decrypt(nonce, Payload::from(ciphertext))
        .map_err(|error| error.to_string())?;
    String::from_utf8(plaintext).map_err(|error| error.to_string())
}

pub fn constant_time_eq(a: &str, b: &str) -> bool {
    let a = a.as_bytes();
    let b = b.as_bytes();
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (left, right) in a.iter().zip(b.iter()) {
        diff |= left ^ right;
    }
    diff == 0
}

/// Hachage court et sûr d'une chaîne (noms de fichiers de cache).
pub fn sha256_hex(value: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(value.as_bytes());
    hex::encode(hasher.finalize())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn password_hash_roundtrip() {
        let hash = hash_password("mot-de-passe-solide").expect("hash");
        assert!(hash.starts_with("$argon2id$"));
        assert!(verify_password("mot-de-passe-solide", &hash));
        assert!(!verify_password("mauvais", &hash));
        assert!(!verify_password("mot-de-passe-solide", "pas-un-hash"));
    }

    #[test]
    fn session_tokens_are_opaque_and_hashed() {
        let token = generate_session_token();
        assert!(token.len() >= 43);
        assert_ne!(token, generate_session_token());
        let hash = hash_token(&token);
        assert_eq!(hash.len(), 64);
        assert_ne!(hash, token);
    }

    #[test]
    fn subsonic_token_matches_md5() {
        assert_eq!(
            subsonic_token("test", ""),
            "098f6bcd4621d373cade4e832627b4f6"
        );
        let token = subsonic_token("secret", "abcdef");
        assert_eq!(token.len(), 32);
        assert!(token.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn aes_gcm_roundtrip_and_tamper_detection() {
        let key = random_bytes::<32>();
        let encrypted = encrypt_secret(&key, "token-navidrome").expect("chiffrement");
        assert_ne!(encrypted, b"token-navidrome");
        assert_eq!(
            decrypt_secret(&key, &encrypted).expect("déchiffrement"),
            "token-navidrome"
        );
        let mut tampered = encrypted.clone();
        tampered[0] ^= 0xff;
        assert!(decrypt_secret(&key, &tampered).is_err());
        let other_key = random_bytes::<32>();
        assert!(decrypt_secret(&other_key, &encrypted).is_err());
    }

    #[test]
    fn key_decoding_validates_length() {
        let key = random_bytes::<32>();
        let encoded = base64::engine::general_purpose::STANDARD.encode(key);
        assert_eq!(decode_key(&encoded).expect("clé"), key);
        assert!(decode_key("abc").is_err());
    }

    #[test]
    fn password_policy_and_constants() {
        assert!(validate_password("court").is_err());
        assert!(validate_password("assez-long").is_ok());
        assert!(constant_time_eq("abc", "abc"));
        assert!(!constant_time_eq("abc", "abd"));
        assert!(!constant_time_eq("abc", "abcd"));
        let temp = generate_temporary_password();
        assert_eq!(temp.len(), 16);
        assert!(validate_password(&temp).is_ok());
    }
}
