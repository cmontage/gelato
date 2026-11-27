use crate::portable::dir_size_bytes;
use crate::scoop::env::ScoopEnv;
use chrono::{DateTime, Utc};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionEntry {
    pub version: String,
    pub path: String,
    pub is_current: bool,
    pub modified_at: Option<String>,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledAppInfo {
    pub name: String,
    pub current_version: String,
    pub installed_versions: Vec<VersionEntry>,
    pub bucket: Option<String>,
    pub architecture: Option<String>,
    pub is_global: bool,
    pub is_held: bool,
    pub is_scoop_core: bool,
    pub latest_version: Option<String>,
    pub has_update: bool,
    pub description: String,
    pub homepage: Option<String>,
    pub license: Option<String>,
    pub install_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageSummary {
    pub id: String,
    pub name: String,
    pub bucket: String,
    pub category: Option<String>,
    pub version: String,
    pub description: String,
    pub homepage: Option<String>,
    pub license: Option<String>,
    pub manifest_path: String,
    pub installed: bool,
    pub installed_version: Option<String>,
    pub installed_global: bool,
    pub has_update: bool,
    pub is_held: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageDetail {
    pub id: String,
    pub name: String,
    pub bucket: String,
    pub category: Option<String>,
    pub version: String,
    pub description: String,
    pub homepage: Option<String>,
    pub license: Option<String>,
    pub license_url: Option<String>,
    pub manifest_path: String,
    pub architectures: Vec<String>,
    pub depends: Vec<String>,
    pub suggest: HashMap<String, Vec<String>>,
    pub bins: Vec<String>,
    pub shortcuts: Vec<String>,
    pub persist: Vec<String>,
    pub notes: Vec<String>,
    pub raw_json: String,
    pub installed_info: Option<InstalledAppInfo>,
}

#[derive(Debug, Clone)]
pub struct ManifestFileEntry {
    pub bucket: String,
    pub category: Option<String>,
    pub name: String,
    pub path: PathBuf,
}

pub fn collect_bucket_manifest_entries(bucket_name: &str, bucket_dir: &Path) -> Vec<ManifestFileEntry> {
    let sub_bucket = bucket_dir.join("bucket");
    let sub_buckets = bucket_dir.join("buckets");

    let (scan_root, nested_category_mode) = if sub_bucket.is_dir() {
        (sub_bucket, false)
    } else if sub_buckets.is_dir() {
        (sub_buckets, true)
    } else {
        (bucket_dir.to_path_buf(), false)
    };

    let mut entries = Vec::new();
    let mut walker = WalkDir::new(&scan_root).follow_links(false).into_iter();
    while let Some(Ok(entry)) = walker.next() {
        let path = entry.path();
        if entry.file_type().is_dir() {
            if let Some(dir_name) = path.file_name().and_then(|s| s.to_str()) {
                if dir_name.starts_with('.')
                    || matches!(
                        dir_name.to_ascii_lowercase().as_str(),
                        "scripts" | "bin" | "deprecated" | "node_modules"
                    )
                {
                    walker.skip_current_dir();
                }
            }
            continue;
        }
        if !entry.file_type().is_file() {
            continue;
        }
        let is_json = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("json"))
            .unwrap_or(false);
        if !is_json {
            continue;
        }
        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default();
        if matches!(
            file_name.to_ascii_lowercase().as_str(),
            "config.json" | "buckets.json" | "package.json" | "tsconfig.json" | "renovate.json"
        ) {
            continue;
        }
        let app_name = path
            .file_stem()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
            .to_string();
        if app_name.is_empty() {
            continue;
        }

        let category = if nested_category_mode {
            path.strip_prefix(&scan_root).ok().and_then(|rel| {
                let mut comps = rel.components();
                let first = comps.next()?;
                if comps.next().is_some() {
                    Some(first.as_os_str().to_string_lossy().to_string())
                } else {
                    None
                }
            })
        } else {
            None
        };

        entries.push(ManifestFileEntry {
            bucket: bucket_name.to_string(),
            category,
            name: app_name,
            path: path.to_path_buf(),
        });
    }

    entries
}

pub fn scan_installed_apps(env: &ScoopEnv) -> Vec<InstalledAppInfo> {
    let mut targets: Vec<(String, PathBuf, bool)> = Vec::new();

    collect_app_dirs(&env.root_path.join("apps"), false, &mut targets);
    if let Some(global) = &env.global_path {
        collect_app_dirs(&global.join("apps"), true, &mut targets);
    }

    let mut installed: Vec<InstalledAppInfo> = targets
        .into_par_iter()
        .filter_map(|(name, app_dir, is_global)| inspect_installed_app(&name, &app_dir, is_global))
        .collect();

    installed.sort_by(|a, b| {
        a.name
            .to_lowercase()
            .cmp(&b.name.to_lowercase())
            .then_with(|| a.is_global.cmp(&b.is_global))
    });
    installed
}

fn collect_app_dirs(apps_root: &Path, is_global: bool, out: &mut Vec<(String, PathBuf, bool)>) {
    if !apps_root.is_dir() {
        return;
    }
    if let Ok(entries) = fs::read_dir(apps_root) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                let name = entry.file_name().to_string_lossy().to_string();
                if !name.starts_with('.') {
                    out.push((name, path, is_global));
                }
            }
        }
    }
}

fn inspect_installed_app(name: &str, app_dir: &Path, is_global: bool) -> Option<InstalledAppInfo> {
    let Ok(entries) = fs::read_dir(app_dir) else {
        return None;
    };

    let mut version_dirs: Vec<(String, PathBuf, Option<std::time::SystemTime>)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let ver_name = entry.file_name().to_string_lossy().to_string();
        if ver_name.eq_ignore_ascii_case("current") || ver_name.starts_with('.') {
            continue;
        }
        let mtime = entry.metadata().ok().and_then(|m| m.modified().ok());
        version_dirs.push((ver_name, path, mtime));
    }

    if version_dirs.is_empty() {
        return None;
    }

    let current_version = resolve_current_version(app_dir, &version_dirs);

    let mut installed_versions: Vec<VersionEntry> = version_dirs
        .into_iter()
        .map(|(ver, path, mtime)| {
            let is_current = ver == current_version;
            let modified_at = mtime.map(|t| {
                let dt: DateTime<Utc> = t.into();
                dt.to_rfc3339()
            });
            let size_bytes = dir_size_bytes(&path);
            VersionEntry {
                version: ver,
                path: path.to_string_lossy().to_string(),
                is_current,
                modified_at,
                size_bytes,
            }
        })
        .collect();

    installed_versions.sort_by(|a, b| {
        b.is_current
            .cmp(&a.is_current)
            .then_with(|| b.modified_at.cmp(&a.modified_at))
            .then_with(|| b.version.cmp(&a.version))
    });

    let current_dir = {
        let junction = app_dir.join("current");
        if junction.exists() {
            junction
        } else {
            app_dir.join(&current_version)
        }
    };

    let install_json = read_json_map(&current_dir.join("install.json"))
        .or_else(|| read_json_map(&app_dir.join(&current_version).join("install.json")));
    let manifest_json = read_json_map(&current_dir.join("manifest.json"))
        .or_else(|| read_json_map(&app_dir.join(&current_version).join("manifest.json")));

    let bucket = install_json
        .as_ref()
        .and_then(|m| m.get("bucket"))
        .and_then(|v| v.as_str())
        .map(ToString::to_string)
        .filter(|s| !s.is_empty());
    let architecture = install_json
        .as_ref()
        .and_then(|m| m.get("architecture"))
        .and_then(|v| v.as_str())
        .map(ToString::to_string);
    let is_held = install_json
        .as_ref()
        .and_then(|m| m.get("hold"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    let description = manifest_json
        .as_ref()
        .map(|m| extract_description(m))
        .unwrap_or_default();
    let homepage = manifest_json
        .as_ref()
        .and_then(|m| m.get("homepage"))
        .and_then(|v| v.as_str())
        .map(ToString::to_string);
    let license = manifest_json
        .as_ref()
        .map(|m| extract_license(m).0)
        .unwrap_or(None);

    Some(InstalledAppInfo {
        name: name.to_string(),
        current_version,
        installed_versions,
        bucket,
        architecture,
        is_global,
        is_held,
        is_scoop_core: name.eq_ignore_ascii_case("scoop"),
        latest_version: None,
        has_update: false,
        description,
        homepage,
        license,
        install_dir: app_dir.to_string_lossy().to_string(),
    })
}

fn resolve_current_version(
    app_dir: &Path,
    version_dirs: &[(String, PathBuf, Option<std::time::SystemTime>)],
) -> String {
    let current_link = app_dir.join("current");
    if let Ok(target) = fs::read_link(&current_link) {
        if let Some(name) = target.file_name().and_then(|n| n.to_str()) {
            if !name.is_empty() && !name.eq_ignore_ascii_case("current") {
                return name.to_string();
            }
        }
    }
    if let Some(manifest) = read_json_map(&current_link.join("manifest.json")) {
        if let Some(ver) = manifest.get("version").and_then(|v| v.as_str()) {
            if !ver.is_empty() {
                return ver.to_string();
            }
        }
    }
    version_dirs
        .iter()
        .max_by(|a, b| a.2.cmp(&b.2).then_with(|| a.0.cmp(&b.0)))
        .map(|v| v.0.clone())
        .unwrap_or_default()
}

pub fn scan_catalog_and_reconcile(
    env: &ScoopEnv,
    installed: &mut [InstalledAppInfo],
) -> Vec<PackageSummary> {
    if !env.buckets_path.is_dir() {
        return Vec::new();
    }
    let Ok(bucket_dirs) = fs::read_dir(&env.buckets_path) else {
        return Vec::new();
    };

    let mut manifest_entries = Vec::new();
    for entry in bucket_dirs.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let bucket_name = entry.file_name().to_string_lossy().to_string();
        if bucket_name.starts_with('.') {
            continue;
        }
        manifest_entries.extend(collect_bucket_manifest_entries(&bucket_name, &path));
    }

    let mut packages: Vec<PackageSummary> = manifest_entries
        .into_par_iter()
        .filter_map(parse_manifest_summary)
        .collect();

    // Index installed apps by lowercase name
    let mut installed_by_name: HashMap<String, Vec<usize>> = HashMap::new();
    for (idx, app) in installed.iter().enumerate() {
        installed_by_name
            .entry(app.name.to_ascii_lowercase())
            .or_default()
            .push(idx);
    }

    // Index packages by lowercase name to find latest version for each installed app
    let mut pkg_by_name: HashMap<String, Vec<usize>> = HashMap::new();
    for (idx, pkg) in packages.iter().enumerate() {
        pkg_by_name
            .entry(pkg.name.to_ascii_lowercase())
            .or_default()
            .push(idx);
    }

    // Update installed apps with latest_version & has_update
    for app in installed.iter_mut() {
        if app.is_scoop_core {
            continue;
        }
        let key = app.name.to_ascii_lowercase();
        let Some(pkg_indices) = pkg_by_name.get(&key) else {
            continue;
        };

        let matched_pkg = pick_best_catalog_match(app, pkg_indices, &packages);
        if let Some(pkg) = matched_pkg {
            app.latest_version = Some(pkg.version.clone());
            app.has_update = pkg.version != app.current_version;
            if app.description.is_empty() && !pkg.description.is_empty() {
                app.description = pkg.description.clone();
            }
            if app.homepage.is_none() {
                app.homepage = pkg.homepage.clone();
            }
            if app.license.is_none() {
                app.license = pkg.license.clone();
            }
        }
    }

    // Mark installed state on catalog packages
    for pkg in packages.iter_mut() {
        let key = pkg.name.to_ascii_lowercase();
        if let Some(indices) = installed_by_name.get(&key) {
            // Prefer matching same bucket or local/first installed entry
            let chosen_idx = indices
                .iter()
                .copied()
                .find(|&idx| {
                    installed[idx]
                        .bucket
                        .as_deref()
                        .map(|b| {
                            b.eq_ignore_ascii_case(&pkg.bucket)
                                || pkg
                                    .category
                                    .as_deref()
                                    .map(|c| b.eq_ignore_ascii_case(c))
                                    .unwrap_or(false)
                        })
                        .unwrap_or(false)
                })
                .unwrap_or(indices[0]);

            let app = &installed[chosen_idx];
            let same_bucket = app
                .bucket
                .as_deref()
                .map(|b| {
                    b.eq_ignore_ascii_case(&pkg.bucket)
                        || pkg
                            .category
                            .as_deref()
                            .map(|c| b.eq_ignore_ascii_case(c))
                            .unwrap_or(false)
                })
                .unwrap_or(true);

            if same_bucket || indices.len() == 1 {
                pkg.installed = true;
                pkg.installed_version = Some(app.current_version.clone());
                pkg.installed_global = app.is_global;
                pkg.has_update = !app.is_scoop_core && pkg.version != app.current_version;
                pkg.is_held = app.is_held;
            }
        }
    }

    // Disambiguate duplicate ids if any exist
    let mut seen_ids: HashSet<String> = HashSet::with_capacity(packages.len());
    for pkg in packages.iter_mut() {
        if !seen_ids.insert(pkg.id.clone()) {
            pkg.id = format!("{}::{}", pkg.id, pkg.manifest_path);
        }
    }

    packages.sort_by(|a, b| {
        a.name
            .to_lowercase()
            .cmp(&b.name.to_lowercase())
            .then_with(|| a.bucket.cmp(&b.bucket))
    });

    packages
}

fn pick_best_catalog_match<'a>(
    app: &InstalledAppInfo,
    pkg_indices: &[usize],
    packages: &'a [PackageSummary],
) -> Option<&'a PackageSummary> {
    if let Some(ref installed_bucket) = app.bucket {
        let matching_bucket: Vec<&PackageSummary> = pkg_indices
            .iter()
            .map(|&i| &packages[i])
            .filter(|p| {
                p.bucket.eq_ignore_ascii_case(installed_bucket)
                    || p.category
                        .as_deref()
                        .map(|c| c.eq_ignore_ascii_case(installed_bucket))
                        .unwrap_or(false)
            })
            .collect();

        if !matching_bucket.is_empty() {
            // If exact match with non-'versions' category exists, prefer it
            if let Some(exact_ver) = matching_bucket
                .iter()
                .find(|p| p.version == app.current_version && p.category.as_deref() != Some("versions"))
            {
                return Some(exact_ver);
            }
            if let Some(non_versions) = matching_bucket
                .iter()
                .find(|p| p.category.as_deref() != Some("versions"))
            {
                return Some(non_versions);
            }
            return Some(matching_bucket[0]);
        }
    }

    pkg_indices.first().map(|&i| &packages[i])
}

fn parse_manifest_summary(entry: ManifestFileEntry) -> Option<PackageSummary> {
    let map = read_json_map(&entry.path)?;
    if !is_valid_scoop_manifest(&map) {
        return None;
    }

    let version = map
        .get("version")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())?;

    let description = extract_description(&map);
    let homepage = map
        .get("homepage")
        .and_then(|v| v.as_str())
        .map(ToString::to_string);
    let (license, _) = extract_license(&map);

    let id = match &entry.category {
        Some(cat) => format!("{}/{}/{}", entry.bucket, cat, entry.name),
        None => format!("{}/{}", entry.bucket, entry.name),
    };

    Some(PackageSummary {
        id,
        name: entry.name,
        bucket: entry.bucket,
        category: entry.category,
        version,
        description,
        homepage,
        license,
        manifest_path: entry.path.to_string_lossy().to_string(),
        installed: false,
        installed_version: None,
        installed_global: false,
        has_update: false,
        is_held: false,
    })
}

pub fn load_package_detail(
    env: &ScoopEnv,
    bucket: &str,
    name: &str,
    category: Option<&str>,
    installed_apps: &[InstalledAppInfo],
) -> Result<PackageDetail, String> {
    let bucket_dir = env.buckets_path.join(bucket);
    let entries = collect_bucket_manifest_entries(bucket, &bucket_dir);
    let target = entries
        .into_iter()
        .find(|e| {
            e.name.eq_ignore_ascii_case(name)
                && match category {
                    Some(cat) => e
                        .category
                        .as_deref()
                        .map(|c| c.eq_ignore_ascii_case(cat))
                        .unwrap_or(false),
                    None => true,
                }
        })
        .ok_or_else(|| format!("Manifest not found for {bucket}/{name}"))?;

    let raw_content = fs::read_to_string(&target.path)
        .map_err(|e| format!("Failed to read manifest {}: {e}", target.path.display()))?;
    let trimmed = raw_content.trim_start_matches('\u{feff}');
    let val: Value = serde_json::from_str(trimmed)
        .map_err(|e| format!("Invalid manifest JSON {}: {e}", target.path.display()))?;
    let map = val
        .as_object()
        .ok_or_else(|| "Manifest root is not a JSON object".to_string())?;

    let version = map
        .get("version")
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .to_string();
    let description = extract_description(map);
    let homepage = map
        .get("homepage")
        .and_then(|v| v.as_str())
        .map(ToString::to_string);
    let (license, license_url) = extract_license(map);

    let mut architectures = Vec::new();
    if let Some(Value::Object(arch_map)) = map.get("architecture") {
        for k in arch_map.keys() {
            architectures.push(k.clone());
        }
    }
    if architectures.is_empty() && (map.contains_key("url") || map.contains_key("installer")) {
        architectures.push("any".to_string());
    }

    let depends = extract_string_list(map.get("depends"));
    let mut suggest = HashMap::new();
    if let Some(Value::Object(sug_map)) = map.get("suggest") {
        for (k, v) in sug_map {
            suggest.insert(k.clone(), extract_string_list(Some(v)));
        }
    }
    let bins = extract_bins_or_shortcuts(map.get("bin"));
    let shortcuts = extract_bins_or_shortcuts(map.get("shortcuts"));
    let persist = extract_persist_list(map.get("persist"));
    let notes = extract_string_list(map.get("notes"));

    let raw_json = serde_json::to_string_pretty(&val).unwrap_or_else(|_| raw_content.clone());

    let installed_info = installed_apps
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case(&target.name))
        .cloned();

    let id = match &target.category {
        Some(cat) => format!("{}/{}/{}", target.bucket, cat, target.name),
        None => format!("{}/{}", target.bucket, target.name),
    };

    Ok(PackageDetail {
        id,
        name: target.name,
        bucket: target.bucket,
        category: target.category,
        version,
        description,
        homepage,
        license,
        license_url,
        manifest_path: target.path.to_string_lossy().to_string(),
        architectures,
        depends,
        suggest,
        bins,
        shortcuts,
        persist,
        notes,
        raw_json,
        installed_info,
    })
}

pub fn load_installed_detail_fallback(app: &InstalledAppInfo) -> PackageDetail {
    let manifest_path = PathBuf::from(&app.install_dir)
        .join("current")
        .join("manifest.json");
    let raw_content = fs::read_to_string(&manifest_path).unwrap_or_default();
    let trimmed = raw_content.trim_start_matches('\u{feff}');
    let parsed = serde_json::from_str::<Value>(trimmed).ok();
    let map = parsed.as_ref().and_then(|v| v.as_object());

    let (license, license_url) = map.map(extract_license).unwrap_or((app.license.clone(), None));
    let notes = map
        .map(|m| extract_string_list(m.get("notes")))
        .unwrap_or_default();
    let depends = map
        .map(|m| extract_string_list(m.get("depends")))
        .unwrap_or_default();
    let bins = map
        .map(|m| extract_bins_or_shortcuts(m.get("bin")))
        .unwrap_or_default();
    let shortcuts = map
        .map(|m| extract_bins_or_shortcuts(m.get("shortcuts")))
        .unwrap_or_default();
    let persist = map
        .map(|m| extract_persist_list(m.get("persist")))
        .unwrap_or_default();
    let mut architectures = Vec::new();
    if let Some(m) = map {
        if let Some(Value::Object(arch_map)) = m.get("architecture") {
            architectures.extend(arch_map.keys().cloned());
        }
    }
    if architectures.is_empty() {
        if let Some(ref a) = app.architecture {
            architectures.push(a.clone());
        }
    }

    let raw_json = parsed
        .as_ref()
        .and_then(|v| serde_json::to_string_pretty(v).ok())
        .unwrap_or(raw_content);

    PackageDetail {
        id: format!(
            "{}/{}",
            app.bucket.as_deref().unwrap_or("installed"),
            app.name
        ),
        name: app.name.clone(),
        bucket: app.bucket.clone().unwrap_or_else(|| "local".to_string()),
        category: None,
        version: app
            .latest_version
            .clone()
            .unwrap_or_else(|| app.current_version.clone()),
        description: app.description.clone(),
        homepage: app.homepage.clone(),
        license,
        license_url,
        manifest_path: manifest_path.to_string_lossy().to_string(),
        architectures,
        depends,
        suggest: HashMap::new(),
        bins,
        shortcuts,
        persist,
        notes,
        raw_json,
        installed_info: Some(app.clone()),
    }
}

fn is_valid_scoop_manifest(map: &Map<String, Value>) -> bool {
    let has_version = map
        .get("version")
        .and_then(|v| v.as_str())
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    if !has_version {
        return false;
    }
    // Exclude mirror index files like official/config.json that have "buckets" but no install fields
    if map.contains_key("buckets")
        && !map.contains_key("url")
        && !map.contains_key("architecture")
        && !map.contains_key("bin")
        && !map.contains_key("installer")
    {
        return false;
    }
    true
}

fn read_json_map(path: &Path) -> Option<Map<String, Value>> {
    let raw = fs::read_to_string(path).ok()?;
    let trimmed = raw.trim_start_matches('\u{feff}');
    let val: Value = serde_json::from_str(trimmed).ok()?;
    val.as_object().cloned()
}

fn extract_description(map: &Map<String, Value>) -> String {
    match map.get("description") {
        Some(Value::String(s)) => s.trim().to_string(),
        Some(Value::Array(arr)) => arr
            .iter()
            .filter_map(|v| v.as_str())
            .collect::<Vec<_>>()
            .join(" "),
        _ => String::new(),
    }
}

fn extract_license(map: &Map<String, Value>) -> (Option<String>, Option<String>) {
    match map.get("license") {
        Some(Value::String(s)) => (Some(s.to_string()), None),
        Some(Value::Object(obj)) => {
            let id = obj
                .get("identifier")
                .and_then(|v| v.as_str())
                .map(ToString::to_string);
            let url = obj
                .get("url")
                .and_then(|v| v.as_str())
                .map(ToString::to_string);
            (id, url)
        }
        _ => (None, None),
    }
}

fn extract_string_list(val: Option<&Value>) -> Vec<String> {
    match val {
        Some(Value::String(s)) => vec![s.clone()],
        Some(Value::Array(arr)) => arr
            .iter()
            .filter_map(|v| v.as_str().map(ToString::to_string))
            .collect(),
        _ => Vec::new(),
    }
}

fn extract_bins_or_shortcuts(val: Option<&Value>) -> Vec<String> {
    let mut out = Vec::new();
    match val {
        Some(Value::String(s)) => out.push(s.clone()),
        Some(Value::Array(arr)) => {
            for item in arr {
                match item {
                    Value::String(s) => out.push(s.clone()),
                    Value::Array(inner) => {
                        if let Some(first) = inner.first().and_then(|v| v.as_str()) {
                            let label = inner.get(1).and_then(|v| v.as_str());
                            if let Some(lbl) = label {
                                out.push(format!("{lbl} ({first})"));
                            } else {
                                out.push(first.to_string());
                            }
                        }
                    }
                    _ => {}
                }
            }
        }
        _ => {}
    }
    out
}

fn extract_persist_list(val: Option<&Value>) -> Vec<String> {
    let mut out = Vec::new();
    match val {
        Some(Value::String(s)) => out.push(s.clone()),
        Some(Value::Array(arr)) => {
            for item in arr {
                match item {
                    Value::String(s) => out.push(s.clone()),
                    Value::Array(inner) => {
                        if let Some(src) = inner.first().and_then(|v| v.as_str()) {
                            out.push(src.to_string());
                        }
                    }
                    _ => {}
                }
            }
        }
        _ => {}
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scans_local_buckets_and_installed_apps_accurately() {
        let env = ScoopEnv::detect();
        if !env.detected {
            return;
        }
        let mut installed = scan_installed_apps(&env);
        assert!(!installed.is_empty(), "Expected installed apps");

        let packages = scan_catalog_and_reconcile(&env, &mut installed);
        assert!(
            packages.len() > 100,
            "Expected catalog packages, found {}",
            packages.len()
        );
        // Ensure official/config.json was not treated as an app manifest
        assert!(
            !packages.iter().any(|p| p.name == "config" && p.bucket == "official"),
            "config.json should be excluded from manifests"
        );
    }
}
