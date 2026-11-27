import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
  AppSettings,
  BootstrapData,
  CacheSummary,
  CatalogSnapshot,
  ClearCacheResult,
  EnqueueTaskRequest,
  KnownBucket,
  PackageDetail,
  PortableDataInfo,
  QueueTask,
  RetentionExecuteResult,
  RetentionPreview,
  ScoopAria2Config,
  TaskLogEvent,
} from "@/types/scoop";

export const api = {
  getBootstrapData: () => invoke<BootstrapData>("get_bootstrap_data"),
  getCatalogSnapshot: (forceRefresh = false) =>
    invoke<CatalogSnapshot>("get_catalog_snapshot", { forceRefresh }),
  getPackageDetail: (bucket: string, name: string, category?: string | null) =>
    invoke<PackageDetail>("get_package_detail", {
      bucket,
      name,
      category: category ?? null,
    }),
  getSettings: () => invoke<AppSettings>("get_settings"),
  saveSettings: (settings: AppSettings) =>
    invoke<AppSettings>("save_settings", { settings }),
  getAria2Config: () => invoke<ScoopAria2Config>("get_aria2_config"),
  updateAria2Config: (config: ScoopAria2Config) =>
    invoke<ScoopAria2Config>("update_aria2_config", { config }),
  getCacheSummary: () => invoke<CacheSummary>("get_cache_summary"),
  clearCache: (mode: "all" | "outdated" | "selected", filenames?: string[]) =>
    invoke<ClearCacheResult>("clear_cache", {
      mode,
      filenames: filenames ?? null,
    }),
  previewRetention: (keepCount: number, includeGlobal: boolean) =>
    invoke<RetentionPreview>("preview_retention", { keepCount, includeGlobal }),
  executeRetention: (keepCount: number, includeGlobal: boolean) =>
    invoke<RetentionExecuteResult>("execute_retention", { keepCount, includeGlobal }),
  getTaskQueue: () => invoke<QueueTask[]>("get_task_queue"),
  enqueueTasks: (requests: EnqueueTaskRequest[]) =>
    invoke<QueueTask[]>("enqueue_tasks", { requests }),
  cancelTask: (taskId: string) => invoke<void>("cancel_task", { taskId }),
  retryTask: (taskId: string) => invoke<QueueTask>("retry_task", { taskId }),
  clearFinishedTasks: () => invoke<QueueTask[]>("clear_finished_tasks"),
  getKnownBuckets: () => invoke<KnownBucket[]>("get_known_buckets"),
  getPortableDataInfo: () => invoke<PortableDataInfo>("get_portable_data_info"),
  openPathInExplorer: (path: string) =>
    invoke<void>("open_path_in_explorer", { path }),
  openExternalUrl: (url: string) => openUrl(url),
};

export function subscribeTaskEvents(handlers: {
  onTaskUpdated: (task: QueueTask) => void;
  onTaskLog: (event: TaskLogEvent) => void;
  onCatalogInvalidate: () => void;
}): Promise<UnlistenFn[]> {
  return Promise.all([
    listen<QueueTask>("task:updated", (e) => handlers.onTaskUpdated(e.payload)),
    listen<TaskLogEvent>("task:log", (e) => handlers.onTaskLog(e.payload)),
    listen("catalog:invalidate", () => handlers.onCatalogInvalidate()),
  ]);
}
