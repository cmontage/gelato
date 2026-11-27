use chrono::Local;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortablePaths {
    pub data_dir: PathBuf,
    pub settings_file: PathBuf,
    pub cache_dir: PathBuf,
    pub logs_dir: PathBuf,
    pub webview_dir: PathBuf,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortableDataInfo {
    pub data_dir: String,
    pub settings_file: String,
    pub webview_dir: String,
    pub logs_dir: String,
    pub cache_dir: String,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,
    pub version_retention_count: u32,
    pub auto_cleanup_after_update: bool,
    pub include_global_in_retention: bool,
    pub use_sudo_for_global: bool,
    pub view_mode: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "system".to_string(),
            version_retention_count: 2,
            auto_cleanup_after_update: false,
            include_global_in_retention: false,
            use_sudo_for_global: false,
            view_mode: "grid".to_string(),
        }
    }
}

impl PortablePaths {
    pub fn resolve() -> Result<Self, String> {
        let data_dir = Self::resolve_root_dir()?;
        let paths = Self::from_root(data_dir);
        paths.ensure_dirs()?;
        Ok(paths)
    }

    pub fn from_root(data_dir: PathBuf) -> Self {
        Self {
            settings_file: data_dir.join("settings.json"),
            cache_dir: data_dir.join("cache"),
            logs_dir: data_dir.join("logs"),
            webview_dir: data_dir.join("webview2"),
            data_dir,
        }
    }

    fn resolve_root_dir() -> Result<PathBuf, String> {
        let override_dir = std::env::var("GELATO_DATA_DIR").ok();
        Self::resolve_root_dir_with_override(override_dir.as_deref())
    }

    fn resolve_root_dir_with_override(override_dir: Option<&str>) -> Result<PathBuf, String> {
        if let Some(raw) = override_dir {
            let trimmed = raw.trim();
            if !trimmed.is_empty() {
                return Ok(PathBuf::from(trimmed));
            }
        }

        if cfg!(debug_assertions) {
            let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
            if let Some(workspace) = manifest_dir.parent() {
                return Ok(workspace.join("data"));
            }
        }

        let exe_path = std::env::current_exe()
            .map_err(|e| format!("Failed to locate current executable: {e}"))?;
        let exe_dir = exe_path
            .parent()
            .ok_or_else(|| "Executable has no parent directory".to_string())?;
        Ok(exe_dir.join("data"))
    }

    pub fn ensure_dirs(&self) -> Result<(), String> {
        for dir in [
            &self.data_dir,
            &self.cache_dir,
            &self.logs_dir,
            &self.webview_dir,
        ] {
            fs::create_dir_all(dir)
                .map_err(|e| format!("Failed to create directory {}: {e}", dir.display()))?;
        }
        Ok(())
    }

    pub fn load_or_init_settings(&self) -> AppSettings {
        if self.settings_file.exists() {
            if let Ok(raw) = fs::read_to_string(&self.settings_file) {
                if let Ok(parsed) = serde_json::from_str::<AppSettings>(&raw) {
                    return parsed;
                }
            }
        }
        let defaults = AppSettings::default();
        let _ = self.save_settings(&defaults);
        defaults
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), String> {
        self.ensure_dirs()?;
        let json = serde_json::to_string_pretty(settings)
            .map_err(|e| format!("Failed to serialize settings: {e}"))?;
        atomic_write(&self.settings_file, json.as_bytes())
    }

    pub fn info(&self) -> PortableDataInfo {
        PortableDataInfo {
            data_dir: self.data_dir.to_string_lossy().to_string(),
            settings_file: self.settings_file.to_string_lossy().to_string(),
            webview_dir: self.webview_dir.to_string_lossy().to_string(),
            logs_dir: self.logs_dir.to_string_lossy().to_string(),
            cache_dir: self.cache_dir.to_string_lossy().to_string(),
            total_bytes: dir_size_bytes(&self.data_dir),
        }
    }
}

pub fn atomic_write(target: &Path, content: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create parent dir {}: {e}", parent.display()))?;
    }
    let tmp_name = format!(
        ".{}.tmp.{}",
        target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file"),
        std::process::id()
    );
    let tmp_path = target.with_file_name(tmp_name);
    {
        let mut f = fs::File::create(&tmp_path)
            .map_err(|e| format!("Failed to create temp file {}: {e}", tmp_path.display()))?;
        f.write_all(content)
            .map_err(|e| format!("Failed to write temp file {}: {e}", tmp_path.display()))?;
        let _ = f.sync_all();
    }
    if target.exists() {
        let _ = fs::remove_file(target);
    }
    fs::rename(&tmp_path, target).map_err(|e| {
        let _ = fs::remove_file(&tmp_path);
        format!("Failed to replace {}: {e}", target.display())
    })
}

pub fn append_operation_log(paths: &PortablePaths, line: &str) {
    let _ = fs::create_dir_all(&paths.logs_dir);
    let log_file = paths.logs_dir.join("operations.log");
    let ts = Local::now().format("%Y-%m-%d %H:%M:%S");
    if let Ok(mut file) = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(log_file)
    {
        let _ = writeln!(file, "[{ts}] {line}");
    }
}

pub fn dir_size_bytes(path: &Path) -> u64 {
    if !path.exists() {
        return 0;
    }
    WalkDir::new(path)
        .follow_links(false)
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_file())
        .filter_map(|e| e.metadata().ok())
        .map(|m| m.len())
        .sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_default_portable_root_outside_appdata_and_respects_override() {
        let default_root =
            PortablePaths::resolve_root_dir_with_override(None).expect("default_root");
        if let Ok(appdata) = std::env::var("APPDATA") {
            assert!(!default_root.starts_with(&appdata));
        }
        if let Ok(local_appdata) = std::env::var("LOCALAPPDATA") {
            assert!(!default_root.starts_with(&local_appdata));
        }
        assert!(default_root.ends_with("data"));

        let tmp = std::env::temp_dir().join(format!("gelato-portable-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);

        let custom_root = PortablePaths::resolve_root_dir_with_override(
            Some(&tmp.to_string_lossy()),
        )
        .expect("custom_root");
        assert_eq!(custom_root, tmp);

        let paths = PortablePaths::from_root(custom_root);
        paths.ensure_dirs().expect("ensure_dirs");
        let settings = paths.load_or_init_settings();
        assert_eq!(settings, AppSettings::default());
        assert!(paths.settings_file.exists());
        assert!(paths.webview_dir.exists());
        assert!(paths.cache_dir.exists());
        assert!(paths.logs_dir.exists());

        let _ = fs::remove_dir_all(&tmp);
    }
}
