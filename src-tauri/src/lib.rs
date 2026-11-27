pub mod commands;
pub mod portable;
pub mod scoop;

use crate::commands::AppState;
use crate::portable::PortablePaths;
use crate::scoop::env::ScoopEnv;
use crate::scoop::tasks::TaskQueueManager;
use std::sync::{Arc, RwLock};
use tauri::{WebviewUrl, WebviewWindowBuilder};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let paths = PortablePaths::resolve().expect("failed to resolve portable data directory");
    let settings = paths.load_or_init_settings();
    let env = ScoopEnv::detect();

    let env_lock = Arc::new(RwLock::new(env));
    let settings_lock = Arc::new(RwLock::new(settings));
    let queue = TaskQueueManager::new();

    let app_state = AppState {
        paths: paths.clone(),
        env: Arc::clone(&env_lock),
        settings: Arc::clone(&settings_lock),
        catalog_cache: RwLock::new(None),
        queue: Arc::clone(&queue),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(app_state)
        .setup(move |app| {
            let webview_dir = paths.webview_dir.clone();
            let _main_window =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                    .title("Gelato")
                    .data_directory(webview_dir)
                    .decorations(false)
                    .inner_size(1240.0, 820.0)
                    .min_inner_size(960.0, 640.0)
                    .center()
                    .build()?;

            queue.start_worker(
                app.handle().clone(),
                Arc::clone(&env_lock),
                Arc::clone(&settings_lock),
                paths.clone(),
            );

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_bootstrap_data,
            commands::get_catalog_snapshot,
            commands::get_package_detail,
            commands::get_settings,
            commands::save_settings,
            commands::get_aria2_config,
            commands::update_aria2_config,
            commands::get_cache_summary,
            commands::clear_cache,
            commands::preview_retention,
            commands::execute_retention,
            commands::get_task_queue,
            commands::enqueue_tasks,
            commands::cancel_task,
            commands::retry_task,
            commands::clear_finished_tasks,
            commands::get_known_buckets,
            commands::get_portable_data_info,
            commands::open_path_in_explorer,
        ])
        .run(tauri::generate_context!())
        .expect("error while running gelato application");
}
