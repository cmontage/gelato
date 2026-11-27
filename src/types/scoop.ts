export type ThemeMode = "system" | "light" | "dark";
export type ViewMode = "grid" | "list";
export type NavTab = "explore" | "installed" | "buckets" | "toolbox";

export interface ScoopEnv {
  detected: boolean;
  configPath: string;
  rootPath: string;
  globalPath: string | null;
  cachePath: string;
  bucketsPath: string;
  scoopPs1: string | null;
  shellExe: string;
  scoopVersion: string | null;
  aria2Installed: boolean;
  sudoInstalled: boolean;
  scoopRepo: string | null;
  scoopBranch: string | null;
}

export interface AppSettings {
  theme: ThemeMode;
  versionRetentionCount: number;
  autoCleanupAfterUpdate: boolean;
  includeGlobalInRetention: boolean;
  useSudoForGlobal: boolean;
  viewMode: ViewMode;
}

export interface PortableDataInfo {
  dataDir: string;
  settingsFile: string;
  webviewDir: string;
  logsDir: string;
  cacheDir: string;
  totalBytes: number;
}

export interface BucketInfo {
  name: string;
  path: string;
  source: string | null;
  manifestCount: number;
  categories: string[];
  lastUpdated: string | null;
}

export interface KnownBucket {
  name: string;
  url: string;
  installed: boolean;
}

export interface ScoopAria2Config {
  enabled: boolean;
  warningEnabled: boolean;
  split: number;
  maxConnectionPerServer: number;
  minSplitSize: string;
  aria2Installed: boolean;
}

export interface VersionEntry {
  version: string;
  path: string;
  isCurrent: boolean;
  modifiedAt: string | null;
  sizeBytes: number;
}

export interface InstalledAppInfo {
  name: string;
  currentVersion: string;
  installedVersions: VersionEntry[];
  bucket: string | null;
  architecture: string | null;
  isGlobal: boolean;
  isHeld: boolean;
  isScoopCore: boolean;
  latestVersion: string | null;
  hasUpdate: boolean;
  description: string;
  homepage: string | null;
  license: string | null;
  installDir: string;
}

export interface PackageSummary {
  id: string;
  name: string;
  bucket: string;
  category: string | null;
  version: string;
  description: string;
  homepage: string | null;
  license: string | null;
  manifestPath: string;
  installed: boolean;
  installedVersion: string | null;
  installedGlobal: boolean;
  hasUpdate: boolean;
  isHeld: boolean;
}

export interface PackageDetail {
  id: string;
  name: string;
  bucket: string;
  category: string | null;
  version: string;
  description: string;
  homepage: string | null;
  license: string | null;
  licenseUrl: string | null;
  manifestPath: string;
  architectures: string[];
  depends: string[];
  suggest: Record<string, string[]>;
  bins: string[];
  shortcuts: string[];
  persist: string[];
  notes: string[];
  rawJson: string;
  installedInfo: InstalledAppInfo | null;
}

export interface CacheEntry {
  filename: string;
  appName: string;
  version: string;
  hash: string;
  sizeBytes: number;
  modifiedAt: string | null;
  isDownloadTemp: boolean;
  isOutdated: boolean;
}

export interface CacheSummary {
  cachePath: string;
  totalFiles: number;
  totalBytes: number;
  outdatedFiles: number;
  outdatedBytes: number;
  entries: CacheEntry[];
}

export interface ClearCacheResult {
  deletedCount: number;
  freedBytes: number;
  errors: string[];
}

export interface RetentionPreviewItem {
  appName: string;
  isGlobal: boolean;
  currentVersion: string;
  keptVersions: string[];
  removeVersions: VersionEntry[];
  reclaimBytes: number;
}

export interface RetentionPreview {
  keepCount: number;
  includeGlobal: boolean;
  affectedApps: number;
  totalVersionsToRemove: number;
  totalReclaimBytes: number;
  items: RetentionPreviewItem[];
}

export interface RetentionExecuteResult {
  removedVersionsCount: number;
  freedBytes: number;
  errors: string[];
  updatedApps: string[];
}

export type TaskKind =
  | "install"
  | "update"
  | "uninstall"
  | "switchVersion"
  | "hold"
  | "unhold"
  | "bucketAdd"
  | "bucketRemove"
  | "bucketUpdate"
  | "bucketUpdateAll"
  | "scoopUpdate";

export type TaskStatus = "pending" | "running" | "success" | "failed" | "cancelled";

export interface LogLine {
  stream: string;
  text: string;
  timestamp: string;
}

export interface QueueTask {
  id: string;
  kind: TaskKind;
  title: string;
  target: string;
  bucket: string | null;
  version: string | null;
  url: string | null;
  isGlobal: boolean;
  commandPreview: string;
  status: TaskStatus;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  exitCode: number | null;
  errorMessage: string | null;
  logs: LogLine[];
}

export interface EnqueueTaskRequest {
  kind: TaskKind;
  target: string;
  bucket?: string | null;
  version?: string | null;
  url?: string | null;
  isGlobal?: boolean;
}

export interface TaskLogEvent {
  taskId: string;
  line: LogLine;
}

export interface CatalogSnapshot {
  packages: PackageSummary[];
  installed: InstalledAppInfo[];
  buckets: BucketInfo[];
}

export interface BootstrapData {
  env: ScoopEnv;
  settings: AppSettings;
  portableInfo: PortableDataInfo;
  buckets: BucketInfo[];
  knownBuckets: KnownBucket[];
  aria2: ScoopAria2Config;
  catalogCount: number;
  installedCount: number;
  updatableCount: number;
}
