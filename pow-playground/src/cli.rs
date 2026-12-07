//! Minimal command-line parsing. No clap, no derive macros — just enough to
//! validate flags early and produce a useful message when someone typos one.

use std::collections::{HashMap, HashSet};

#[derive(Default, Debug)]
pub struct Opts {
    values: HashMap<String, String>,
    switches: HashSet<String>,
}

impl Opts {
    pub fn get(&self, key: &str) -> Option<&str> {
        self.values.get(key).map(|value| value.as_str())
    }

    pub fn get_owned(&self, key: &str) -> Option<String> {
        self.values.get(key).cloned()
    }

    pub fn has(&self, key: &str) -> bool {
        self.switches.contains(key)
    }
}

/// Parse `tokens` against two allowlists.
///
/// Value flags accept both `--flag value` and `--flag=value`; switch flags
/// reject values. `-h`, `-V` and `-q` are accepted as aliases for `--help`,
/// `--version` and `--quiet`.
pub fn parse(
    tokens: &[String],
    value_flags: &[&str],
    switch_flags: &[&str],
) -> Result<Opts, String> {
    let mut opts = Opts::default();
    let mut index = 0;

    while index < tokens.len() {
        let token = tokens[index].clone();
        let (raw_key, inline_value) = match token.split_once('=') {
            Some((key, value)) => (key.to_string(), Some(value.to_string())),
            None => (token.clone(), None),
        };

        let key = match raw_key.as_str() {
            "-h" => "help".to_string(),
            "-V" => "version".to_string(),
            "-q" => "quiet".to_string(),
            other if other.starts_with("--") => other.trim_start_matches("--").to_string(),
            other => {
                return Err(format!(
                    "unexpected argument '{other}' (flags are spelled --flag)"
                ))
            }
        };

        if value_flags.contains(&key.as_str()) {
            let value = match inline_value {
                Some(value) => value,
                None => {
                    index += 1;
                    match tokens.get(index) {
                        Some(next) if !next.starts_with("--") => next.clone(),
                        _ => return Err(format!("--{key} needs a value")),
                    }
                }
            };
            if opts.values.insert(key.clone(), value).is_some() {
                return Err(format!("--{key} was given more than once"));
            }
        } else if switch_flags.contains(&key.as_str()) {
            if inline_value.is_some() {
                return Err(format!("--{key} does not take a value"));
            }
            if !opts.switches.insert(key.clone()) {
                return Err(format!("--{key} was given more than once"));
            }
        } else {
            return Err(format!("unknown flag '--{key}'"));
        }

        index += 1;
    }

    Ok(opts)
}

/// Split a command line into the command name and the remaining tokens.
pub fn split_command(args: &[String]) -> Option<(&str, &[String])> {
    args.split_first().map(|(name, rest)| (name.as_str(), rest))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tokens(raw: &[&str]) -> Vec<String> {
        raw.iter().map(|token| token.to_string()).collect()
    }

    #[test]
    fn reads_values_and_switches() {
        let opts = parse(
            &tokens(&["--bits", "20", "--message=hi there", "--json"]),
            &["bits", "message"],
            &["json"],
        )
        .expect("valid");
        assert_eq!(opts.get("bits"), Some("20"));
        assert_eq!(opts.get("message"), Some("hi there"));
        assert!(opts.has("json"));
    }

    #[test]
    fn short_flags_are_aliases() {
        let opts = parse(&tokens(&["-q"]), &[], &["quiet"]).expect("valid");
        assert!(opts.has("quiet"));
        let opts = parse(&tokens(&["-h"]), &[], &["help"]).expect("valid");
        assert!(opts.has("help"));
    }

    #[test]
    fn rejects_mistakes() {
        assert!(parse(&tokens(&["--nope"]), &[], &["json"]).is_err());
        assert!(parse(&tokens(&["--bits"]), &["bits"], &[]).is_err());
        assert!(parse(&tokens(&["--json=1"]), &[], &["json"]).is_err());
        assert!(parse(&tokens(&["--bits", "1", "--bits", "2"]), &["bits"], &[]).is_err());
        assert!(parse(&tokens(&["bare"]), &[], &[]).is_err());
    }
}
