use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

/// Limiteur simple en mémoire : fenêtre glissante par clé (IP + username).
#[derive(Debug)]
pub struct RateLimiter {
    window: Duration,
    max_attempts: usize,
    attempts: HashMap<String, Vec<Instant>>,
}

impl RateLimiter {
    pub fn new(window: Duration, max_attempts: usize) -> Self {
        Self {
            window,
            max_attempts,
            attempts: HashMap::new(),
        }
    }

    /// Retourne false si la clé a dépassé le quota sur la fenêtre courante.
    pub fn check(&mut self, key: &str) -> bool {
        self.prune(key);
        self.attempts
            .get(key)
            .map(|entries| entries.len() < self.max_attempts)
            .unwrap_or(true)
    }

    /// Enregistre une tentative (échec ou succès).
    pub fn record(&mut self, key: &str) {
        let now = Instant::now();
        let entries = self.attempts.entry(key.to_string()).or_default();
        entries.retain(|instant| now.duration_since(*instant) < self.window);
        entries.push(now);
    }

    pub fn reset(&mut self, key: &str) {
        self.attempts.remove(key);
    }

    fn prune(&mut self, key: &str) {
        let Some(entries) = self.attempts.get_mut(key) else {
            return;
        };
        let now = Instant::now();
        entries.retain(|instant| now.duration_since(*instant) < self.window);
        if entries.is_empty() {
            self.attempts.remove(key);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limits_attempts_per_key() {
        let mut limiter = RateLimiter::new(Duration::from_secs(60), 2);
        assert!(limiter.check("a"));
        limiter.record("a");
        assert!(limiter.check("a"));
        limiter.record("a");
        assert!(!limiter.check("a"));
        assert!(limiter.check("b"));
        limiter.reset("a");
        assert!(limiter.check("a"));
    }
}
