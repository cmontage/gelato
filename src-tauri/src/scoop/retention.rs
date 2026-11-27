use crate::portable::{append_operation_log, PortablePaths};
use crate::scoop::manifests::{InstalledAppInfo, VersionEntry};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[cfg(windows)]
use std::os::windows::fs::MetadataExt;

#[cfg(windows)]
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetentionPreviewItem {
    pub app_name: String,
    pub is_global: bool,
    pub current_version: String,
    pub kept_versions: Vec<String>,
    pub remove_versions: Vec<VersionEntry>,
    pub reclaim_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetentionPreview {
    pub keep_count: u32,
    pub include_global: bool,
    pub affected_apps: usize,
    pub total_versions_to_remove: usize,
    pub total_reclaim_bytes: u64,
    pub items: Vec<RetentionPreviewItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetentionExecuteResult {
    pub removed_versions_count: usize,
    pub freed_bytes: u64,
    pub errors: Vec<String>,
    pub updated_apps: Vec<String>,
}

pub fn plan_retention(
    installed: &[InstalledAppInfo],
    keep_count: u32,
    include_global: bool,
) -> RetentionPreview {
    if keep_count == 0 {
        return RetentionPreview {
            keep_count,
            include_global,
            affected_apps: 0,
            total_versions_to_remove: 0,
            total_reclaim_bytes: 0,
            items: Vec::new(),
        };
    }

    let keep_old_limit = keep_count.saturating_sub(1) as usize;
    let mut items = Vec::new();

    for app in installed {
        if app.is_scoop_core {
            continue;
        }
        if app.is_global && !include_global {
            continue;
        }
        if app.installed_versions.len() <= keep_count as usize {
            continue;
        }

        let mut old_versions: Vec<VersionEntry> = app
            .installed_versions
            .iter()
            .filter(|v| !v.is_current && v.version != app.current_version)
            .cloned()
            .collect();

        // Sort newest first so oldest tail gets removed
        old_versions.sort_by(|a, b| {
            b.modified_at
                .cmp(&a.modified_at)
                .then_with(|| compare_version_desc(&a.version, &b.version))
        });

        if old_versions.len() <= keep_old_limit {
            continue;
        }

        let mut kept_versions = vec![app.current_version.clone()];
        for v in old_versions.iter().take(keep_old_limit) {
            kept_versions.push(v.version.clone());
        }

        let remove_versions: Vec<VersionEntry> = old_versions.into_iter().skip(keep_old_limit).collect();
        let reclaim_bytes: u64 = remove_versions.iter().map(|v| v.size_bytes).sum();

        items.push(RetentionPreviewItem {
            app_name: app.name.clone(),
            is_global: app.is_global,
            current_version: app.current_version.clone(),
            kept_versions,
            remove_versions,
            reclaim_bytes,
        });
    }

    let affected_apps = items.len();
    let total_versions_to_remove: usize = items.iter().map(|i| i.remove_versions.len()).sum();
    let total_reclaim_bytes: u64 = items.iter().map(|i| i.reclaim_bytes).sum();

    RetentionPreview {
        keep_count,
        include_global,
        affected_apps,
        total_versions_to_remove,
        total_reclaim_bytes,
        items,
    }
}

pub fn execute_retention(
    installed: &[InstalledAppInfo],
    keep_count: u32,
    include_global: bool,
    paths: &PortablePaths,
) -> RetentionExecuteResult {
    let preview = plan_retention(installed, keep_count, include_global);
    let mut removed_versions_count = 0usize;
    let mut freed_bytes = 0u64;
    let mut errors = Vec::new();
    let mut updated_apps = Vec::new();

    for item in preview.items {
        let app = installed
            .iter()
            .find(|a| a.name == item.app_name && a.is_global == item.is_global);
        let current_target = app
            .map(|a| PathBuf::from(&a.install_dir).join(&a.current_version))
            .unwrap_or_default();

        let mut app_removed = false;
        for ver in item.remove_versions {
            let ver_path = PathBuf::from(&ver.path);
            match remove_version_dir_safely(&ver_path, Some(&current_target)) {
                Ok(_) => {
                    removed_versions_count += 1;
                    freed_bytes += ver.size_bytes;
                    app_removed = true;
                }
                Err(e) => {
                    errors.push(format!("{}@{}: {}", item.app_name, ver.version, e));
                }
            }
        }
        if app_removed {
            updated_apps.push(item.app_name);
        }
    }

    append_operation_log(
        paths,
        &format!(
            "Retention cleanup (keep_count={keep_count}, include_global={include_global}): removed={removed_versions_count}, freed_bytes={freed_bytes}, errors={}",
            errors.len()
        ),
    );

    RetentionExecuteResult {
        removed_versions_count,
        freed_bytes,
        errors,
        updated_apps,
    }
}

/// Safely removes an old Scoop version directory by unlinking any NTFS junctions / symlinks
/// (such as Scoop `persist` links) BEFORE deleting normal files and directories,
/// so persisted user data in `~/scoop/persist` is NEVER touched.
pub fn remove_version_dir_safely(
    version_dir: &Path,
    protected_current_dir: Option<&Path>,
) -> Result<(), String> {
    if !version_dir.exists() {
        return Ok(());
    }
    if version_dir
        .file_name()
        .and_then(|n| n.to_str())
        .map(|n| n.eq_ignore_ascii_case("current"))
        .unwrap_or(false)
    {
        return Err("Refusing to remove 'current' junction".to_string());
    }
    if let Some(protected) = protected_current_dir {
        if let (Ok(a), Ok(b)) = (fs::canonicalize(version_dir), fs::canonicalize(protected)) {
            if a == b {
                return Err("Refusing to remove active current version directory".to_string());
            }
        }
    }

    unlink_reparse_points_and_remove_recursive(version_dir)
}

fn unlink_reparse_points_and_remove_recursive(dir: &Path) -> Result<(), String> {
    let meta = fs::symlink_metadata(dir)
        .map_err(|e| format!("Cannot read metadata for {}: {e}", dir.display()))?;

    if is_reparse_or_symlink(&meta) {
        clear_readonly(dir, &meta);
        if meta.is_dir() {
            fs::remove_dir(dir)
                .map_err(|e| format!("Failed to unlink junction {}: {e}", dir.display()))?;
        } else {
            fs::remove_file(dir)
                .map_err(|e| format!("Failed to unlink symlink {}: {e}", dir.display()))?;
        }
        return Ok(());
    }

    if !meta.is_dir() {
        clear_readonly(dir, &meta);
        return fs::remove_file(dir)
            .map_err(|e| format!("Failed to remove file {}: {e}", dir.display()));
    }

    let entries = fs::read_dir(dir)
        .map_err(|e| format!("Failed to read directory {}: {e}", dir.display()))?;

    for entry in entries {
        let entry = entry.map_err(|e| format!("Directory entry error: {e}"))?;
        let child_path = entry.path();
        let child_meta = fs::symlink_metadata(&child_path)
            .map_err(|e| format!("Metadata error for {}: {e}", child_path.display()))?;

        if is_reparse_or_symlink(&child_meta) {
            clear_readonly(&child_path, &child_meta);
            // Junctions on Windows can report is_dir() == false in symlink_metadata on some filesystems,
            // so try remove_dir first, then remove_file if needed.
            if fs::remove_dir(&child_path).is_err() {
                fs::remove_file(&child_path).map_err(|e| {
                    format!("Failed to unlink reparse point {}: {e}", child_path.display())
                })?;
            }
        } else if child_meta.is_dir() {
            unlink_reparse_points_and_remove_recursive(&child_path)?;
        } else {
            clear_readonly(&child_path, &child_meta);
            fs::remove_file(&child_path)
                .map_err(|e| format!("Failed to remove file {}: {e}", child_path.display()))?;
        }
    }

    clear_readonly(dir, &meta);
    fs::remove_dir(dir).map_err(|e| format!("Failed to remove directory {}: {e}", dir.display()))
}

fn is_reparse_or_symlink(meta: &fs::Metadata) -> bool {
    if meta.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        return (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0;
    }
    #[cfg(not(windows))]
    {
        false
    }
}

fn clear_readonly(path: &Path, meta: &fs::Metadata) {
    let mut perms = meta.permissions();
    if perms.readonly() {
        perms.set_readonly(false);
        let _ = fs::set_permissions(path, perms);
    }
}

fn compare_version_desc(a: &str, b: &str) -> std::cmp::Ordering {
    let segs_a: Vec<u64> = a
        .split(|c: char| !c.is_ascii_digit())
        .filter(|s| !s.is_empty())
        .filter_map(|s| s.parse::<u64>().ok())
        .collect();
    let segs_b: Vec<u64> = b
        .split(|c: char| !c.is_ascii_digit())
        .filter(|s| !s.is_empty())
        .filter_map(|s| s.parse::<u64>().ok())
        .collect();
    segs_b.cmp(&segs_a).then_with(|| b.cmp(a))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    #[test]
    fn retention_preserves_current_and_persist_junction_targets() {
        let root = std::env::temp_dir().join(format!("gelato-ret-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);

        let persist_target = root.join("persist").join("demo-app").join("config");
        fs::create_dir_all(&persist_target).expect("create persist target");
        let secret_file = persist_target.join("user-data.json");
        fs::write(&secret_file, r#"{"keep": true}"#).expect("write persist file");

        let app_dir = root.join("apps").join("demo-app");
        let v1 = app_dir.join("1.0.0");
        let v2 = app_dir.join("2.0.0");
        let v3 = app_dir.join("3.0.0");
        for v in [&v1, &v2, &v3] {
            fs::create_dir_all(v).expect("create version dir");
            fs::write(v.join("app.exe"), b"binary").expect("write dummy binary");
        }

        // Create real Windows directory junction inside v1 pointing to persist_target
        let v1_junction = v1.join("config");
        let status = Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(&v1_junction)
            .arg(&persist_target)
            .status()
            .expect("create junction");
        assert!(status.success(), "mklink /J failed");

        // Create current junction pointing to v3
        let current_junction = app_dir.join("current");
        let status_cur = Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(&current_junction)
            .arg(&v3)
            .status()
            .expect("create current junction");
        assert!(status_cur.success(), "mklink /J current failed");

        let installed = vec![InstalledAppInfo {
            name: "demo-app".to_string(),
            current_version: "3.0.0".to_string(),
            installed_versions: vec![
                VersionEntry {
                    version: "3.0.0".to_string(),
                    path: v3.to_string_lossy().to_string(),
                    is_current: true,
                    modified_at: Some("2026-11-27T03:00:00Z".to_string()),
                    size_bytes: 6,
                },
                VersionEntry {
                    version: "2.0.0".to_string(),
                    path: v2.to_string_lossy().to_string(),
                    is_current: false,
                    modified_at: Some("2026-11-27T02:00:00Z".to_string()),
                    size_bytes: 6,
                },
                VersionEntry {
                    version: "1.0.0".to_string(),
                    path: v1.to_string_lossy().to_string(),
                    is_current: false,
                    modified_at: Some("2026-11-27T01:00:00Z".to_string()),
                    size_bytes: 6,
                },
            ],
            bucket: Some("main".to_string()),
            architecture: Some("64bit".to_string()),
            is_global: false,
            is_held: false,
            is_scoop_core: false,
            latest_version: Some("3.0.0".to_string()),
            has_update: false,
            description: String::new(),
            homepage: None,
            license: None,
            install_dir: app_dir.to_string_lossy().to_string(),
        }];

        let paths = PortablePaths::from_root(root.join("data"));
        let res = execute_retention(&installed, 2, false, &paths);
        assert_eq!(res.removed_versions_count, 1);
        assert!(res.errors.is_empty(), "errors: {:?}", res.errors);

        assert!(!v1.exists(), "Oldest version 1.0.0 should be removed");
        assert!(v2.exists(), "Second newest version 2.0.0 should be kept");
        assert!(v3.exists(), "Current version 3.0.0 should be kept");
        assert!(
            secret_file.exists(),
            "Persist target file MUST survive junction removal!"
        );

        let _ = fs::remove_dir_all(&root);
    }
}
