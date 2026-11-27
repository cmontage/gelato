import { create } from "zustand";
import { api } from "@/lib/tauri";
import { applyTheme } from "@/lib/theme";
import type {
  AppSettings,
  BucketInfo,
  EnqueueTaskRequest,
  InstalledAppInfo,
  KnownBucket,
  NavTab,
  PackageSummary,
  PortableDataInfo,
  QueueTask,
  ScoopAria2Config,
  ScoopEnv,
  TaskLogEvent,
} from "@/types/scoop";

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: "info" | "success" | "warning" | "error";
}

export interface PackageSelectionRef {
  bucket: string;
  name: string;
  category?: string | null;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  versionRetentionCount: 2,
  autoCleanupAfterUpdate: false,
  includeGlobalInRetention: false,
  useSudoForGlobal: false,
  viewMode: "grid",
};

interface AppStoreState {
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  env: ScoopEnv | null;
  settings: AppSettings;
  portableInfo: PortableDataInfo | null;
  aria2: ScoopAria2Config | null;
  buckets: BucketInfo[];
  knownBuckets: KnownBucket[];
  packages: PackageSummary[];
  installed: InstalledAppInfo[];

  activeTab: NavTab;
  selectedPackage: PackageSelectionRef | null;
  tasks: QueueTask[];
  queueDrawerOpen: boolean;
  selectedTaskId: string | null;
  commandPaletteOpen: boolean;

  searchQuery: string;
  selectedBucket: string;
  selectedCategory: string;
  exploreFilter: "all" | "installed" | "updatable";
  toasts: ToastMessage[];

  init: () => Promise<void>;
  refreshCatalog: (force?: boolean) => Promise<void>;
  refreshAria2: () => Promise<void>;
  refreshPortableInfo: () => Promise<void>;
  setActiveTab: (tab: NavTab) => void;
  setSelectedPackage: (pkg: PackageSelectionRef | null) => void;
  setQueueDrawerOpen: (open: boolean) => void;
  setSelectedTaskId: (id: string | null) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setSearchQuery: (q: string) => void;
  setSelectedBucket: (b: string) => void;
  setSelectedCategory: (c: string) => void;
  setExploreFilter: (f: "all" | "installed" | "updatable") => void;

  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  updateAria2: (next: ScoopAria2Config) => Promise<void>;
  enqueue: (requests: EnqueueTaskRequest[], openDrawer?: boolean) => Promise<void>;
  cancelTask: (taskId: string) => Promise<void>;
  retryTask: (taskId: string) => Promise<void>;
  clearFinishedTasks: () => Promise<void>;

  handleTaskUpdated: (task: QueueTask) => void;
  handleTaskLog: (event: TaskLogEvent) => void;

  addToast: (title: string, tone?: ToastMessage["tone"], description?: string) => void;
  dismissToast: (id: string) => void;
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  loading: true,
  refreshing: false,
  error: null,
  env: null,
  settings: DEFAULT_SETTINGS,
  portableInfo: null,
  aria2: null,
  buckets: [],
  knownBuckets: [],
  packages: [],
  installed: [],

  activeTab: "explore",
  selectedPackage: null,
  tasks: [],
  queueDrawerOpen: false,
  selectedTaskId: null,
  commandPaletteOpen: false,

  searchQuery: "",
  selectedBucket: "all",
  selectedCategory: "all",
  exploreFilter: "all",
  toasts: [],

  init: async () => {
    set({ loading: true, error: null });
    try {
      const [boot, snapshot, queue] = await Promise.all([
        api.getBootstrapData(),
        api.getCatalogSnapshot(false),
        api.getTaskQueue(),
      ]);
      await applyTheme(boot.settings.theme);
      set({
        env: boot.env,
        settings: boot.settings,
        portableInfo: boot.portableInfo,
        aria2: boot.aria2,
        buckets: snapshot.buckets,
        knownBuckets: boot.knownBuckets,
        packages: snapshot.packages,
        installed: snapshot.installed,
        tasks: queue,
        loading: false,
      });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  refreshCatalog: async (force = true) => {
    set({ refreshing: true });
    try {
      const [snapshot, knownBuckets, portableInfo] = await Promise.all([
        api.getCatalogSnapshot(force),
        api.getKnownBuckets(),
        api.getPortableDataInfo(),
      ]);
      set({
        buckets: snapshot.buckets,
        packages: snapshot.packages,
        installed: snapshot.installed,
        knownBuckets,
        portableInfo,
        refreshing: false,
      });
    } catch (err) {
      set({ refreshing: false });
      get().addToast("刷新目录失败", "error", err instanceof Error ? err.message : String(err));
    }
  },

  refreshAria2: async () => {
    try {
      const aria2 = await api.getAria2Config();
      set({ aria2 });
    } catch (err) {
      get().addToast("读取 Aria2 配置失败", "error", String(err));
    }
  },

  refreshPortableInfo: async () => {
    try {
      const portableInfo = await api.getPortableDataInfo();
      set({ portableInfo });
    } catch {
      // ignore
    }
  },

  setActiveTab: (activeTab) => set({ activeTab }),
  setSelectedPackage: (selectedPackage) => set({ selectedPackage }),
  setQueueDrawerOpen: (queueDrawerOpen) => set({ queueDrawerOpen }),
  setSelectedTaskId: (selectedTaskId) => set({ selectedTaskId }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSelectedBucket: (selectedBucket) =>
    set({ selectedBucket, selectedCategory: "all" }),
  setSelectedCategory: (selectedCategory) => set({ selectedCategory }),
  setExploreFilter: (exploreFilter) => set({ exploreFilter }),

  updateSettings: async (partial) => {
    const prev = get().settings;
    const next = { ...prev, ...partial };
    set({ settings: next });
    if (partial.theme && partial.theme !== prev.theme) {
      await applyTheme(partial.theme);
    }
    try {
      const saved = await api.saveSettings(next);
      set({ settings: saved });
      void get().refreshPortableInfo();
    } catch (err) {
      set({ settings: prev });
      get().addToast("保存设置失败", "error", String(err));
    }
  },

  updateAria2: async (next) => {
    try {
      const saved = await api.updateAria2Config(next);
      set({ aria2: saved });
      get().addToast(
        saved.enabled ? "已开启 Aria2 多线程下载" : "已关闭 Aria2 多线程下载",
        "success",
        "已写入 Scoop config.json"
      );
    } catch (err) {
      get().addToast("写入 Scoop config.json 失败", "error", String(err));
    }
  },

  enqueue: async (requests, openDrawer = false) => {
    if (requests.length === 0) return;
    try {
      const added = await api.enqueueTasks(requests);
      set((state) => {
        const merged = [...state.tasks];
        for (const item of added) {
          if (!merged.some((t) => t.id === item.id)) {
            merged.push(item);
          }
        }
        return {
          tasks: merged,
          selectedTaskId: added[0]?.id ?? state.selectedTaskId,
          queueDrawerOpen: openDrawer ? true : state.queueDrawerOpen,
        };
      });
      get().addToast(
        added.length === 1 ? `已加入队列: ${added[0].title}` : `已批量加入 ${added.length} 项任务`,
        "info",
        "点击右上角队列胶囊可查看实时终端输出"
      );
    } catch (err) {
      get().addToast("任务入队失败", "error", String(err));
    }
  },

  cancelTask: async (taskId) => {
    try {
      await api.cancelTask(taskId);
    } catch (err) {
      get().addToast("取消任务失败", "error", String(err));
    }
  },

  retryTask: async (taskId) => {
    try {
      const retried = await api.retryTask(taskId);
      set({ selectedTaskId: retried.id });
    } catch (err) {
      get().addToast("重试任务失败", "error", String(err));
    }
  },

  clearFinishedTasks: async () => {
    try {
      const remaining = await api.clearFinishedTasks();
      set((state) => ({
        tasks: remaining,
        selectedTaskId:
          remaining.find((t) => t.id === state.selectedTaskId)?.id ?? remaining[0]?.id ?? null,
      }));
    } catch (err) {
      get().addToast("清理任务列表失败", "error", String(err));
    }
  },

  handleTaskUpdated: (task) => {
    set((state) => {
      const idx = state.tasks.findIndex((t) => t.id === task.id);
      if (idx === -1) {
        return { tasks: [...state.tasks, task] };
      }
      const next = [...state.tasks];
      // Preserve streamed logs if updated payload has fewer logs due to timing
      const existingLogs = next[idx].logs;
      next[idx] = {
        ...task,
        logs: task.logs.length >= existingLogs.length ? task.logs : existingLogs,
      };
      return { tasks: next };
    });
  },

  handleTaskLog: (event) => {
    set((state) => {
      const idx = state.tasks.findIndex((t) => t.id === event.taskId);
      if (idx === -1) return state;
      const next = [...state.tasks];
      const currentLogs = next[idx].logs;
      const updatedLogs =
        currentLogs.length >= 2000
          ? [...currentLogs.slice(currentLogs.length - 1999), event.line]
          : [...currentLogs, event.line];
      next[idx] = { ...next[idx], logs: updatedLogs };
      return { tasks: next };
    });
  },

  addToast: (title, tone = "info", description) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, title, tone, description }],
    }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 3600);
  },

  dismissToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },
}));
