use crate::portable::{append_operation_log, PortablePaths};
use crate::scoop::env::ScoopEnv;
use crate::scoop::manifests::InstalledAppInfo;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheEntry {
    pub filename: String,
    pub app_name: String,
    pub version: String,
    pub hash: String,
    pub size_bytes: u64,
    pub modified_at: Option<String>,
    pub is_download_temp: bool,
    pub is_outdated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheSummary {
    pub cache_path: String,
    pub total_files: usize,
    pub total_bytes: u64,
    pub outdated_files: usize,
    pub outdated_bytes: u64,
    pub entries: Vec<CacheEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClearCacheResult {
    pub deleted_count: usize,
    pub freed_bytes: u64,
    pub errors: Vec<String>,
}

pub fn inspect_cache(env: &ScoopEnv, installed: &[InstalledAppInfo]) -> CacheSummary {
    let cache_dir = &env.cache_path;
    let mut current_versions: HashMap<String, HashSet<String>> = HashMap::new();
    for app in installed {
        current_versions
            .entry(app.name.to_ascii_lowercase())
            .or_default()
            .insert(app.current_version.clone());
    }

    let mut entries = Vec::new();
    if cache_dir.is_dir() {
        if let Ok(read_dir) = fs::read_dir(cache_dir) {
            for item in read_dir.flatten() {
                let path = item.path();
                if !path.is_file() {
                    continue;
                }
                let filename = item.file_name().to_string_lossy().to_string();
                let meta = item.metadata().ok();
                let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
                let modified_at = meta
                    .as_ref()
                    .and_then(|m| m.modified().ok())
                    .map(|t| DateTime::<Utc>::from(t).to_rfc3339());

                let entry = parse_cache_filename(&filename, size_bytes, modified_at, &current_versions);
                entries.push(entry);
            }
        }
    }

    entries.sort_by(|a, b| {
        b.size_bytes
            .cmp(&a.size_bytes)
            .then_with(|| a.filename.cmp(&b.filename))
    });

    let total_files = entries.len();
    let total_bytes = entries.iter().map(|e| e.size_bytes).sum();
    let outdated_files = entries.iter().filter(|e| e.is_outdated).count();
    let outdated_bytes = entries
        .iter()
        .filter(|e| e.is_outdated)
        .map(|e| e.size_bytes)
        .sum();

    CacheSummary {
        cache_path: cache_dir.to_string_lossy().to_string(),
        total_files,
        total_bytes,
        outdated_files,
        outdated_bytes,
        entries,
    }
}

pub fn parse_cache_filename(
    filename: &str,
    size_bytes: u64,
    modified_at: Option<String>,
    current_versions: &HashMap<String, HashSet<String>>,
) -> CacheEntry {
    let is_download_temp = filename.ends_with(".download");
    let parts: Vec<&str> = filename.splitn(3, '#').collect();

    let (app_name, version, hash) = if parts.len() >= 3 {
        (
            parts[0].to_string(),
            parts[1].to_string(),
            parts[2].to_string(),
        )
    } else if parts.len() == 2 {
        (parts[0].to_string(), parts[1].to_string(), String::new())
    } else {
        (filename.to_string(), String::new(), String::new())
    };

    let is_current_match = current_versions
        .get(&app_name.to_ascii_lowercase())
        .map(|vers| vers.contains(&version))
        .unwrap_or(false);

    let is_outdated = is_download_temp || !is_current_match;

    CacheEntry {
        filename: filename.to_string(),
        app_name,
        version,
        hash,
        size_bytes,
        modified_at,
        is_download_temp,
        is_outdated,
    }
}

pub fn clear_cache_files(
    cache_dir: &Path,
    installed: &[InstalledAppInfo],
    mode: &str,
    selected_filenames: Option<Vec<String>>,
    paths: &PortablePaths,
) -> Result<ClearCacheResult, String> {
    if !cache_dir.exists() {
        return Ok(ClearCacheResult {
            deleted_count: 0,
            freed_bytes: 0,
            errors: Vec::new(),
        });
    }

    let canonical_root = fs::canonicalize(cache_dir)
        .map_err(|e| format!("Failed to resolve cache directory: {e}"))?;

    let mut current_versions: HashMap<String, HashSet<String>> = HashMap::new();
    for app in installed {
        current_versions
            .entry(app.name.to_ascii_lowercase())
            .or_default()
            .insert(app.current_version.clone());
    }

    let selected_set: HashSet<String> = selected_filenames.unwrap_or_default().into_iter().collect();

    let mut deleted_count = 0usize;
    let mut freed_bytes = 0u64;
    let mut errors = Vec::new();

    let read_dir = fs::read_dir(&canonical_root)
        .map_err(|e| format!("Failed to read cache directory: {e}"))?;

    for item in read_dir.flatten() {
        let path = item.path();
        if !path.is_file() {
            continue;
        }
        let filename = item.file_name().to_string_lossy().to_string();
        let size = item.metadata().map(|m| m.len()).unwrap_or(0);
        let parsed = parse_cache_filename(&filename, size, None, &current_versions);

        let should_delete = match mode {
            "all" => true,
            "outdated" => parsed.is_outdated,
            "selected" => selected_set.contains(&filename),
            _ => false,
        };

        if !should_delete {
            continue;
        }

        let Ok(canonical_file) = fs::canonicalize(&path) else {
            errors.push(format!("Cannot canonicalize {filename}"));
            continue;
        };
        if !canonical_file.starts_with(&canonical_root) {
            errors.push(format!("Skipped unsafe path outside cache dir: {filename}"));
            continue;
        }

        match fs::remove_file(&canonical_file) {
            Ok(_) => {
                deleted_count += 1;
                freed_bytes += size;
            }
            Err(e) => {
                errors.push(format!("Failed to delete {filename}: {e}"));
            }
        }
    }

    append_operation_log(
        paths,
        &format!(
            "Cache cleanup (mode={mode}): deleted={deleted_count}, freed_bytes={freed_bytes}"
        ),
    );

    Ok(ClearCacheResult {
        deleted_count,
        freed_bytes,
        errors,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_scoop_cache_filenames_and_outdated_status() {
        let mut map = HashMap::new();
        let mut set = HashSet::new();
        set.insert("2.32.1".to_string());
        map.insert("antigravity".to_string(), set);

        let current_entry =
            parse_cache_filename("antigravity#2.32.1#37a3b7a.7z", 189_004_024, None, &map);
        assert_eq!(current_entry.app_name, "antigravity");
        assert_eq!(current_entry.version, "2.32.1");
        assert!(!current_entry.is_download_temp);
        assert!(!current_entry.is_outdated);

        let outdated_entry =
            parse_cache_filename("antigravity#2.23.1#1111111.7z", 100, None, &map);
        assert!(outdated_entry.is_outdated);

        let dl_entry =
            parse_cache_filename("antigravity#2.32.1#37a3b7a.7z.download", 50, None, &map);
        assert!(dl_entry.is_download_temp);
        assert!(dl_entry.is_outdated);
    }
}
