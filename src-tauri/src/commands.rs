use crate::portable::{AppSettings, PortableDataInfo, PortablePaths};
use crate::scoop::buckets::{list_buckets, list_known_buckets, BucketInfo, KnownBucket};
use crate::scoop::cache::{clear_cache_files, inspect_cache, CacheSummary, ClearCacheResult};
use crate::scoop::config::{read_aria2_config, write_aria2_config, ScoopAria2Config};
use crate::scoop::env::ScoopEnv;
use crate::scoop::manifests::{
    load_installed_detail_fallback, load_package_detail, scan_catalog_and_reconcile,
    scan_installed_apps, InstalledAppInfo, PackageDetail, PackageSummary,
};
use crate::scoop::retention::{
    execute_retention as run_retention, plan_retention, RetentionExecuteResult, RetentionPreview,
};
use crate::scoop::tasks::{EnqueueTaskRequest, QueueTask, TaskQueueManager};
use serde::Serialize;
use std::path::Path;
use std::process::Command;
use std::sync::{Arc, RwLock};
use tauri::{AppHandle, State};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogSnapshot {
    pub packages: Vec<PackageSummary>,
    pub installed: Vec<InstalledAppInfo>,
    pub buckets: Vec<BucketInfo>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapData {
    pub env: ScoopEnv,
    pub settings: AppSettings,
    pub portable_info: PortableDataInfo,
    pub buckets: Vec<BucketInfo>,
    pub known_buckets: Vec<KnownBucket>,
    pub aria2: ScoopAria2Config,
    pub catalog_count: usize,
    pub installed_count: usize,
    pub updatable_count: usize,
}

pub struct AppState {
    pub paths: PortablePaths,
    pub env: Arc<RwLock<ScoopEnv>>,
    pub settings: Arc<RwLock<AppSettings>>,
    pub catalog_cache: RwLock<Option<CatalogSnapshot>>,
    pub queue: Arc<TaskQueueManager>,
}

impl AppState {
    pub fn build_snapshot(&self, refresh_env: bool) -> CatalogSnapshot {
        if refresh_env {
            let fresh_env = ScoopEnv::detect();
            *self.env.write().unwrap() = fresh_env;
        }
        let env = self.env.read().unwrap().clone();
        let buckets = list_buckets(&env);
        let mut installed = scan_installed_apps(&env);
        let packages = scan_catalog_and_reconcile(&env, &mut installed);
        let snapshot = CatalogSnapshot {
            packages,
            installed,
            buckets,
        };
        *self.catalog_cache.write().unwrap() = Some(snapshot.clone());
        snapshot
    }

    pub fn get_or_build_snapshot(&self, force_refresh: bool) -> CatalogSnapshot {
        if !force_refresh {
            if let Some(cached) = self.catalog_cache.read().unwrap().as_ref() {
                return cached.clone();
            }
        }
        self.build_snapshot(force_refresh)
    }
}

#[tauri::command]
pub async fn get_bootstrap_data(state: State<'_, AppState>) -> Result<BootstrapData, String> {
    let snapshot = state.get_or_build_snapshot(true);
    let env = state.env.read().unwrap().clone();
    let settings = state.settings.read().unwrap().clone();
    let portable_info = state.paths.info();
    let known_buckets = list_known_buckets(&env, &snapshot.buckets);
    let aria2 = read_aria2_config(&env).unwrap_or_else(|_| ScoopAria2Config {
        aria2_installed: env.aria2_installed,
        ..Default::default()
    });
    let updatable_count = snapshot.installed.iter().filter(|a| a.has_update).count();

    Ok(BootstrapData {
        env,
        settings,
        portable_info,
        buckets: snapshot.buckets,
        known_buckets,
        aria2,
        catalog_count: snapshot.packages.len(),
        installed_count: snapshot.installed.len(),
        updatable_count,
    })
}

#[tauri::command]
pub async fn get_catalog_snapshot(
    state: State<'_, AppState>,
    force_refresh: bool,
) -> Result<CatalogSnapshot, String> {
    Ok(state.get_or_build_snapshot(force_refresh))
}

#[tauri::command]
pub async fn get_package_detail(
    state: State<'_, AppState>,
    bucket: String,
    name: String,
    category: Option<String>,
) -> Result<PackageDetail, String> {
    let snapshot = state.get_or_build_snapshot(false);
    let env = state.env.read().unwrap().clone();
    match load_package_detail(
        &env,
        &bucket,
        &name,
        category.as_deref(),
        &snapshot.installed,
    ) {
        Ok(detail) => Ok(detail),
        Err(err) => {
            if let Some(installed_app) = snapshot
                .installed
                .iter()
                .find(|a| a.name.eq_ignore_ascii_case(&name))
            {
                Ok(load_installed_detail_fallback(installed_app))
            } else {
                Err(err)
            }
        }
    }
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppSettings {
    state.settings.read().unwrap().clone()
}

#[tauri::command]
pub fn save_settings(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    state.paths.save_settings(&settings)?;
    *state.settings.write().unwrap() = settings.clone();
    Ok(settings)
}

#[tauri::command]
pub fn get_aria2_config(state: State<'_, AppState>) -> Result<ScoopAria2Config, String> {
    let env = state.env.read().unwrap().clone();
    read_aria2_config(&env)
}

#[tauri::command]
pub fn update_aria2_config(
    state: State<'_, AppState>,
    config: ScoopAria2Config,
) -> Result<ScoopAria2Config, String> {
    let env = state.env.read().unwrap().clone();
    write_aria2_config(&env.config_path, env.aria2_installed, &config)
}

#[tauri::command]
pub async fn get_cache_summary(state: State<'_, AppState>) -> Result<CacheSummary, String> {
    let snapshot = state.get_or_build_snapshot(false);
    let env = state.env.read().unwrap().clone();
    Ok(inspect_cache(&env, &snapshot.installed))
}

#[tauri::command]
pub async fn clear_cache(
    state: State<'_, AppState>,
    mode: String,
    filenames: Option<Vec<String>>,
) -> Result<ClearCacheResult, String> {
    let snapshot = state.get_or_build_snapshot(false);
    let env = state.env.read().unwrap().clone();
    clear_cache_files(
        &env.cache_path,
        &snapshot.installed,
        &mode,
        filenames,
        &state.paths,
    )
}

#[tauri::command]
pub async fn preview_retention(
    state: State<'_, AppState>,
    keep_count: u32,
    include_global: bool,
) -> Result<RetentionPreview, String> {
    let snapshot = state.get_or_build_snapshot(true);
    Ok(plan_retention(&snapshot.installed, keep_count, include_global))
}

#[tauri::command]
pub async fn execute_retention(
    state: State<'_, AppState>,
    keep_count: u32,
    include_global: bool,
) -> Result<RetentionExecuteResult, String> {
    let snapshot = state.get_or_build_snapshot(true);
    let res = run_retention(&snapshot.installed, keep_count, include_global, &state.paths);
    let _ = state.build_snapshot(false);
    Ok(res)
}

#[tauri::command]
pub fn get_task_queue(state: State<'_, AppState>) -> Vec<QueueTask> {
    state.queue.list_tasks()
}

#[tauri::command]
pub fn enqueue_tasks(
    app: AppHandle,
    state: State<'_, AppState>,
    requests: Vec<EnqueueTaskRequest>,
) -> Vec<QueueTask> {
    let env = state.env.read().unwrap().clone();
    state.queue.enqueue(&app, requests, &env)
}

#[tauri::command]
pub fn cancel_task(
    app: AppHandle,
    state: State<'_, AppState>,
    task_id: String,
) -> Result<(), String> {
    state.queue.cancel(&app, &task_id)
}

#[tauri::command]
pub fn retry_task(
    app: AppHandle,
    state: State<'_, AppState>,
    task_id: String,
) -> Result<QueueTask, String> {
    let env = state.env.read().unwrap().clone();
    state.queue.retry(&app, &task_id, &env)
}

#[tauri::command]
pub fn clear_finished_tasks(state: State<'_, AppState>) -> Vec<QueueTask> {
    state.queue.clear_finished()
}

#[tauri::command]
pub fn get_known_buckets(state: State<'_, AppState>) -> Vec<KnownBucket> {
    let env = state.env.read().unwrap().clone();
    let buckets = list_buckets(&env);
    list_known_buckets(&env, &buckets)
}

#[tauri::command]
pub fn get_portable_data_info(state: State<'_, AppState>) -> PortableDataInfo {
    state.paths.info()
}

#[tauri::command]
pub fn open_path_in_explorer(path: String) -> Result<(), String> {
    let target = Path::new(&path);
    if !target.exists() {
        return Err(format!("Path does not exist: {path}"));
    }
    #[cfg(windows)]
    {
        let mut cmd = Command::new("explorer");
        if target.is_file() {
            cmd.arg(format!("/select,{}", target.display()));
        } else {
            cmd.arg(target);
        }
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.spawn()
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
    }
    Ok(())
}
