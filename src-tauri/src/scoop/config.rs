use crate::portable::atomic_write;
use crate::scoop::env::ScoopEnv;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ScoopAria2Config {
    pub enabled: bool,
    pub warning_enabled: bool,
    pub split: u32,
    pub max_connection_per_server: u32,
    pub min_split_size: String,
    pub aria2_installed: bool,
}

impl Default for ScoopAria2Config {
    fn default() -> Self {
        Self {
            enabled: true,
            warning_enabled: true,
            split: 5,
            max_connection_per_server: 5,
            min_split_size: "5M".to_string(),
            aria2_installed: false,
        }
    }
}

pub fn read_aria2_config(env: &ScoopEnv) -> Result<ScoopAria2Config, String> {
    let map = read_config_map(&env.config_path)?;
    let enabled = map
        .get("aria2-enabled")
        .and_then(parse_bool)
        .unwrap_or(true);
    let warning_enabled = map
        .get("aria2-warning-enabled")
        .and_then(parse_bool)
        .unwrap_or(true);
    let split = map.get("aria2-split").and_then(parse_u32).unwrap_or(5);
    let max_conn = map
        .get("aria2-max-connection-per-server")
        .and_then(parse_u32)
        .unwrap_or(5);
    let min_split_size = map
        .get("aria2-min-split-size")
        .and_then(|v| v.as_str())
        .map(ToString::to_string)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "5M".to_string());

    Ok(ScoopAria2Config {
        enabled,
        warning_enabled,
        split,
        max_connection_per_server: max_conn,
        min_split_size,
        aria2_installed: env.aria2_installed,
    })
}

pub fn write_aria2_config(
    config_path: &Path,
    aria2_installed: bool,
    cfg: &ScoopAria2Config,
) -> Result<ScoopAria2Config, String> {
    let mut map = read_config_map(config_path)?;
    map.insert("aria2-enabled".to_string(), Value::Bool(cfg.enabled));
    map.insert(
        "aria2-warning-enabled".to_string(),
        Value::Bool(cfg.warning_enabled),
    );
    let clamped_split = cfg.split.clamp(1, 32);
    let clamped_conn = cfg.max_connection_per_server.clamp(1, 16);
    map.insert(
        "aria2-split".to_string(),
        Value::String(clamped_split.to_string()),
    );
    map.insert(
        "aria2-max-connection-per-server".to_string(),
        Value::String(clamped_conn.to_string()),
    );
    let min_split = if cfg.min_split_size.trim().is_empty() {
        "5M".to_string()
    } else {
        cfg.min_split_size.trim().to_string()
    };
    map.insert(
        "aria2-min-split-size".to_string(),
        Value::String(min_split.clone()),
    );

    let serialized = serde_json::to_string_pretty(&Value::Object(map))
        .map_err(|e| format!("Failed to serialize Scoop config.json: {e}"))?;
    atomic_write(config_path, serialized.as_bytes())?;

    Ok(ScoopAria2Config {
        enabled: cfg.enabled,
        warning_enabled: cfg.warning_enabled,
        split: clamped_split,
        max_connection_per_server: clamped_conn,
        min_split_size: min_split,
        aria2_installed,
    })
}

fn read_config_map(path: &Path) -> Result<Map<String, Value>, String> {
    if !path.exists() {
        return Ok(Map::new());
    }
    let raw = fs::read_to_string(path)
        .map_err(|e| format!("Failed to read {}: {e}", path.display()))?;
    let trimmed = raw.trim_start_matches('\u{feff}').trim();
    if trimmed.is_empty() {
        return Ok(Map::new());
    }
    let val: Value = serde_json::from_str(trimmed)
        .map_err(|e| format!("Invalid JSON in {}: {e}", path.display()))?;
    match val {
        Value::Object(map) => Ok(map),
        _ => Err(format!("Expected JSON object in {}", path.display())),
    }
}

fn parse_bool(val: &Value) -> Option<bool> {
    match val {
        Value::Bool(b) => Some(*b),
        Value::String(s) => match s.trim().to_ascii_lowercase().as_str() {
            "true" | "1" | "yes" => Some(true),
            "false" | "0" | "no" => Some(false),
            _ => None,
        },
        _ => None,
    }
}

fn parse_u32(val: &Value) -> Option<u32> {
    match val {
        Value::Number(n) => n.as_u64().and_then(|x| u32::try_from(x).ok()),
        Value::String(s) => s.trim().parse::<u32>().ok(),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_config_preserving_unknown_keys() {
        let tmp_dir = std::env::temp_dir().join(format!("gelato-cfg-test-{}", std::process::id()));
        let _ = fs::create_dir_all(&tmp_dir);
        let cfg_path = tmp_dir.join("config.json");
        let initial = r#"{
  "root_path": "D:\\Apps\\Scoop\\ScoopApps",
  "scoop_repo": "https://gitee.com/cmontage/scoop",
  "aria2-split": "16",
  "aria2-enabled": true,
  "custom_key": { "nested": 42 }
}"#;
        fs::write(&cfg_path, initial).expect("write initial");

        let next = ScoopAria2Config {
            enabled: false,
            warning_enabled: false,
            split: 8,
            max_connection_per_server: 12,
            min_split_size: "2M".to_string(),
            aria2_installed: true,
        };
        let written = write_aria2_config(&cfg_path, true, &next).expect("write_aria2_config");
        assert!(!written.enabled);
        assert_eq!(written.split, 8);

        let raw = fs::read_to_string(&cfg_path).expect("read back");
        let v: Value = serde_json::from_str(&raw).expect("parse back");
        assert_eq!(v["root_path"], "D:\\Apps\\Scoop\\ScoopApps");
        assert_eq!(v["scoop_repo"], "https://gitee.com/cmontage/scoop");
        assert_eq!(v["custom_key"]["nested"], 42);
        assert_eq!(v["aria2-enabled"], false);
        assert_eq!(v["aria2-warning-enabled"], false);
        assert_eq!(v["aria2-split"], "8");
        assert_eq!(v["aria2-max-connection-per-server"], "12");

        let _ = fs::remove_dir_all(&tmp_dir);
    }
}
