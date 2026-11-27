import { useEffect, useState } from "react";
import {
  Check,
  Database,
  Download,
  FolderOpen,
  HardDrive,
  Layers,
  Moon,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sun,
  Monitor,
  Trash2,
  Zap,
} from "lucide-react";
import { api } from "@/lib/tauri";
import { cn, formatBytes } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import type {
  CacheSummary,
  RetentionPreview,
  ScoopAria2Config,
  ThemeMode,
} from "@/types/scoop";

const RETENTION_PRESETS = [
  { value: 1, label: "仅留当前 (1)" },
  { value: 2, label: "保留 2 个" },
  { value: 3, label: "保留 3 个" },
  { value: 5, label: "保留 5 个" },
  { value: 0, label: "不限制" },
];

export function ToolboxView() {
  const env = useAppStore((s) => s.env);
  const settings = useAppStore((s) => s.settings);
  const portableInfo = useAppStore((s) => s.portableInfo);
  const aria2 = useAppStore((s) => s.aria2);

  const updateSettings = useAppStore((s) => s.updateSettings);
  const updateAria2 = useAppStore((s) => s.updateAria2);
  const refreshCatalog = useAppStore((s) => s.refreshCatalog);
  const refreshAria2 = useAppStore((s) => s.refreshAria2);
  const enqueue = useAppStore((s) => s.enqueue);
  const addToast = useAppStore((s) => s.addToast);

  // Cache cleaner state
  const [cacheSummary, setCacheSummary] = useState<CacheSummary | null>(null);
  const [cacheLoading, setCacheLoading] = useState(false);
  const [showCacheFiles, setShowCacheFiles] = useState(false);
  const [selectedCacheFiles, setSelectedCacheFiles] = useState<Set<string>>(new Set());
  const [confirmClearAllCache, setConfirmClearAllCache] = useState(false);

  // Retention planner state
  const [retentionPreview, setRetentionPreview] = useState<RetentionPreview | null>(null);
  const [retentionLoading, setRetentionLoading] = useState(false);
  const [confirmExecuteRetention, setConfirmExecuteRetention] = useState(false);

  // Aria2 local draft state
  const [ariaDraft, setAriaDraft] = useState<ScoopAria2Config | null>(aria2);

  useEffect(() => {
    setAriaDraft(aria2);
  }, [aria2]);

  const loadCache = async () => {
    setCacheLoading(true);
    try {
      const res = await api.getCacheSummary();
      setCacheSummary(res);
      setSelectedCacheFiles(new Set());
    } catch (err) {
      addToast("扫描缓存失败", "error", String(err));
    } finally {
      setCacheLoading(false);
    }
  };

  const loadRetentionPreview = async (
    keepCount = settings.versionRetentionCount,
    includeGlobal = settings.includeGlobalInRetention
  ) => {
    setRetentionLoading(true);
    try {
      const res = await api.previewRetention(keepCount, includeGlobal);
      setRetentionPreview(res);
    } catch (err) {
      addToast("预览版本清理失败", "error", String(err));
    } finally {
      setRetentionLoading(false);
    }
  };

  useEffect(() => {
    void loadCache();
    void loadRetentionPreview(
      settings.versionRetentionCount,
      settings.includeGlobalInRetention
    );
  }, []);

  const handleClearCache = async (mode: "all" | "outdated" | "selected") => {
    try {
      const filenames =
        mode === "selected" ? Array.from(selectedCacheFiles) : undefined;
      const res = await api.clearCache(mode, filenames);
      setConfirmClearAllCache(false);
      addToast(
        `已清理 ${res.deletedCount} 个缓存文件，释放 ${formatBytes(res.freedBytes)}`,
        res.errors.length > 0 ? "warning" : "success",
        res.errors[0]
      );
      await loadCache();
    } catch (err) {
      addToast("清理缓存失败", "error", String(err));
    }
  };

  const handleRetentionCountChange = async (nextCount: number) => {
    const safeCount = Math.max(0, Math.min(99, nextCount));
    await updateSettings({ versionRetentionCount: safeCount });
    await loadRetentionPreview(safeCount, settings.includeGlobalInRetention);
  };

  const handleIncludeGlobalToggle = async () => {
    const next = !settings.includeGlobalInRetention;
    await updateSettings({ includeGlobalInRetention: next });
    await loadRetentionPreview(settings.versionRetentionCount, next);
  };

  const handleExecuteRetention = async () => {
    try {
      const res = await api.executeRetention(
        settings.versionRetentionCount,
        settings.includeGlobalInRetention
      );
      setConfirmExecuteRetention(false);
      addToast(
        `版本清理完成：移除 ${res.removedVersionsCount} 个旧版本，释放 ${formatBytes(res.freedBytes)}`,
        res.errors.length > 0 ? "warning" : "success",
        res.errors[0]
      );
      await Promise.all([refreshCatalog(true), loadRetentionPreview()]);
    } catch (err) {
      addToast("执行版本清理失败", "error", String(err));
    }
  };

  const handleToggleAria2Enabled = async () => {
    if (!ariaDraft) return;
    const next = { ...ariaDraft, enabled: !ariaDraft.enabled };
    setAriaDraft(next);
    await updateAria2(next);
  };

  const handleSaveAria2Details = async () => {
    if (!ariaDraft) return;
    await updateAria2(ariaDraft);
  };

  const toggleCacheSelection = (filename: string) => {
    setSelectedCacheFiles((prev) => {
      const next = new Set(prev);
      if (next.has(filename)) next.delete(filename);
      else next.add(filename);
      return next;
    });
  };

  return (
    <div className="h-full overflow-y-auto px-5 py-5">
      <div className="mx-auto max-w-[1040px] space-y-5 pb-8">
        {/* Card 1: Cache Cleaner */}
        <section className="bazaar-card rounded-[24px] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <HardDrive className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  下载缓存清理
                </h2>
                <p className="selectable mt-0.5 text-xs text-[var(--text-secondary)]">
                  缓存目录: {cacheSummary?.cachePath ?? env?.cachePath ?? "未检测到"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadCache()}
                disabled={cacheLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", cacheLoading && "animate-spin")} />
                <span>重新扫描</span>
              </button>
              {env?.cachePath && (
                <button
                  type="button"
                  onClick={() => void api.openPathInExplorer(env.cachePath)}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>打开目录</span>
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatTile
              label="缓存文件总数"
              value={`${cacheSummary?.totalFiles ?? 0} 个`}
              sub={formatBytes(cacheSummary?.totalBytes ?? 0)}
            />
            <StatTile
              label="过期 / 残留文件"
              value={`${cacheSummary?.outdatedFiles ?? 0} 个`}
              sub={`可释放 ${formatBytes(cacheSummary?.outdatedBytes ?? 0)}`}
              highlight={(cacheSummary?.outdatedBytes ?? 0) > 0}
            />
            <div
              className="flex flex-col justify-center gap-2 rounded-2xl border p-3.5"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <button
                type="button"
                disabled={(cacheSummary?.outdatedFiles ?? 0) === 0}
                onClick={() => void handleClearCache("outdated")}
                className="w-full rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:bg-[var(--accent-hover)] disabled:opacity-45"
              >
                清理过期与 .download 残留
              </button>

              {confirmClearAllCache ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleClearCache("all")}
                    className="flex-1 rounded-xl bg-[var(--danger)] px-2.5 py-1.5 text-xs font-semibold text-white"
                  >
                    确认清空全部
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAllCache(false)}
                    className="rounded-xl border px-2.5 py-1.5 text-xs text-[var(--text-secondary)]"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={(cacheSummary?.totalFiles ?? 0) === 0}
                  onClick={() => setConfirmClearAllCache(true)}
                  className="w-full rounded-xl border px-3 py-1.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-45"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  一键清空全部缓存
                </button>
              )}
            </div>
          </div>

          {cacheSummary && cacheSummary.entries.length > 0 && (
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowCacheFiles((v) => !v)}
                  className="text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  {showCacheFiles
                    ? "收起缓存文件明细"
                    : `查看 ${cacheSummary.entries.length} 个缓存文件明细`}
                </button>
                {showCacheFiles && selectedCacheFiles.size > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleClearCache("selected")}
                    className="inline-flex items-center gap-1 rounded-xl bg-[var(--danger)] px-3 py-1 text-xs font-semibold text-white"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>删除已选 ({selectedCacheFiles.size})</span>
                  </button>
                )}
              </div>

              {showCacheFiles && (
                <div
                  className="mt-2.5 max-h-[260px] divide-y overflow-y-auto rounded-2xl border"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  {cacheSummary.entries.map((entry) => {
                    const checked = selectedCacheFiles.has(entry.filename);
                    return (
                      <div
                        key={entry.filename}
                        onClick={() => toggleCacheSelection(entry.filename)}
                        className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-xs hover:bg-[var(--bg-subtle)]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn(
                              "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                              checked
                                ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                                : "border-[var(--border-strong)]"
                            )}
                          >
                            {checked && <Check className="h-3 w-3" />}
                          </span>
                          <span className="selectable truncate font-mono text-[11.5px] text-[var(--text-primary)]">
                            {entry.filename}
                          </span>
                          {entry.isDownloadTemp ? (
                            <span className="shrink-0 rounded-full bg-[var(--danger-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--danger)]">
                              未完成残留
                            </span>
                          ) : entry.isOutdated ? (
                            <span className="shrink-0 rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--warning)]">
                              旧版本
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-[var(--success-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--success)]">
                              当前匹配
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                          {formatBytes(entry.sizeBytes)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Card 2: Version Retention Policy */}
        <section className="bazaar-card rounded-[24px] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-600 dark:text-violet-300">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  版本留存数量策略
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  每个应用最多保留最新 N 个本地版本（始终保留 <code className="rounded bg-[var(--bg-subtle)] px-1">current</code>），清理前自动安全解绑 Junction，绝不触碰 <code className="rounded bg-[var(--bg-subtle)] px-1">persist</code> 数据
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {/* Presets + Custom Input */}
            <div className="flex flex-wrap items-center gap-2">
              {RETENTION_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => void handleRetentionCountChange(preset.value)}
                  className={cn(
                    "rounded-xl px-3.5 py-2 text-xs font-medium transition-colors",
                    settings.versionRetentionCount === preset.value
                      ? "bg-[var(--accent)] text-white shadow-xs"
                      : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {preset.label}
                </button>
              ))}
              <div className="ml-1 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <span>自定义:</span>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={settings.versionRetentionCount}
                  onChange={(e) =>
                    void handleRetentionCountChange(
                      Number.parseInt(e.target.value || "0", 10)
                    )
                  }
                  className="w-16 rounded-xl border px-2.5 py-1.5 text-center text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                  }}
                />
              </div>
            </div>

            {/* Policy Switches */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ToggleRow
                title="更新完成后自动按策略清理旧版本"
                description="通过 Gelato 队列更新应用成功时自动修剪超出数量的旧版本"
                checked={settings.autoCleanupAfterUpdate}
                onChange={() =>
                  void updateSettings({
                    autoCleanupAfterUpdate: !settings.autoCleanupAfterUpdate,
                  })
                }
              />
              <ToggleRow
                title="包含全局应用 (Scoop Global)"
                description="全局应用位于系统/全局目录，若权限不足请以管理员运行 Gelato"
                checked={settings.includeGlobalInRetention}
                onChange={() => void handleIncludeGlobalToggle()}
              />
            </div>

            {/* Retention Preview */}
            <div
              className="rounded-2xl border p-4"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {retentionLoading
                      ? "正在计算可清理版本..."
                      : settings.versionRetentionCount === 0
                      ? "当前设置为不限制留存版本数量"
                      : retentionPreview && retentionPreview.totalVersionsToRemove > 0
                      ? `将影响 ${retentionPreview.affectedApps} 个应用，移除 ${retentionPreview.totalVersionsToRemove} 个旧版本，预计释放 ${formatBytes(retentionPreview.totalReclaimBytes)}`
                      : "所有应用版本数量均符合当前留存策略，无需清理"}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadRetentionPreview()}
                    className="rounded-xl border px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    style={{
                      backgroundColor: "var(--bg-card)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    刷新预览
                  </button>
                  {retentionPreview && retentionPreview.totalVersionsToRemove > 0 && (
                    confirmExecuteRetention ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleExecuteRetention()}
                          className="rounded-xl bg-[var(--danger)] px-3.5 py-1.5 text-xs font-semibold text-white"
                        >
                          确认删除旧版本
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmExecuteRetention(false)}
                          className="rounded-xl px-2.5 py-1.5 text-xs text-[var(--text-muted)]"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmExecuteRetention(true)}
                        className="rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                      >
                        立即按策略清理
                      </button>
                    )
                  )}
                </div>
              </div>

              {retentionPreview && retentionPreview.items.length > 0 && (
                <div className="mt-3 max-h-[220px] space-y-2 overflow-y-auto pr-1">
                  {retentionPreview.items.map((item) => (
                    <div
                      key={`${item.isGlobal ? "g" : "l"}-${item.appName}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                      style={{
                        backgroundColor: "var(--bg-card)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {item.appName}
                        </span>
                        {item.isGlobal && (
                          <span className="ml-1.5 rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] text-violet-500">
                            全局
                          </span>
                        )}
                        <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          保留: {item.keptVersions.join(", ")} ·{" "}
                          <span className="text-[var(--danger)]">
                            待删: {item.removeVersions.map((v) => v.version).join(", ")}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] font-medium text-[var(--accent)]">
                        释放 {formatBytes(item.reclaimBytes)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Card 3: Aria2 Download Accelerator */}
        <section className="bazaar-card rounded-[24px] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--success-soft)] text-[var(--success)]">
                <Zap className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Aria2 多线程下载加速
                  </h2>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                      env?.aria2Installed
                        ? "bg-[var(--success-soft)] text-[var(--success)]"
                        : "bg-[var(--warning-soft)] text-[var(--warning)]"
                    )}
                  >
                    {env?.aria2Installed ? "本机已安装 aria2" : "本机未检测到 aria2"}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  直接读写 Scoop 配置文件 <code className="rounded bg-[var(--bg-subtle)] px-1">config.json</code> 中的 <code className="rounded bg-[var(--bg-subtle)] px-1">aria2-enabled</code> 与分片参数
                </p>
              </div>
            </div>

            {!env?.aria2Installed && (
              <button
                type="button"
                onClick={() =>
                  void enqueue([{ kind: "install", target: "aria2" }], true)
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>一键安装 aria2</span>
              </button>
            )}
          </div>

          {ariaDraft && (
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <ToggleRow
                  title="启用 Aria2 下载加速 (aria2-enabled)"
                  description="切换后立即写入 Scoop config.json"
                  checked={ariaDraft.enabled}
                  onChange={() => void handleToggleAria2Enabled()}
                />
                <ToggleRow
                  title="显示 Aria2 警告提示 (aria2-warning-enabled)"
                  description="关闭后 Scoop 下载时不再输出 aria2 提示警告"
                  checked={ariaDraft.warningEnabled}
                  onChange={() => {
                    const next = {
                      ...ariaDraft,
                      warningEnabled: !ariaDraft.warningEnabled,
                    };
                    setAriaDraft(next);
                    void updateAria2(next);
                  }}
                />
              </div>

              <div
                className="flex flex-wrap items-end gap-3 rounded-2xl border p-4"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                    分片数 (aria2-split)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={32}
                    value={ariaDraft.split}
                    onChange={(e) =>
                      setAriaDraft({
                        ...ariaDraft,
                        split: Number.parseInt(e.target.value || "5", 10),
                      })
                    }
                    className="w-28 rounded-xl border px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    style={{
                      backgroundColor: "var(--bg-card)",
                      borderColor: "var(--border-subtle)",
                    }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                    单服务器连接数
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={ariaDraft.maxConnectionPerServer}
                    onChange={(e) =>
                      setAriaDraft({
                        ...ariaDraft,
                        maxConnectionPerServer: Number.parseInt(
                          e.target.value || "5",
                          10
                        ),
                      })
                    }
                    className="w-32 rounded-xl border px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    style={{
                      backgroundColor: "var(--bg-card)",
                      borderColor: "var(--border-subtle)",
                    }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                    最小分片大小
                  </label>
                  <input
                    type="text"
                    value={ariaDraft.minSplitSize}
                    onChange={(e) =>
                      setAriaDraft({ ...ariaDraft, minSplitSize: e.target.value })
                    }
                    className="w-28 rounded-xl border px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    style={{
                      backgroundColor: "var(--bg-card)",
                      borderColor: "var(--border-subtle)",
                    }}
                  />
                </div>

                <div className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void refreshAria2()}
                    className="rounded-xl border px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    style={{
                      backgroundColor: "var(--bg-card)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    重新读取
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveAria2Details()}
                    className="rounded-xl bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                  >
                    保存参数
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Card 4: Appearance, Scoop Environment & Portable Data */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Theme & Scoop Env */}
          <div className="bazaar-card flex flex-col justify-between rounded-[24px] p-5">
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Palette className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    外观主题与 Scoop 环境
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    支持浅色、深色与跟随系统自动切换
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "light", label: "浅色", icon: Sun },
                    { id: "dark", label: "深色", icon: Moon },
                    { id: "system", label: "跟随系统", icon: Monitor },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = settings.theme === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        void updateSettings({ theme: item.id as ThemeMode })
                      }
                      className={cn(
                        "flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-medium transition-colors",
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 space-y-2 border-t pt-4 text-xs">
                <EnvRow label="Scoop 根目录" value={env?.rootPath ?? "-"} />
                <EnvRow label="全局应用目录" value={env?.globalPath ?? "未配置"} />
                <EnvRow label="配置文件" value={env?.configPath ?? "-"} />
                <EnvRow label="PowerShell" value={env?.shellExe ?? "-"} />
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between border-t pt-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={settings.useSudoForGlobal}
                  onChange={() =>
                    void updateSettings({
                      useSudoForGlobal: !settings.useSudoForGlobal,
                    })
                  }
                  className="rounded accent-[var(--accent)]"
                />
                <span>
                  全局操作尝试通过 sudo 提权{env?.sudoInstalled ? "" : " (未检测到 sudo)"}
                </span>
              </label>

              <button
                type="button"
                onClick={() => void refreshCatalog(true)}
                className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <RefreshCw className="h-3 w-3" />
                <span>重新检测</span>
              </button>
            </div>
          </div>

          {/* Portable Data Card */}
          <div className="bazaar-card flex flex-col justify-between rounded-[24px] p-5">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--success-soft)] text-[var(--success)]">
                    <Database className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[var(--text-primary)]">
                      便携数据存储 (零 AppData 写入)
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      配置、日志与 WebView2 运行数据均集中存放在应用目录下的 <code className="rounded bg-[var(--bg-subtle)] px-1">data/</code>
                    </p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Persist 就绪
                </span>
              </div>

              <div className="mt-4 space-y-2 border-t pt-4 text-xs">
                <EnvRow label="数据根目录" value={portableInfo?.dataDir ?? "-"} />
                <EnvRow label="应用配置" value={portableInfo?.settingsFile ?? "-"} />
                <EnvRow label="WebView2 数据" value={portableInfo?.webviewDir ?? "-"} />
                <EnvRow label="操作日志" value={portableInfo?.logsDir ?? "-"} />
                <EnvRow
                  label="当前数据体积"
                  value={formatBytes(portableInfo?.totalBytes ?? 0)}
                />
              </div>

              <div
                className="mt-3 rounded-2xl border p-3"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="mb-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Scoop 清单持久化配置示例 (仓库内已附带 scoop/gelato.json)
                </div>
                <pre className="selectable font-mono text-[11px] text-[var(--text-primary)]">
                  {`"bin": "gelato.exe",\n"persist": "data"`}
                </pre>
              </div>
            </div>

            {portableInfo?.dataDir && (
              <div className="mt-4 flex justify-end border-t pt-3">
                <button
                  type="button"
                  onClick={() => void api.openPathInExplorer(portableInfo.dataDir)}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>打开应用 data 目录</span>
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  sub,
  highlight = false,
}: {
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div
      className="rounded-2xl border p-3.5"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="text-[11px] text-[var(--text-muted)]">{label}</div>
      <div
        className={cn(
          "mt-1 text-lg font-bold",
          highlight ? "text-[var(--accent)]" : "text-[var(--text-primary)]"
        )}
      >
        {value}
      </div>
      <div className="mt-0.5 text-xs text-[var(--text-secondary)]">{sub}</div>
    </div>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onChange}
      className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors hover:bg-[var(--bg-card-hover)]"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="min-w-0">
        <div className="text-xs font-semibold text-[var(--text-primary)]">{title}</div>
        <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{description}</div>
      </div>
      <span
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors",
          checked ? "bg-[var(--accent)]" : "bg-zinc-400/40 dark:bg-zinc-600"
        )}
      >
        <span
          className={cn(
            "h-5 w-5 rounded-full bg-white shadow-sm transition-transform",
            checked ? "translate-x-5" : "translate-x-0"
          )}
        />
      </span>
    </button>
  );
}

function EnvRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="shrink-0 text-[var(--text-muted)]">{label}</span>
      <span className="selectable truncate font-mono text-[11px] text-[var(--text-primary)]">
        {value}
      </span>
    </div>
  );
}
