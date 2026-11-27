use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoopEnv {
    pub detected: bool,
    pub config_path: PathBuf,
    pub root_path: PathBuf,
    pub global_path: Option<PathBuf>,
    pub cache_path: PathBuf,
    pub buckets_path: PathBuf,
    pub scoop_ps1: Option<PathBuf>,
    pub shell_exe: PathBuf,
    pub scoop_version: Option<String>,
    pub aria2_installed: bool,
    pub sudo_installed: bool,
    pub scoop_repo: Option<String>,
    pub scoop_branch: Option<String>,
}

impl ScoopEnv {
    pub fn detect() -> Self {
        let config_path = resolve_config_path();
        let config_json = read_json_object(&config_path);

        let root_path = resolve_root_path(config_json.as_ref());
        let global_path = resolve_global_path(config_json.as_ref());
        let cache_path = resolve_cache_path(config_json.as_ref(), &root_path);
        let buckets_path = root_path.join("buckets");

        let scoop_ps1 = resolve_scoop_ps1(&root_path);
        let detected = root_path.join("apps").join("scoop").exists() || scoop_ps1.is_some();

        let shell_exe = resolve_shell_exe(&root_path, global_path.as_ref());
        let scoop_version = detect_scoop_version(&root_path);
        let aria2_installed = is_tool_installed(&root_path, global_path.as_ref(), "aria2", "aria2c.exe");
        let sudo_installed = is_tool_installed(&root_path, global_path.as_ref(), "sudo", "sudo.exe")
            || root_path.join("shims").join("sudo.ps1").exists()
            || global_path
                .as_ref()
                .map(|g| g.join("shims").join("sudo.ps1").exists())
                .unwrap_or(false);

        let scoop_repo = config_json
            .as_ref()
            .and_then(|v| v.get("scoop_repo"))
            .and_then(|v| v.as_str())
            .map(ToString::to_string);
        let scoop_branch = config_json
            .as_ref()
            .and_then(|v| v.get("scoop_branch"))
            .and_then(|v| v.as_str())
            .map(ToString::to_string);

        Self {
            detected,
            config_path,
            root_path,
            global_path,
            cache_path,
            buckets_path,
            scoop_ps1,
            shell_exe,
            scoop_version,
            aria2_installed,
            sudo_installed,
            scoop_repo,
            scoop_branch,
        }
    }
}

pub fn resolve_config_path() -> PathBuf {
    if let Ok(p) = std::env::var("SCOOP_CONFIG") {
        let trimmed = p.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    if let Ok(xdg) = std::env::var("XDG_CONFIG_HOME") {
        let trimmed = xdg.trim();
        if !trimmed.is_empty() {
            let candidate = PathBuf::from(trimmed).join("scoop").join("config.json");
            if candidate.exists() {
                return candidate;
            }
        }
    }
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .unwrap_or_else(|_| ".".to_string());
    PathBuf::from(home).join(".config").join("scoop").join("config.json")
}

fn read_json_object(path: &Path) -> Option<Value> {
    let raw = fs::read_to_string(path).ok()?;
    let trimmed = raw.trim_start_matches('\u{feff}');
    serde_json::from_str::<Value>(trimmed).ok()
}

fn resolve_root_path(config: Option<&Value>) -> PathBuf {
    if let Some(p) = config
        .and_then(|v| v.get("root_path"))
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
    {
        return PathBuf::from(p.trim());
    }
    if let Ok(p) = std::env::var("SCOOP") {
        let trimmed = p.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    if let Ok(path_env) = std::env::var("PATH") {
        for entry in std::env::split_paths(&path_env) {
            if entry.join("scoop.ps1").exists() || entry.join("scoop.cmd").exists() {
                if entry
                    .file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| n.eq_ignore_ascii_case("shims"))
                    .unwrap_or(false)
                {
                    if let Some(parent) = entry.parent() {
                        return parent.to_path_buf();
                    }
                }
            }
        }
    }
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .unwrap_or_else(|_| ".".to_string());
    PathBuf::from(home).join("scoop")
}

fn resolve_global_path(config: Option<&Value>) -> Option<PathBuf> {
    if let Some(p) = config
        .and_then(|v| v.get("global_path"))
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
    {
        return Some(PathBuf::from(p.trim()));
    }
    if let Ok(p) = std::env::var("SCOOP_GLOBAL") {
        let trimmed = p.trim();
        if !trimmed.is_empty() {
            return Some(PathBuf::from(trimmed));
        }
    }
    if let Ok(pd) = std::env::var("ProgramData") {
        let candidate = PathBuf::from(pd).join("scoop");
        if candidate.exists() {
            return Some(candidate);
        }
    }
    None
}

fn resolve_cache_path(config: Option<&Value>, root_path: &Path) -> PathBuf {
    if let Some(p) = config
        .and_then(|v| v.get("cache_path"))
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
    {
        return PathBuf::from(p.trim());
    }
    if let Ok(p) = std::env::var("SCOOP_CACHE") {
        let trimmed = p.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    root_path.join("cache")
}

fn resolve_scoop_ps1(root_path: &Path) -> Option<PathBuf> {
    let bin_ps1 = root_path.join("apps").join("scoop").join("current").join("bin").join("scoop.ps1");
    if bin_ps1.exists() {
        return Some(bin_ps1);
    }
    let shim_ps1 = root_path.join("shims").join("scoop.ps1");
    if shim_ps1.exists() {
        return Some(shim_ps1);
    }
    None
}

fn resolve_shell_exe(root_path: &Path, global_path: Option<&PathBuf>) -> PathBuf {
    let candidates = [
        global_path.map(|g| g.join("apps").join("pwsh").join("current").join("pwsh.exe")),
        Some(root_path.join("apps").join("pwsh").join("current").join("pwsh.exe")),
        global_path.map(|g| g.join("shims").join("pwsh.exe")),
        Some(root_path.join("shims").join("pwsh.exe")),
    ];
    for c in candidates.into_iter().flatten() {
        if c.exists() {
            return c;
        }
    }
    if let Ok(path_env) = std::env::var("PATH") {
        for entry in std::env::split_paths(&path_env) {
            let pwsh = entry.join("pwsh.exe");
            if pwsh.exists() {
                return pwsh;
            }
        }
    }
    PathBuf::from(r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe")
}

fn is_tool_installed(
    root_path: &Path,
    global_path: Option<&PathBuf>,
    app_name: &str,
    exe_name: &str,
) -> bool {
    if root_path.join("apps").join(app_name).join("current").exists() {
        return true;
    }
    if let Some(g) = global_path {
        if g.join("apps").join(app_name).join("current").exists() {
            return true;
        }
        if g.join("shims").join(exe_name).exists() {
            return true;
        }
    }
    if root_path.join("shims").join(exe_name).exists() {
        return true;
    }
    if let Ok(path_env) = std::env::var("PATH") {
        for entry in std::env::split_paths(&path_env) {
            if entry.join(exe_name).exists() {
                return true;
            }
        }
    }
    false
}

fn detect_scoop_version(root_path: &Path) -> Option<String> {
    let scoop_current = root_path.join("apps").join("scoop").join("current");
    if !scoop_current.exists() {
        return None;
    }
    // Try CHANGELOG.md first (instant, no process spawn)
    let changelog = scoop_current.join("CHANGELOG.md");
    if let Ok(content) = fs::read_to_string(changelog) {
        for line in content.lines().take(25) {
            let trimmed = line.trim();
            if let Some(rest) = trimmed.strip_prefix("## [") {
                if let Some(ver) = rest.split(']').next() {
                    if !ver.eq_ignore_ascii_case("Unreleased") && !ver.is_empty() {
                        return Some(ver.to_string());
                    }
                }
            }
        }
    }

    // Fallback to git describe --tags
    let mut cmd = Command::new("git");
    cmd.args(["-C"])
        .arg(&scoop_current)
        .args(["describe", "--tags", "--abbrev=0"]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    if let Ok(out) = cmd.output() {
        if out.status.success() {
            let ver = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !ver.is_empty() {
                return Some(ver);
            }
        }
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_local_scoop_environment() {
        let env = ScoopEnv::detect();
        if env.config_path.exists() {
            assert!(env.detected, "Expected Scoop to be detected when config.json exists");
            assert!(env.root_path.exists(), "Expected root_path to exist");
            assert!(env.buckets_path.exists(), "Expected buckets_path to exist");
        }
    }
}
