//! The mining loop: grind a nonce, hash `prefix || decimal nonce`, compare
//! against the target, and report how much work it took.
//!
//! Nonces are handed out in chunks from a shared atomic cursor rather than one
//! at a time. Fetching a chunk of a few thousand nonces costs one atomic
//! operation, which keeps the actual hashing tight while still letting every
//! thread pull its weight (a static split would leave fast cores idle).

use crate::sha256::{double_sha256, sha256};
use crate::target::Target;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

/// How many nonces a thread claims from the shared cursor at a time.
pub const CHUNK: u64 = 4096;

/// Largest message prefix we accept, in bytes. Keeps the stack buffer small.
pub const MAX_PREFIX: usize = 96;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HashFn {
    Single,
    Double,
}

impl HashFn {
    pub fn label(&self) -> &'static str {
        match self {
            HashFn::Single => "sha256",
            HashFn::Double => "double-sha256",
        }
    }

    pub fn parse(text: &str) -> Result<Self, String> {
        match text {
            "sha256" | "single" => Ok(HashFn::Single),
            "double-sha256" | "dsha256" | "double" | "bitcoin" => Ok(HashFn::Double),
            other => Err(format!(
                "unknown hash '{other}' (expected sha256 or double-sha256)"
            )),
        }
    }

    pub fn hash(&self, data: &[u8]) -> [u8; 32] {
        match self {
            HashFn::Single => sha256(data),
            HashFn::Double => double_sha256(data),
        }
    }
}

pub struct MineConfig {
    /// Bytes hashed before the nonce.
    pub prefix: Vec<u8>,
    pub target: Target,
    pub start: u64,
    /// Give up after this many nonces. `None` means "keep going".
    pub limit: Option<u64>,
    pub threads: usize,
    pub hash: HashFn,
}

/// A nonce that satisfies the target, together with its hash.
pub struct Solution {
    pub nonce: u64,
    pub hash: [u8; 32],
}

/// Everything the caller needs to report on a search, whether it hit or not.
pub struct MineOutcome {
    pub found: Option<Solution>,
    pub attempts: u64,
    pub elapsed: Duration,
}

/// Render `prefix || nonce` (nonce in decimal, no separator) into `buf` and
/// return the used length. Allocation-free on purpose: this is the hot path.
pub fn write_message(buf: &mut [u8], prefix: &[u8], nonce: u64) -> usize {
    let take = prefix.len().min(buf.len());
    buf[..take].copy_from_slice(&prefix[..take]);
    let mut len = take;

    let mut digits = [0u8; 20];
    let mut cursor = digits.len();
    let mut value = nonce;
    loop {
        cursor -= 1;
        digits[cursor] = b'0' + (value % 10) as u8;
        value /= 10;
        if value == 0 {
            break;
        }
    }

    let count = digits.len() - cursor;
    if len + count <= buf.len() {
        buf[len..len + count].copy_from_slice(&digits[cursor..]);
        len += count;
    }
    len
}

/// Search for a nonce that satisfies `config.target`.
///
/// When the allowed range is exhausted without a hit, `found` is `None` and
/// `attempts` still reports how much work was done.
pub fn mine(config: &MineConfig) -> MineOutcome {
    let threads = config.threads.max(1);
    let end = config.limit.map(|limit| config.start.saturating_add(limit));

    let cursor = Arc::new(AtomicU64::new(config.start));
    let stop = Arc::new(AtomicBool::new(false));
    let started = Instant::now();

    let mut handles = Vec::with_capacity(threads);
    for _ in 0..threads {
        let cursor = Arc::clone(&cursor);
        let stop = Arc::clone(&stop);
        let prefix = config.prefix.clone();
        let target = config.target;
        let hash_fn = config.hash;

        handles.push(std::thread::spawn(move || {
            let mut buf = [0u8; MAX_PREFIX + 20];
            let mut attempts: u64 = 0;

            loop {
                if stop.load(Ordering::Relaxed) {
                    return None;
                }

                let base = cursor.fetch_add(CHUNK, Ordering::Relaxed);
                if let Some(last) = end {
                    if base >= last {
                        return None;
                    }
                }
                let stop_at = match end {
                    Some(last) => base.saturating_add(CHUNK).min(last),
                    None => base.saturating_add(CHUNK),
                };

                let mut nonce = base;
                while nonce < stop_at {
                    let len = write_message(&mut buf, &prefix, nonce);
                    let digest = hash_fn.hash(&buf[..len]);
                    attempts += 1;

                    if target.met_by(&digest) {
                        stop.store(true, Ordering::Relaxed);
                        return Some((nonce, digest, attempts));
                    }
                    nonce += 1;
                }

                if stop.load(Ordering::Relaxed) {
                    return None;
                }
            }
        }));
    }

    let mut best: Option<Solution> = None;
    let mut attempts: u64 = 0;

    for handle in handles {
        match handle.join() {
            Ok(Some((nonce, digest, local_attempts))) => {
                attempts += local_attempts;
                let candidate = Solution {
                    nonce,
                    hash: digest,
                };
                let better = best
                    .as_ref()
                    .map_or(true, |current| candidate.nonce < current.nonce);
                if better {
                    best = Some(candidate);
                }
            }
            Ok(None) => {}
            Err(_) => {}
        }
    }

    MineOutcome {
        found: best,
        attempts,
        elapsed: started.elapsed(),
    }
}

/// Hash as fast as possible for `duration` and return the number of hashes.
pub fn bench(hash_fn: HashFn, duration: Duration, threads: usize) -> (u64, Duration) {
    let threads = threads.max(1);
    let started = Instant::now();
    let mut handles = Vec::with_capacity(threads);

    for worker in 0..threads {
        handles.push(std::thread::spawn(move || {
            let mut buf = [0u8; MAX_PREFIX + 20];
            let mut nonce = (worker as u64).wrapping_mul(1_000_000_007);
            let mut count: u64 = 0;
            let start = Instant::now();

            while start.elapsed() < duration {
                for _ in 0..1000 {
                    let len = write_message(&mut buf, b"benchmark", nonce);
                    let digest = hash_fn.hash(&buf[..len]);
                    std::hint::black_box(digest);
                    nonce = nonce.wrapping_add(1);
                    count += 1;
                }
            }
            count
        }));
    }

    let total = handles
        .into_iter()
        .filter_map(|handle| handle.join().ok())
        .sum();
    (total, started.elapsed())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_prefix_then_decimal_nonce() {
        let mut buf = [0u8; MAX_PREFIX + 20];
        let len = write_message(&mut buf, b"Hello, world!", 4250);
        assert_eq!(&buf[..len], b"Hello, world!4250");

        let len = write_message(&mut buf, b"", 0);
        assert_eq!(&buf[..len], b"0");

        let len = write_message(&mut buf, b"x", u64::MAX);
        assert_eq!(&buf[..len], b"x18446744073709551615");
    }

    #[test]
    fn finds_the_wiki_nonce() {
        let config = MineConfig {
            prefix: b"Hello, world!".to_vec(),
            target: Target::from_bits(16).expect("bits"),
            start: 0,
            limit: Some(100_000),
            threads: 1,
            hash: HashFn::Single,
        };
        let outcome = mine(&config);
        let solution = outcome.found.expect("a solution exists below 100k");
        assert_eq!(solution.nonce, 4250);
        assert_eq!(outcome.attempts, 4251);
        assert!(config.target.met_by(&solution.hash));
    }

    #[test]
    fn multithreaded_agrees_with_single() {
        let base = MineConfig {
            prefix: b"Hello, world!".to_vec(),
            target: Target::from_bits(16).expect("bits"),
            start: 0,
            limit: Some(100_000),
            threads: 1,
            hash: HashFn::Single,
        };
        let single = mine(&base).found.expect("solution");
        let parallel = mine(&MineConfig {
            threads: 4,
            ..base
        })
        .found
        .expect("solution");
        assert_eq!(single.nonce, parallel.nonce);
    }

    #[test]
    fn respects_the_search_limit() {
        let config = MineConfig {
            prefix: b"unlikely".to_vec(),
            target: Target::from_bits(32).expect("bits"),
            start: 0,
            limit: Some(100),
            threads: 2,
            hash: HashFn::Single,
        };
        // 100 attempts against a 1-in-4-billion target will not find anything.
        let outcome = mine(&config);
        assert!(outcome.found.is_none());
        assert!(outcome.attempts <= 100);
    }

    #[test]
    fn starts_from_the_requested_nonce() {
        let config = MineConfig {
            prefix: b"Hello, world!".to_vec(),
            target: Target::from_bits(12).expect("bits"),
            start: 4240,
            limit: None,
            threads: 1,
            hash: HashFn::Single,
        };
        let solution = mine(&config).found.expect("solution");
        assert!(solution.nonce >= 4240);
    }
}
