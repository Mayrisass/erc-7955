//! pow-playground: a small command-line bench for proof-of-work.
//!
//! Three things worth doing with it: watch the Bitcoin Wiki's `"Hello, world!"`
//! example reproduce itself, measure how many hashes your machine can do, and
//! feel how fast the expected work grows as you add zero bits to the target.

mod cli;
mod miner;
mod sha256;
mod target;

use cli::Opts;
use miner::{bench, mine, HashFn, MineConfig, MineOutcome, MAX_PREFIX};
use sha256::{from_hex32, to_hex, Sha256};
use std::process::ExitCode;
use std::time::Duration;
use target::Target;

const DEFAULT_BITS: u32 = 20;
const DEFAULT_BENCH_SECONDS: f64 = 3.0;
const VERSION: &str = env!("CARGO_PKG_VERSION");

const USAGE: &str = "\
pow-playground — grind, verify and benchmark proof-of-work

usage:
  pow mine     [--bits N | --target HEX] [options]
  pow verify   --message TEXT --nonce N [--bits N | --target HEX] [options]
  pow repro    [--quiet]
  pow bench    [--seconds N] [--threads N] [--hash ALGO]
  pow selftest
  pow help | --version

Run 'pow <command> --help' for that command's options.
";

const MINE_USAGE: &str = "\
mine — grind nonces until a hash satisfies the target

usage:
  pow mine [options]

options:
  --message TEXT     text to hash before the nonce (default: \"Hello, world!\")
  --message-hex HEX  same, but given as hex bytes
  --bits N           require N leading zero bits (target = 2^(256-N), default 20)
  --target HEX       explicit 256-bit target instead of --bits
  --hash ALGO        sha256 (default) or double-sha256
  --start N          first nonce to try (default 0)
  --max-attempts N   stop after N nonces instead of searching until a hit
  --threads N        worker threads (default: one per logical core)
  --json             machine-readable output
  --quiet, -q        suppress the header

The hashed message is: <message bytes> followed by the nonce in decimal,
with no separator.
";

const VERIFY_USAGE: &str = "\
verify — check a claimed solution

usage:
  pow verify --message TEXT --nonce N [--bits N | --target HEX] [--hash ALGO]

prints the hash of <message>||<nonce> and whether it satisfies the target.
exit code 0 = valid, 1 = invalid, 2 = bad arguments.
";

const REPRO_USAGE: &str = "\
repro — reproduce the Bitcoin Wiki proof-of-work example

usage:
  pow repro [--quiet]

The wiki claims that for the base string \"Hello, world!\", a target of 2^240
(16 leading zero bits) and SHA-256, the first satisfying nonce is 4250, found
on the 4,251st attempt. This command checks every part of that claim.
";

const BENCH_USAGE: &str = "\
bench — measure raw hash rate

usage:
  pow bench [--seconds N] [--threads N] [--hash ALGO] [--json]

options:
  --seconds N   how long to hash for (default 3)
  --threads N   worker threads (default: one per logical core)
  --hash ALGO   sha256 (default) or double-sha256
  --json        machine-readable output
";

const SELFTEST_USAGE: &str = "\
selftest — run the built-in known-answer tests

usage:
  pow selftest [--quiet]

Covers SHA-256 test vectors (including the 55/56/63/64-byte padding edges),
double SHA-256, target construction, and the wiki example's hash. Exits
non-zero if anything fails.
";

const WIKI_NONCE: u64 = 4250;
const WIKI_ATTEMPTS: u64 = 4251;
const WIKI_MESSAGE: &str = "Hello, world!";
const WIKI_HASH: &str = "0000c3af42fc31103f1fdc0151fa747ff87349a4714df7cc52ea464e12dcd4e9";
const WIKI_BITS: u32 = 16;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(code) => code,
        Err(message) => {
            eprintln!("error: {message}");
            eprintln!("hint: run 'pow help' or 'pow <command> --help'");
            ExitCode::from(2)
        }
    }
}

fn run(args: &[String]) -> Result<ExitCode, String> {
    let (command, rest) = match cli::split_command(args) {
        Some(parts) => parts,
        None => {
            print!("{USAGE}");
            return Ok(ExitCode::SUCCESS);
        }
    };

    match command {
        "mine" => cmd_mine(rest),
        "verify" => cmd_verify(rest),
        "repro" => cmd_repro(rest),
        "bench" => cmd_bench(rest),
        "selftest" => cmd_selftest(rest),
        "help" | "--help" | "-h" => {
            print!("{USAGE}");
            Ok(ExitCode::SUCCESS)
        }
        "--version" | "-V" | "version" => {
            println!("pow-playground {VERSION}");
            Ok(ExitCode::SUCCESS)
        }
        other => Err(format!("unknown command '{other}'")),
    }
}

// ---------------------------------------------------------------------------
// mine
// ---------------------------------------------------------------------------

fn cmd_mine(tokens: &[String]) -> Result<ExitCode, String> {
    let opts = cli::parse(
        tokens,
        &[
            "message",
            "message-hex",
            "bits",
            "target",
            "start",
            "max-attempts",
            "threads",
            "hash",
        ],
        &["help", "version", "quiet", "json"],
    )?;
    if opts.has("help") {
        print!("{MINE_USAGE}");
        return Ok(ExitCode::SUCCESS);
    }
    if opts.has("version") {
        println!("pow-playground {VERSION}");
        return Ok(ExitCode::SUCCESS);
    }

    let hash_fn = parse_hash(&opts)?;
    let target = parse_target(&opts)?;
    let message = parse_message(&opts)?;
    let threads = parse_threads(&opts)?;
    let start = match opts.get("start") {
        Some(text) => parse_u64(text, "--start")?,
        None => 0,
    };
    let limit = match opts.get("max-attempts") {
        Some(text) => Some(parse_u64(text, "--max-attempts")?),
        None => None,
    };
    let quiet = opts.has("quiet");
    let json = opts.has("json");

    let config = MineConfig {
        prefix: message.bytes.clone(),
        target,
        start,
        limit,
        threads,
        hash: hash_fn,
    };

    if !quiet && !json {
        println!("mine");
        println!(
            "  message     {} ({} bytes, nonce appended in decimal)",
            message.display,
            message.bytes.len()
        );
        println!("  hash        {}", hash_fn.label());
        println!("  target      {}", describe_target(&target));
        println!("  threads     {threads}");
        println!("  range       {}", describe_range(start, limit));
        println!();
    }

    let outcome = mine(&config);
    let rate = hashes_per_second(outcome.attempts, &outcome);
    let expected = target.expected_attempts();

    match outcome.found {
        Some(solution) => {
            let valid = target.met_by(&solution.hash);
            if json {
                println!(
                    "{{\"found\":true,\"nonce\":{},\"hash\":\"{}\",\"valid\":{},\"attempts\":{},\"elapsed_ms\":{:.3},\"hashes_per_second\":{:.1},\"target\":\"0x{}\",\"target_bits\":{},\"expected_attempts\":{:.1},\"hash_fn\":\"{}\",\"message\":\"{}\"}}",
                    solution.nonce,
                    to_hex(&solution.hash),
                    valid,
                    outcome.attempts,
                    outcome.elapsed.as_secs_f64() * 1e3,
                    rate,
                    target.to_hex(),
                    target.leading_zero_bits(),
                    expected,
                    hash_fn.label(),
                    message.json,
                );
            } else {
                println!("result");
                println!("  nonce       {}", solution.nonce);
                println!("  hash        {}", to_hex(&solution.hash));
                println!(
                    "  valid       {}",
                    if valid {
                        "yes (hash <= target)"
                    } else {
                        "NO — a matching hash that fails its own target, this is a bug"
                    }
                );
                println!("  attempts    {}", fmt_int(outcome.attempts));
                println!("  elapsed     {}", fmt_duration(outcome.elapsed));
                println!("  hash rate   {}", fmt_rate(rate));
                println!(
                    "  luck        {:.2}x expected ({})",
                    outcome.attempts as f64 / expected,
                    fmt_expected(expected)
                );
            }
            Ok(if valid {
                ExitCode::SUCCESS
            } else {
                ExitCode::FAILURE
            })
        }
        None => {
            if json {
                println!(
                    "{{\"found\":false,\"attempts\":{},\"elapsed_ms\":{:.3},\"hashes_per_second\":{:.1},\"target\":\"0x{}\",\"target_bits\":{},\"expected_attempts\":{:.1},\"hash_fn\":\"{}\",\"message\":\"{}\"}}",
                    outcome.attempts,
                    outcome.elapsed.as_secs_f64() * 1e3,
                    rate,
                    target.to_hex(),
                    target.leading_zero_bits(),
                    expected,
                    hash_fn.label(),
                    message.json,
                );
            } else {
                eprintln!(
                    "no nonce satisfied the target after {} attempts ({})",
                    fmt_int(outcome.attempts),
                    fmt_duration(outcome.elapsed)
                );
                eprintln!(
                    "the target allows one hit in about {} attempts, so this range was simply too short",
                    fmt_expected(expected)
                );
            }
            Ok(ExitCode::FAILURE)
        }
    }
}

// ---------------------------------------------------------------------------
// verify
// ---------------------------------------------------------------------------

fn cmd_verify(tokens: &[String]) -> Result<ExitCode, String> {
    let opts = cli::parse(
        tokens,
        &["message", "message-hex", "bits", "target", "nonce", "hash"],
        &["help", "quiet"],
    )?;
    if opts.has("help") {
        print!("{VERIFY_USAGE}");
        return Ok(ExitCode::SUCCESS);
    }

    let hash_fn = parse_hash(&opts)?;
    let target = parse_target(&opts)?;
    let message = parse_message(&opts)?;
    let nonce = match opts.get("nonce") {
        Some(text) => parse_u64(text, "--nonce")?,
        None => return Err("verify needs --nonce (see 'pow verify --help')".to_string()),
    };

    let mut buf = [0u8; MAX_PREFIX + 20];
    let len = miner::write_message(&mut buf, &message.bytes, nonce);
    let digest = hash_fn.hash(&buf[..len]);
    let valid = target.met_by(&digest);

    if !opts.has("quiet") {
        println!("verify");
        println!("  message     {} + \"{}\"", message.display, nonce);
        println!("  hash        {}", hash_fn.label());
        println!("  digest      {}", to_hex(&digest));
        println!("  target      {}", describe_target(&target));
    }
    if valid {
        println!("  result      VALID (digest <= target)");
        Ok(ExitCode::SUCCESS)
    } else {
        println!("  result      INVALID (digest > target)");
        Ok(ExitCode::FAILURE)
    }
}

// ---------------------------------------------------------------------------
// repro
// ---------------------------------------------------------------------------

fn cmd_repro(tokens: &[String]) -> Result<ExitCode, String> {
    let opts = cli::parse(tokens, &[], &["help", "quiet"])?;
    if opts.has("help") {
        print!("{REPRO_USAGE}");
        return Ok(ExitCode::SUCCESS);
    }
    let quiet = opts.has("quiet");

    // The wiki's numbers only mean anything if nonces are tried in order, so
    // this deliberately runs single-threaded.
    let config = MineConfig {
        prefix: WIKI_MESSAGE.as_bytes().to_vec(),
        target: Target::from_bits(WIKI_BITS)?,
        start: 0,
        limit: Some(100_000),
        threads: 1,
        hash: HashFn::Single,
    };
    let outcome = mine(&config);

    let solution = match outcome.found {
        Some(solution) => solution,
        None => {
            eprintln!("FAILED: no nonce found in the first 100,000 attempts");
            return Ok(ExitCode::FAILURE);
        }
    };
    let nonce = solution.nonce;
    let hash = to_hex(&solution.hash);

    let checks = [
        (
            format!("first satisfying nonce is {WIKI_NONCE}"),
            nonce == WIKI_NONCE,
            format!("got {nonce}"),
        ),
        (
            format!("it takes {WIKI_ATTEMPTS} tries"),
            outcome.attempts == WIKI_ATTEMPTS,
            format!("got {}", outcome.attempts),
        ),
        (
            "nonce 4250 hashes to the wiki's value".to_string(),
            hash == WIKI_HASH,
            format!("got {hash}"),
        ),
        (
            "that hash is below 2^240".to_string(),
            config.target.met_by(&solution.hash),
            "comparison failed".to_string(),
        ),
    ];

    if !quiet {
        println!("reproducing the Bitcoin Wiki example");
        println!("  message  \"{WIKI_MESSAGE}\" + nonce");
        println!("  hash     sha256");
        println!("  target   2^240 ({WIKI_BITS} leading zero bits)");
        println!();
    }

    let mut failures = 0;
    for (label, passed, detail) in checks.iter() {
        if *passed {
            println!("  ok    {label}");
        } else {
            println!("  FAIL  {label} ({detail})");
            failures += 1;
        }
    }

    println!();
    if failures == 0 {
        println!(
            "all {} checks passed in {} ({} attempts)",
            checks.len(),
            fmt_duration(outcome.elapsed),
            fmt_int(outcome.attempts)
        );
        Ok(ExitCode::SUCCESS)
    } else {
        eprintln!("{failures} of {} checks failed", checks.len());
        Ok(ExitCode::FAILURE)
    }
}

// ---------------------------------------------------------------------------
// bench
// ---------------------------------------------------------------------------

fn cmd_bench(tokens: &[String]) -> Result<ExitCode, String> {
    let opts = cli::parse(
        tokens,
        &["seconds", "threads", "hash"],
        &["help", "quiet", "json"],
    )?;
    if opts.has("help") {
        print!("{BENCH_USAGE}");
        return Ok(ExitCode::SUCCESS);
    }

    let seconds = match opts.get("seconds") {
        Some(text) => parse_f64(text, "--seconds")?,
        None => DEFAULT_BENCH_SECONDS,
    };
    if !(seconds > 0.0) || seconds > 3600.0 {
        return Err("--seconds must be greater than 0 and at most 3600".to_string());
    }
    let hash_fn = parse_hash(&opts)?;
    let threads = parse_threads(&opts)?;

    if !opts.has("quiet") && !opts.has("json") {
        println!("benchmarking {} for {:.2}s on {threads} thread(s)", hash_fn.label(), seconds);
    }

    let (hashes, elapsed) = bench(hash_fn, Duration::from_secs_f64(seconds), threads);
    let rate = hashes as f64 / elapsed.as_secs_f64().max(1e-9);

    if opts.has("json") {
        println!(
            "{{\"hash_fn\":\"{}\",\"threads\":{},\"hashes\":{},\"elapsed_ms\":{:.3},\"hashes_per_second\":{:.1}}}",
            hash_fn.label(),
            threads,
            hashes,
            elapsed.as_secs_f64() * 1e3,
            rate,
        );
    } else {
        println!("  hashes      {}", fmt_int(hashes));
        println!("  elapsed     {}", fmt_duration(elapsed));
        println!("  hash rate   {}", fmt_rate(rate));
        println!("  per thread  {}", fmt_rate(rate / threads as f64));
        println!();
        println!("at this rate, that many hashes would take:");
        for bits in [16u32, 20, 24, 32, 40] {
            let expected = 2f64.powi(bits as i32);
            let seconds_exact = expected / rate;
            println!(
                "  {bits:>2} zero bits   ~{} hashes   ~{}",
                fmt_expected(expected),
                fmt_duration(Duration::from_secs_f64(seconds_exact))
            );
        }
    }
    Ok(ExitCode::SUCCESS)
}

// ---------------------------------------------------------------------------
// selftest
// ---------------------------------------------------------------------------

fn cmd_selftest(tokens: &[String]) -> Result<ExitCode, String> {
    let opts = cli::parse(tokens, &[], &["help", "quiet"])?;
    if opts.has("help") {
        print!("{SELFTEST_USAGE}");
        return Ok(ExitCode::SUCCESS);
    }

    let mut checks: Vec<(String, bool)> = Vec::new();

    checks.push((
        "sha256(\"\")".to_string(),
        to_hex(&sha256::sha256(b""))
            == "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    ));
    checks.push((
        "sha256(\"abc\")".to_string(),
        to_hex(&sha256::sha256(b"abc"))
            == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    ));
    checks.push((
        "sha256(1,000,000 x 'a')".to_string(),
        to_hex(&sha256::sha256(&vec![b'a'; 1_000_000]))
            == "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0",
    ));
    checks.push((
        "sha256(56 bytes) covers the padding edge".to_string(),
        to_hex(&sha256::sha256(&[b'x'; 56]))
            == "04c26261370ee7541549d16dee320c723e3fd14671e66a099afe0a377c16888e",
    ));
    checks.push((
        "sha256(64 bytes) covers the multi-block edge".to_string(),
        to_hex(&sha256::sha256(&[b'x'; 64]))
            == "7ce100971f64e7001e8fe5a51973ecdfe1ced42befe7ee8d5fd6219506b5393c",
    ));
    checks.push((
        "double-sha256(\"hello\")".to_string(),
        to_hex(&sha256::double_sha256(b"hello"))
            == "9595c9df90075148eb06860365df33584b75bff782a510c6cd4883a419833d50",
    ));

    // Streaming must agree with one-shot input on an awkward length.
    let text = b"the quick brown fox jumps over the lazy dog, repeatedly";
    let mut streaming = Sha256::new();
    for chunk in text.chunks(7) {
        streaming.update(chunk);
    }
    checks.push((
        "streaming SHA-256 matches one-shot".to_string(),
        streaming.finalize() == sha256::sha256(text),
    ));

    let wiki = from_hex32(WIKI_HASH).unwrap_or([0u8; 32]);
    checks.push((
        "sha256(\"Hello, world!4250\") equals the wiki hash".to_string(),
        to_hex(&sha256::sha256(b"Hello, world!4250")) == WIKI_HASH,
    ));

    let target16 = Target::from_bits(16)?;
    checks.push((
        "2^240 accepts the wiki hash".to_string(),
        target16.met_by(&wiki),
    ));
    checks.push((
        "2^244 rejects the wiki hash".to_string(),
        !Target::from_bits(20)?.met_by(&wiki),
    ));
    checks.push((
        "2^240 renders as 0x0001 followed by zeros".to_string(),
        target16.to_hex() == format!("0001{}", "00".repeat(30)),
    ));
    checks.push((
        "expected work for 16 zero bits is ~65,536".to_string(),
        (target16.expected_attempts() - 65_536.0).abs() / 65_536.0 < 0.01,
    ));
    checks.push((
        "target hex round-trips".to_string(),
        Target::from_hex(&target16.to_hex())? == target16,
    ));

    let mut failures = 0;
    for (label, passed) in checks.iter() {
        if *passed {
            if !opts.has("quiet") {
                println!("  ok    {label}");
            }
        } else {
            println!("  FAIL  {label}");
            failures += 1;
        }
    }

    if failures == 0 {
        println!("all {} checks passed", checks.len());
        Ok(ExitCode::SUCCESS)
    } else {
        eprintln!("{failures} of {} checks failed", checks.len());
        Ok(ExitCode::FAILURE)
    }
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

struct Message {
    bytes: Vec<u8>,
    /// Human-facing label, e.g. `"Hello, world!"` or `0xdeadbeef`.
    display: String,
    /// JSON-safe rendering of the same thing, without surrounding quotes.
    json: String,
}

fn parse_message(opts: &Opts) -> Result<Message, String> {
    match (opts.get_owned("message"), opts.get_owned("message-hex")) {
        (Some(_), Some(_)) => Err("use either --message or --message-hex, not both".to_string()),
        (Some(text), None) => {
            if text.len() > MAX_PREFIX {
                return Err(format!(
                    "message is {} bytes, the limit is {MAX_PREFIX}",
                    text.len()
                ));
            }
            Ok(Message {
                json: json_escape(&text),
                display: format!("\"{text}\""),
                bytes: text.into_bytes(),
            })
        }
        (None, Some(hex)) => {
            let bytes = decode_hex(&hex)?;
            if bytes.len() > MAX_PREFIX {
                return Err(format!(
                    "message is {} bytes, the limit is {MAX_PREFIX}",
                    bytes.len()
                ));
            }
            Ok(Message {
                display: format!("0x{}", to_hex(&bytes)),
                json: format!("0x{}", to_hex(&bytes)),
                bytes,
            })
        }
        (None, None) => Ok(Message {
            bytes: WIKI_MESSAGE.as_bytes().to_vec(),
            display: format!("\"{WIKI_MESSAGE}\""),
            json: WIKI_MESSAGE.to_string(),
        }),
    }
}

fn decode_hex(text: &str) -> Result<Vec<u8>, String> {
    let raw = text.trim();
    let raw = raw
        .strip_prefix("0x")
        .or_else(|| raw.strip_prefix("0X"))
        .unwrap_or(raw);
    if raw.len() % 2 != 0 {
        return Err("--message-hex needs an even number of hex digits".to_string());
    }
    let digits: Vec<char> = raw.chars().collect();
    let mut bytes = Vec::with_capacity(digits.len() / 2);
    let mut index = 0;
    while index < digits.len() {
        let high = hex_digit(digits[index])?;
        let low = hex_digit(digits[index + 1])?;
        bytes.push((high << 4) | low);
        index += 2;
    }
    Ok(bytes)
}

fn hex_digit(character: char) -> Result<u8, String> {
    match character {
        '0'..='9' => Ok(character as u8 - b'0'),
        'a'..='f' => Ok(character as u8 - b'a' + 10),
        'A'..='F' => Ok(character as u8 - b'A' + 10),
        other => Err(format!("invalid hex digit '{other}'")),
    }
}

fn parse_hash(opts: &Opts) -> Result<HashFn, String> {
    match opts.get("hash") {
        Some(text) => HashFn::parse(text),
        None => Ok(HashFn::Single),
    }
}

fn parse_target(opts: &Opts) -> Result<Target, String> {
    match (opts.get("bits"), opts.get("target")) {
        (Some(_), Some(_)) => Err("use either --bits or --target, not both".to_string()),
        (Some(text), None) => {
            let bits = parse_u64(text, "--bits")?;
            if bits > 255 {
                return Err(format!("--bits must be between 0 and 255, got {bits}"));
            }
            Target::from_bits(bits as u32)
        }
        (None, Some(text)) => Target::from_hex(text),
        (None, None) => Target::from_bits(DEFAULT_BITS),
    }
}

fn parse_threads(opts: &Opts) -> Result<usize, String> {
    match opts.get("threads") {
        Some(text) => {
            let threads = parse_u64(text, "--threads")?;
            if threads == 0 || threads > 1024 {
                return Err(format!("--threads must be between 1 and 1024, got {threads}"));
            }
            Ok(threads as usize)
        }
        None => Ok(default_threads()),
    }
}

fn default_threads() -> usize {
    std::thread::available_parallelism()
        .map(|count| count.get())
        .unwrap_or(1)
}

fn parse_u64(text: &str, what: &str) -> Result<u64, String> {
    let cleaned: String = text.chars().filter(|c| *c != '_').collect();
    let (radix, digits) = match cleaned
        .strip_prefix("0x")
        .or_else(|| cleaned.strip_prefix("0X"))
    {
        Some(digits) => (16u32, digits.to_string()),
        None => (10u32, cleaned.clone()),
    };
    if digits.is_empty() {
        return Err(format!("invalid {what} '{text}'"));
    }
    u64::from_str_radix(&digits, radix).map_err(|_| format!("invalid {what} '{text}'"))
}

fn parse_f64(text: &str, what: &str) -> Result<f64, String> {
    let cleaned: String = text.chars().filter(|c| *c != '_').collect();
    let value: f64 = cleaned
        .parse()
        .map_err(|_| format!("invalid {what} '{text}'"))?;
    if !value.is_finite() {
        return Err(format!("invalid {what} '{text}'"));
    }
    Ok(value)
}

fn describe_target(target: &Target) -> String {
    let expected = target.expected_attempts();
    let strength = expected.log2();
    // Power-of-two targets (the `--bits` case) print exactly; arbitrary
    // `--target` values print their real strength instead of pretending.
    let work = if (strength - strength.round()).abs() < 0.01 {
        format!("2^{}", strength.round() as i64)
    } else {
        format!("2^{strength:.2}")
    };
    format!(
        "{} ({} leading zero bits, ~{} work, one hit per {} attempts)",
        target,
        target.leading_zero_bits(),
        work,
        fmt_expected(expected)
    )
}

fn describe_range(start: u64, limit: Option<u64>) -> String {
    match limit {
        Some(count) => format!(
            "nonce {} .. {} ({} attempts max)",
            start,
            start.saturating_add(count),
            fmt_int(count)
        ),
        None => format!("nonce {start} .. unbounded"),
    }
}

fn hashes_per_second(attempts: u64, outcome: &MineOutcome) -> f64 {
    attempts as f64 / outcome.elapsed.as_secs_f64().max(1e-9)
}

fn fmt_int(value: u64) -> String {
    let digits = value.to_string();
    let length = digits.len();
    let mut out = String::with_capacity(length + length / 3);
    for (index, character) in digits.chars().enumerate() {
        if index > 0 && (length - index) % 3 == 0 {
            out.push(',');
        }
        out.push(character);
    }
    out
}

fn fmt_expected(expected: f64) -> String {
    if expected >= 1e15 {
        format!("{expected:.2e}")
    } else {
        fmt_int(expected.round() as u64)
    }
}

fn fmt_rate(rate: f64) -> String {
    if rate >= 1e9 {
        format!("{:.2} GH/s", rate / 1e9)
    } else if rate >= 1e6 {
        format!("{:.2} MH/s", rate / 1e6)
    } else if rate >= 1e3 {
        format!("{:.2} kH/s", rate / 1e3)
    } else {
        format!("{rate:.1} H/s")
    }
}

fn fmt_duration(duration: Duration) -> String {
    let seconds = duration.as_secs_f64();
    if seconds < 1e-3 {
        format!("{:.1} us", seconds * 1e6)
    } else if seconds < 1.0 {
        format!("{:.2} ms", seconds * 1e3)
    } else if seconds < 120.0 {
        format!("{seconds:.3} s")
    } else if seconds < 7200.0 {
        format!("{:.1} minutes", seconds / 60.0)
    } else if seconds < 172_800.0 {
        format!("{:.1} hours", seconds / 3600.0)
    } else {
        format!("{:.1} days", seconds / 86_400.0)
    }
}

fn json_escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for character in text.chars() {
        match character {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            other if (other as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", other as u32)),
            other => out.push(other),
        }
    }
    out
}
