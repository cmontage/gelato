use crate::scoop::env::ScoopEnv;
use crate::scoop::manifests::collect_bucket_manifest_entries;
use chrono::{DateTime, FixedOffset, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeSet, HashSet};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BucketInfo {
    pub name: String,
    pub path: String,
    pub source: Option<String>,
    pub manifest_count: usize,
    pub categories: Vec<String>,
    pub last_updated: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnownBucket {
    pub name: String,
    pub url: String,
    pub installed: bool,
}

pub fn list_buckets(env: &ScoopEnv) -> Vec<BucketInfo> {
    if !env.buckets_path.exists() {
        return Vec::new();
    }
    let Ok(entries) = fs::read_dir(&env.buckets_path) else {
        return Vec::new();
    };

    let mut result = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let manifest_entries = collect_bucket_manifest_entries(&name, &path);
        let categories_set: BTreeSet<String> = manifest_entries
            .iter()
            .filter_map(|e| e.category.clone())
            .collect();

        let source = read_git_origin_url(&path);
        let last_updated = read_git_last_updated(&path);

        result.push(BucketInfo {
            name,
            path: path.to_string_lossy().to_string(),
            source,
            manifest_count: manifest_entries.len(),
            categories: categories_set.into_iter().collect(),
            last_updated,
        });
    }

    result.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    result
}

pub fn list_known_buckets(env: &ScoopEnv, installed_buckets: &[BucketInfo]) -> Vec<KnownBucket> {
    let installed_names: HashSet<String> = installed_buckets
        .iter()
        .map(|b| b.name.to_ascii_lowercase())
        .collect();

    let buckets_json_path = env
        .root_path
        .join("apps")
        .join("scoop")
        .join("current")
        .join("buckets.json");

    let mut list = Vec::new();
    if let Ok(raw) = fs::read_to_string(&buckets_json_path) {
        let trimmed = raw.trim_start_matches('\u{feff}');
        if let Ok(Value::Object(map)) = serde_json::from_str::<Value>(trimmed) {
            for (name, val) in map {
                if let Some(url) = val.as_str() {
                    let installed = installed_names.contains(&name.to_ascii_lowercase());
                    list.push(KnownBucket {
                        name,
                        url: url.to_string(),
                        installed,
                    });
                }
            }
        }
    }

    if list.is_empty() {
        let fallback = [
            ("main", "https://github.com/ScoopInstaller/Main"),
            ("extras", "https://github.com/ScoopInstaller/Extras"),
            ("versions", "https://github.com/ScoopInstaller/Versions"),
            ("nirsoft", "https://github.com/ScoopInstaller/Nirsoft"),
            ("sysinternals", "https://github.com/ScoopInstaller/Sysinternals"),
            ("php", "https://github.com/ScoopInstaller/PHP"),
            ("nerd-fonts", "https://github.com/matthewjberger/scoop-nerd-fonts"),
            ("nonportable", "https://github.com/ScoopInstaller/Nonportable"),
            ("java", "https://github.com/ScoopInstaller/Java"),
            ("games", "https://github.com/ScoopInstaller/Games"),
        ];
        for (name, url) in fallback {
            list.push(KnownBucket {
                name: name.to_string(),
                url: url.to_string(),
                installed: installed_names.contains(name),
            });
        }
    }

    list.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    list
}

fn read_git_origin_url(bucket_dir: &Path) -> Option<String> {
    let git_cfg = bucket_dir.join(".git").join("config");
    let content = fs::read_to_string(git_cfg).ok()?;
    let mut in_origin = false;
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('[') {
            in_origin = trimmed.eq_ignore_ascii_case("[remote \"origin\"]");
            continue;
        }
        if in_origin {
            if let Some(rest) = trimmed.strip_prefix("url") {
                if let Some(val) = rest.trim_start().strip_prefix('=') {
                    let url = val.trim();
                    if !url.is_empty() {
                        return Some(url.to_string());
                    }
                }
            }
        }
    }
    None
}

fn read_git_last_updated(bucket_dir: &Path) -> Option<String> {
    let head_log = bucket_dir.join(".git").join("logs").join("HEAD");
    if let Ok(content) = fs::read_to_string(head_log) {
        if let Some(last_line) = content.lines().rfind(|l| !l.trim().is_empty()) {
            if let Some(left) = last_line.split('\t').next() {
                let parts: Vec<&str> = left.split_whitespace().collect();
                if parts.len() >= 2 {
                    if let Ok(ts) = parts[parts.len() - 2].parse::<i64>() {
                        let tz_str = parts[parts.len() - 1];
                        if let Some(dt_str) = format_git_timestamp(ts, tz_str) {
                            return Some(dt_str);
                        }
                    }
                }
            }
        }
    }

    let meta = fs::metadata(bucket_dir).ok()?;
    let modified = meta.modified().ok()?;
    let dt: DateTime<Utc> = modified.into();
    Some(dt.to_rfc3339())
}

fn format_git_timestamp(unix_secs: i64, tz_str: &str) -> Option<String> {
    let utc = DateTime::<Utc>::from_timestamp(unix_secs, 0)?;
    if tz_str.len() == 5 {
        let sign = match tz_str.as_bytes()[0] {
            b'+' => 1,
            b'-' => -1,
            _ => 0,
        };
        if sign != 0 {
            if let (Ok(hours), Ok(mins)) = (
                tz_str[1..3].parse::<i32>(),
                tz_str[3..5].parse::<i32>(),
            ) {
                let offset_secs = sign * (hours * 3600 + mins * 60);
                if let Some(offset) = FixedOffset::east_opt(offset_secs) {
                    return Some(utc.with_timezone(&offset).to_rfc3339());
                }
            }
        }
    }
    Some(utc.to_rfc3339())
}
