use crate::portable::{append_operation_log, AppSettings, PortablePaths};
use crate::scoop::env::ScoopEnv;
use crate::scoop::manifests::scan_installed_apps;
use crate::scoop::retention::execute_retention;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::process::{Command as StdCommand, Stdio};
use std::sync::{Arc, Mutex, RwLock};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::{mpsc, Mutex as AsyncMutex};
use uuid::Uuid;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum TaskKind {
    Install,
    Update,
    Uninstall,
    SwitchVersion,
    Hold,
    Unhold,
    BucketAdd,
    BucketRemove,
    BucketUpdate,
    BucketUpdateAll,
    ScoopUpdate,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum TaskStatus {
    Pending,
    Running,
    Success,
    Failed,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogLine {
    pub stream: String,
    pub text: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueTask {
    pub id: String,
    pub kind: TaskKind,
    pub title: String,
    pub target: String,
    pub bucket: Option<String>,
    pub version: Option<String>,
    pub url: Option<String>,
    pub is_global: bool,
    pub command_preview: String,
    pub status: TaskStatus,
    pub created_at: String,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
    pub exit_code: Option<i32>,
    pub error_message: Option<String>,
    pub logs: Vec<LogLine>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnqueueTaskRequest {
    pub kind: TaskKind,
    pub target: String,
    pub bucket: Option<String>,
    pub version: Option<String>,
    pub url: Option<String>,
    #[serde(default)]
    pub is_global: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskLogEvent {
    pub task_id: String,
    pub line: LogLine,
}

const MAX_LOG_LINES_PER_TASK: usize = 2000;

pub struct TaskQueueManager {
    tasks: Arc<Mutex<Vec<QueueTask>>>,
    active_pids: Mutex<HashMap<String, u32>>,
    notify_tx: mpsc::UnboundedSender<()>,
    notify_rx: AsyncMutex<Option<mpsc::UnboundedReceiver<()>>>,
}

impl TaskQueueManager {
    pub fn new() -> Arc<Self> {
        let (notify_tx, notify_rx) = mpsc::unbounded_channel();
        Arc::new(Self {
            tasks: Arc::new(Mutex::new(Vec::new())),
            active_pids: Mutex::new(HashMap::new()),
            notify_tx,
            notify_rx: AsyncMutex::new(Some(notify_rx)),
        })
    }

    pub fn list_tasks(&self) -> Vec<QueueTask> {
        self.tasks.lock().map(|g| g.clone()).unwrap_or_default()
    }

    pub fn enqueue(
        &self,
        app: &AppHandle,
        requests: Vec<EnqueueTaskRequest>,
        env: &ScoopEnv,
    ) -> Vec<QueueTask> {
        let mut added = Vec::new();
        {
            let mut guard = self.tasks.lock().unwrap();
            for req in requests {
                let task = build_queue_task(&req, env);
                added.push(task.clone());
                guard.push(task);
            }
        }
        for t in &added {
            let _ = app.emit("task:updated", t);
        }
        let _ = self.notify_tx.send(());
        added
    }

    pub fn retry(&self, app: &AppHandle, task_id: &str, env: &ScoopEnv) -> Result<QueueTask, String> {
        let existing = {
            let guard = self.tasks.lock().unwrap();
            guard
                .iter()
                .find(|t| t.id == task_id)
                .cloned()
                .ok_or_else(|| format!("Task not found: {task_id}"))?
        };
        let req = EnqueueTaskRequest {
            kind: existing.kind,
            target: existing.target,
            bucket: existing.bucket,
            version: existing.version,
            url: existing.url,
            is_global: existing.is_global,
        };
        let mut added = self.enqueue(app, vec![req], env);
        Ok(added.remove(0))
    }

    pub fn cancel(&self, app: &AppHandle, task_id: &str) -> Result<(), String> {
        let mut pid_to_kill: Option<u32> = None;
        let updated_task: Option<QueueTask>;
        {
            let mut guard = self.tasks.lock().unwrap();
            let Some(task) = guard.iter_mut().find(|t| t.id == task_id) else {
                return Err(format!("Task not found: {task_id}"));
            };
            match task.status {
                TaskStatus::Pending => {
                    task.status = TaskStatus::Cancelled;
                    task.finished_at = Some(Utc::now().to_rfc3339());
                    task.error_message = Some("Cancelled before start".to_string());
                    updated_task = Some(task.clone());
                }
                TaskStatus::Running => {
                    task.status = TaskStatus::Cancelled;
                    task.finished_at = Some(Utc::now().to_rfc3339());
                    task.error_message = Some("Cancelled by user".to_string());
                    pid_to_kill = self.active_pids.lock().unwrap().get(task_id).copied();
                    updated_task = Some(task.clone());
                }
                _ => {
                    return Ok(());
                }
            }
        }

        if let Some(pid) = pid_to_kill {
            kill_process_tree(pid);
        }
        if let Some(t) = updated_task {
            let _ = app.emit("task:updated", &t);
        }
        Ok(())
    }

    pub fn clear_finished(&self) -> Vec<QueueTask> {
        let mut guard = self.tasks.lock().unwrap();
        guard.retain(|t| matches!(t.status, TaskStatus::Pending | TaskStatus::Running));
        guard.clone()
    }

    pub fn start_worker(
        self: Arc<Self>,
        app: AppHandle,
        env_lock: Arc<RwLock<ScoopEnv>>,
        settings_lock: Arc<RwLock<AppSettings>>,
        paths: PortablePaths,
    ) {
        tauri::async_runtime::spawn(async move {
            let mut rx = {
                let mut opt = self.notify_rx.lock().await;
                opt.take()
            };
            let Some(ref mut receiver) = rx else {
                return;
            };

            loop {
                while let Some(next_task) = self.take_next_pending(&app) {
                    let env = env_lock.read().unwrap().clone();
                    let settings = settings_lock.read().unwrap().clone();
                    self.run_single_task(&app, &next_task, &env, &settings, &paths)
                        .await;
                }
                if receiver.recv().await.is_none() {
                    break;
                }
            }
        });
    }

    fn take_next_pending(&self, app: &AppHandle) -> Option<QueueTask> {
        let mut guard = self.tasks.lock().unwrap();
        let pos = guard.iter().position(|t| t.status == TaskStatus::Pending)?;
        guard[pos].status = TaskStatus::Running;
        guard[pos].started_at = Some(Utc::now().to_rfc3339());
        let task = guard[pos].clone();
        drop(guard);
        let _ = app.emit("task:updated", &task);
        Some(task)
    }

    fn push_log(&self, app: &AppHandle, task_id: &str, stream: &str, text: String) {
        push_log_static(&self.tasks, app, task_id, stream, text);
    }

    async fn run_single_task(
        &self,
        app: &AppHandle,
        task: &QueueTask,
        env: &ScoopEnv,
        settings: &AppSettings,
        paths: &PortablePaths,
    ) {
        self.push_log(
            app,
            &task.id,
            "system",
            format!("$ {}", task.command_preview),
        );
        append_operation_log(paths, &format!("START [{}] {}", task.id, task.command_preview));

        let spawn_result = spawn_task_command(task, env, settings);
        let mut child = match spawn_result {
            Ok(c) => c,
            Err(err) => {
                self.push_log(app, &task.id, "stderr", err.clone());
                self.finish_task(app, &task.id, TaskStatus::Failed, None, Some(err), paths);
                return;
            }
        };

        if let Some(pid) = child.id() {
            self.active_pids
                .lock()
                .unwrap()
                .insert(task.id.clone(), pid);
        }

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        let tasks_out = Arc::clone(&self.tasks);
        let app_out = app.clone();
        let id_out = task.id.clone();
        let out_handle = tauri::async_runtime::spawn(async move {
            if let Some(out) = stdout {
                let mut lines = BufReader::new(out).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    push_log_static(&tasks_out, &app_out, &id_out, "stdout", line);
                }
            }
        });

        let tasks_err = Arc::clone(&self.tasks);
        let app_err = app.clone();
        let id_err = task.id.clone();
        let err_handle = tauri::async_runtime::spawn(async move {
            if let Some(err) = stderr {
                let mut lines = BufReader::new(err).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    push_log_static(&tasks_err, &app_err, &id_err, "stderr", line);
                }
            }
        });

        let wait_res = child.wait().await;
        let _ = out_handle.await;
        let _ = err_handle.await;
        self.active_pids.lock().unwrap().remove(&task.id);

        let was_cancelled = self
            .tasks
            .lock()
            .unwrap()
            .iter()
            .find(|t| t.id == task.id)
            .map(|t| t.status == TaskStatus::Cancelled)
            .unwrap_or(false);

        if was_cancelled {
            append_operation_log(paths, &format!("CANCELLED [{}]", task.id));
            let _ = app.emit("catalog:invalidate", ());
            return;
        }

        match wait_res {
            Ok(status) => {
                let code = status.code();
                if status.success() {
                    if task.kind == TaskKind::Update
                        && settings.auto_cleanup_after_update
                        && settings.version_retention_count > 0
                    {
                        let installed = scan_installed_apps(env);
                        let target_only: Vec<_> = installed
                            .into_iter()
                            .filter(|a| a.name.eq_ignore_ascii_case(&task.target))
                            .collect();
                        if !target_only.is_empty() {
                            let res = execute_retention(
                                &target_only,
                                settings.version_retention_count,
                                settings.include_global_in_retention,
                                paths,
                            );
                            if res.removed_versions_count > 0 {
                                self.push_log(
                                    app,
                                    &task.id,
                                    "system",
                                    format!(
                                        "Auto retention cleanup: removed {} old version(s), freed {} bytes.",
                                        res.removed_versions_count, res.freed_bytes
                                    ),
                                );
                            }
                        }
                    }

                    self.finish_task(app, &task.id, TaskStatus::Success, code, None, paths);
                } else {
                    self.finish_task(
                        app,
                        &task.id,
                        TaskStatus::Failed,
                        code,
                        Some(format!("Process exited with code {}", code.unwrap_or(-1))),
                        paths,
                    );
                }
            }
            Err(e) => {
                self.finish_task(
                    app,
                    &task.id,
                    TaskStatus::Failed,
                    None,
                    Some(format!("Process wait error: {e}")),
                    paths,
                );
            }
        }

        let _ = app.emit("catalog:invalidate", ());
    }

    fn finish_task(
        &self,
        app: &AppHandle,
        task_id: &str,
        status: TaskStatus,
        exit_code: Option<i32>,
        error_message: Option<String>,
        paths: &PortablePaths,
    ) {
        let updated = {
            let mut guard = self.tasks.lock().unwrap();
            if let Some(t) = guard.iter_mut().find(|x| x.id == task_id) {
                t.status = status;
                t.finished_at = Some(Utc::now().to_rfc3339());
                t.exit_code = exit_code;
                t.error_message = error_message.clone();
                Some(t.clone())
            } else {
                None
            }
        };

        append_operation_log(
            paths,
            &format!(
                "FINISH [{task_id}] status={status:?} code={exit_code:?} err={error_message:?}"
            ),
        );

        if let Some(t) = updated {
            let _ = app.emit("task:updated", &t);
        }
    }
}

fn push_log_static(
    tasks: &Arc<Mutex<Vec<QueueTask>>>,
    app: &AppHandle,
    task_id: &str,
    stream: &str,
    text: String,
) {
    let line = LogLine {
        stream: stream.to_string(),
        text,
        timestamp: Utc::now().to_rfc3339(),
    };
    if let Ok(mut guard) = tasks.lock() {
        if let Some(t) = guard.iter_mut().find(|x| x.id == task_id) {
            if t.logs.len() >= MAX_LOG_LINES_PER_TASK {
                let drop_n = t.logs.len() - MAX_LOG_LINES_PER_TASK + 1;
                t.logs.drain(0..drop_n);
            }
            t.logs.push(line.clone());
        }
    }
    let _ = app.emit(
        "task:log",
        TaskLogEvent {
            task_id: task_id.to_string(),
            line,
        },
    );
}

fn build_queue_task(req: &EnqueueTaskRequest, env: &ScoopEnv) -> QueueTask {
    let args = build_scoop_args(req);
    let (title, command_preview) = match req.kind {
        TaskKind::BucketUpdate => {
            let bucket_dir = env.buckets_path.join(&req.target);
            if bucket_dir.join(".git").exists() {
                (
                    format!("更新存储桶 {}", req.target),
                    format!("git -C \"{}\" pull", bucket_dir.display()),
                )
            } else {
                (
                    format!("更新存储桶 {}", req.target),
                    "scoop update".to_string(),
                )
            }
        }
        TaskKind::Install => (
            format!(
                "安装 {}{}",
                req.target,
                if req.is_global { " (全局)" } else { "" }
            ),
            format!("scoop {}", args.join(" ")),
        ),
        TaskKind::Update => (
            format!(
                "更新 {}{}",
                req.target,
                if req.is_global { " (全局)" } else { "" }
            ),
            format!("scoop {}", args.join(" ")),
        ),
        TaskKind::Uninstall => (
            format!(
                "卸载 {}{}",
                req.target,
                if req.is_global { " (全局)" } else { "" }
            ),
            format!("scoop {}", args.join(" ")),
        ),
        TaskKind::SwitchVersion => (
            format!(
                "切换 {} -> {}",
                req.target,
                req.version.as_deref().unwrap_or("current")
            ),
            format!("scoop {}", args.join(" ")),
        ),
        TaskKind::Hold => (
            format!("锁定版本 {}", req.target),
            format!("scoop {}", args.join(" ")),
        ),
        TaskKind::Unhold => (
            format!("解除锁定 {}", req.target),
            format!("scoop {}", args.join(" ")),
        ),
        TaskKind::BucketAdd => (
            format!("添加存储桶 {}", req.target),
            format!("scoop {}", args.join(" ")),
        ),
        TaskKind::BucketRemove => (
            format!("移除存储桶 {}", req.target),
            format!("scoop {}", args.join(" ")),
        ),
        TaskKind::BucketUpdateAll | TaskKind::ScoopUpdate => (
            "更新 Scoop 与所有存储桶".to_string(),
            "scoop update".to_string(),
        ),
    };

    QueueTask {
        id: Uuid::new_v4().to_string(),
        kind: req.kind,
        title,
        target: req.target.clone(),
        bucket: req.bucket.clone(),
        version: req.version.clone(),
        url: req.url.clone(),
        is_global: req.is_global,
        command_preview,
        status: TaskStatus::Pending,
        created_at: Utc::now().to_rfc3339(),
        started_at: None,
        finished_at: None,
        exit_code: None,
        error_message: None,
        logs: Vec::new(),
    }
}

fn build_scoop_args(req: &EnqueueTaskRequest) -> Vec<String> {
    let mut args = Vec::new();
    match req.kind {
        TaskKind::Install => {
            args.push("install".to_string());
            let mut spec = match &req.bucket {
                Some(b) if !b.is_empty() => format!("{b}/{}", req.target),
                _ => req.target.clone(),
            };
            if let Some(ref v) = req.version {
                if !v.is_empty() {
                    spec = format!("{spec}@{v}");
                }
            }
            args.push(spec);
            if req.is_global {
                args.push("-g".to_string());
            }
        }
        TaskKind::Update => {
            args.push("update".to_string());
            args.push(req.target.clone());
            if req.is_global {
                args.push("-g".to_string());
            }
        }
        TaskKind::Uninstall => {
            args.push("uninstall".to_string());
            args.push(req.target.clone());
            if req.is_global {
                args.push("-g".to_string());
            }
        }
        TaskKind::SwitchVersion => {
            args.push("reset".to_string());
            let spec = match &req.version {
                Some(v) if !v.is_empty() => format!("{}@{v}", req.target),
                _ => req.target.clone(),
            };
            args.push(spec);
        }
        TaskKind::Hold => {
            args.push("hold".to_string());
            args.push(req.target.clone());
            if req.is_global {
                args.push("-g".to_string());
            }
        }
        TaskKind::Unhold => {
            args.push("unhold".to_string());
            args.push(req.target.clone());
            if req.is_global {
                args.push("-g".to_string());
            }
        }
        TaskKind::BucketAdd => {
            args.push("bucket".to_string());
            args.push("add".to_string());
            args.push(req.target.clone());
            if let Some(ref url) = req.url {
                if !url.trim().is_empty() {
                    args.push(url.trim().to_string());
                }
            }
        }
        TaskKind::BucketRemove => {
            args.push("bucket".to_string());
            args.push("rm".to_string());
            args.push(req.target.clone());
        }
        TaskKind::BucketUpdate | TaskKind::BucketUpdateAll | TaskKind::ScoopUpdate => {
            args.push("update".to_string());
        }
    }
    args
}

fn spawn_task_command(
    task: &QueueTask,
    env: &ScoopEnv,
    settings: &AppSettings,
) -> Result<Child, String> {
    if task.kind == TaskKind::BucketUpdate {
        let bucket_dir = env.buckets_path.join(&task.target);
        if bucket_dir.join(".git").exists() {
            let mut cmd = Command::new("git");
            cmd.arg("-C")
                .arg(&bucket_dir)
                .arg("pull")
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            #[cfg(windows)]
            cmd.creation_flags(CREATE_NO_WINDOW);
            return cmd
                .spawn()
                .map_err(|e| format!("Failed to spawn git pull: {e}"));
        }
    }

    let scoop_ps1 = env
        .scoop_ps1
        .as_ref()
        .ok_or_else(|| "未检测到本机 Scoop (scoop.ps1)，请先检查 Scoop 环境配置".to_string())?;

    let req = EnqueueTaskRequest {
        kind: task.kind,
        target: task.target.clone(),
        bucket: task.bucket.clone(),
        version: task.version.clone(),
        url: task.url.clone(),
        is_global: task.is_global,
    };
    let args = build_scoop_args(&req);
    let quoted_args: Vec<String> = args.iter().map(|a| ps_quote(a)).collect();
    let scoop_call = format!(
        "& {} {}",
        ps_quote(&scoop_ps1.to_string_lossy()),
        quoted_args.join(" ")
    );

    let full_ps = format!(
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; {scoop_call}"
    );

    let mut cmd = if task.is_global
        && settings.use_sudo_for_global
        && env.sudo_installed
        && !matches!(task.kind, TaskKind::SwitchVersion)
    {
        let mut c = Command::new("sudo");
        c.arg(&env.shell_exe)
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                &full_ps,
            ]);
        c
    } else {
        let mut c = Command::new(&env.shell_exe);
        c.args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &full_ps,
        ]);
        c
    };

    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    cmd.spawn()
        .map_err(|e| format!("Failed to spawn PowerShell ({}): {e}", env.shell_exe.display()))
}

fn ps_quote(input: &str) -> String {
    format!("'{}'", input.replace('\'', "''"))
}

fn kill_process_tree(pid: u32) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = StdCommand::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }
    #[cfg(not(windows))]
    {
        let _ = StdCommand::new("kill")
            .args(["-9", &pid.to_string()])
            .status();
    }
}
