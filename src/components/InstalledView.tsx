import { useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowUpCircle,
  Check,
  Layers,
  Lock,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { AppIconBadge } from "@/components/AppIconBadge";
import { cn, formatBytes } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import type { InstalledAppInfo } from "@/types/scoop";

type InstalledFilter = "all" | "updatable" | "multi" | "local" | "global";

function appKey(app: InstalledAppInfo) {
  return `${app.isGlobal ? "global" : "local"}::${app.name}`;
}

export function InstalledView() {
  const installed = useAppStore((s) => s.installed);
  const refreshing = useAppStore((s) => s.refreshing);
  const setSelectedPackage = useAppStore((s) => s.setSelectedPackage);
  const enqueue = useAppStore((s) => s.enqueue);
  const refreshCatalog = useAppStore((s) => s.refreshCatalog);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<InstalledFilter>("all");
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const scrollParentRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(
    () => ({
      all: installed.length,
      updatable: installed.filter((a) => a.hasUpdate).length,
      multi: installed.filter((a) => a.installedVersions.length > 1).length,
      local: installed.filter((a) => !a.isGlobal).length,
      global: installed.filter((a) => a.isGlobal).length,
    }),
    [installed]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return installed.filter((app) => {
      if (filter === "updatable" && !app.hasUpdate) return false;
      if (filter === "multi" && app.installedVersions.length <= 1) return false;
      if (filter === "local" && app.isGlobal) return false;
      if (filter === "global" && !app.isGlobal) return false;
      if (q) {
        const hitName = app.name.toLowerCase().includes(q);
        const hitDesc = app.description.toLowerCase().includes(q);
        if (!hitName && !hitDesc) return false;
      }
      return true;
    });
  }, [installed, filter, query]);

  const rowVirtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 86,
    overscan: 8,
  });

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectAllUpdatable = () => {
    const keys = installed
      .filter((a) => a.hasUpdate && !a.isHeld && !a.isScoopCore)
      .map(appKey);
    setSelectedKeys(new Set(keys));
  };

  const clearSelection = () => setSelectedKeys(new Set());

  const selectedApps = useMemo(
    () => installed.filter((a) => selectedKeys.has(appKey(a)) && !a.isScoopCore),
    [installed, selectedKeys]
  );

  const handleBatchUpdateSelected = () => {
    if (selectedApps.length === 0) return;
    void enqueue(
      selectedApps.map((app) => ({
        kind: "update" as const,
        target: app.name,
        isGlobal: app.isGlobal,
      })),
      true
    );
    clearSelection();
  };

  const handleUpdateAll = () => {
    const targets = installed.filter((a) => a.hasUpdate && !a.isHeld && !a.isScoopCore);
    if (targets.length === 0) return;
    void enqueue(
      targets.map((app) => ({
        kind: "update" as const,
        target: app.name,
        isGlobal: app.isGlobal,
      })),
      true
    );
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Top Toolbar */}
      <div
        className="shrink-0 border-b px-5 py-3.5"
        style={{
          backgroundColor: "var(--bg-canvas)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="mx-auto flex max-w-[1380px] flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div
              className="relative flex min-w-[240px] flex-1 items-center rounded-2xl border px-3.5 py-2 focus-within:border-[var(--accent)]"
              style={{
                backgroundColor: "var(--bg-card)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <Search className="mr-2.5 h-4 w-4 text-[var(--text-muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="筛选已安装的本地与全局应用..."
                className="w-full bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {counts.updatable > 0 && (
                <button
                  type="button"
                  onClick={selectAllUpdatable}
                  className="rounded-xl border px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  style={{
                    backgroundColor: "var(--bg-card)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  全选可更新 ({counts.updatable})
                </button>
              )}

              {selectedApps.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="rounded-xl px-2.5 py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    取消选择
                  </button>
                  <button
                    type="button"
                    onClick={handleBatchUpdateSelected}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[var(--accent-hover)]"
                  >
                    <ArrowUpCircle className="h-3.5 w-3.5" />
                    <span>批量更新已选 ({selectedApps.length})</span>
                  </button>
                </>
              )}

              {counts.updatable > 0 && selectedApps.length === 0 && (
                <button
                  type="button"
                  onClick={handleUpdateAll}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[var(--accent-hover)]"
                >
                  <ArrowUpCircle className="h-3.5 w-3.5" />
                  <span>全部加入更新队列 ({counts.updatable})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void refreshCatalog(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                style={{
                  backgroundColor: "var(--bg-card)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
                <span>刷新状态</span>
              </button>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `全部 (${counts.all})` },
                { id: "updatable", label: `可更新 (${counts.updatable})` },
                { id: "multi", label: `多版本可切换 (${counts.multi})` },
                { id: "local", label: `本地 (${counts.local})` },
                { id: "global", label: `全局 (${counts.global})` },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  filter === pill.id
                    ? "bg-[var(--accent)] text-white"
                    : "bg-[var(--bg-pill)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Virtualized Installed Rows */}
      <div ref={scrollParentRef} className="flex-1 overflow-y-auto px-5 py-4">
        <div className="mx-auto max-w-[1380px]">
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: "100%",
              position: "relative",
            }}
          >
            {rowVirtualizer.getVirtualItems().map((vRow) => {
              const app = filtered[vRow.index];
              const key = appKey(app);
              const checked = selectedKeys.has(key);
              const totalSize = app.installedVersions.reduce((acc, v) => acc + v.sizeBytes, 0);

              return (
                <div
                  key={key}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    height: `${vRow.size}px`,
                    transform: `translateY(${vRow.start}px)`,
                  }}
                  className="pb-2.5"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      setSelectedPackage({
                        bucket: app.bucket ?? "official",
                        name: app.name,
                      })
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        setSelectedPackage({
                          bucket: app.bucket ?? "official",
                          name: app.name,
                        });
                      }
                    }}
                    className="bazaar-card-interactive flex h-[76px] cursor-pointer items-center justify-between gap-4 rounded-2xl px-4"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <button
                        type="button"
                        disabled={app.isScoopCore}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleKey(key);
                        }}
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors",
                          app.isScoopCore && "opacity-30",
                          checked
                            ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                            : "border-[var(--border-strong)] bg-[var(--bg-canvas)]"
                        )}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </button>

                      <AppIconBadge name={app.name} size="sm" />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {app.name}
                          </span>
                          <span className="rounded-full bg-[var(--bg-pill)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                            {app.currentVersion}
                          </span>
                          {app.hasUpdate && app.latestVersion && (
                            <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                              → {app.latestVersion}
                            </span>
                          )}
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10.5px] font-medium",
                              app.isGlobal
                                ? "bg-violet-500/15 text-violet-600 dark:text-violet-300"
                                : "bg-[var(--bg-subtle)] text-[var(--text-muted)]"
                            )}
                          >
                            {app.isGlobal ? "全局" : "本地"}
                          </span>
                          {app.bucket && (
                            <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px] text-[var(--text-muted)]">
                              {app.bucket}
                            </span>
                          )}
                          {app.installedVersions.length > 1 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent)]">
                              <Layers className="h-3 w-3" />
                              {app.installedVersions.length} 个版本
                            </span>
                          )}
                          {app.isHeld && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--warning)]">
                              <Lock className="h-3 w-3" />
                              已锁定
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                          {app.description || app.installDir} · 占用 {formatBytes(totalSize)}
                        </p>
                      </div>
                    </div>

                    {/* Row Quick Actions */}
                    <div
                      className="flex shrink-0 items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {app.hasUpdate && !app.isScoopCore && (
                        <button
                          type="button"
                          onClick={() =>
                            void enqueue([
                              { kind: "update", target: app.name, isGlobal: app.isGlobal },
                            ])
                          }
                          className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                        >
                          <ArrowUpCircle className="h-3.5 w-3.5" />
                          <span>更新</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedPackage({
                            bucket: app.bucket ?? "official",
                            name: app.name,
                          })
                        }
                        className="rounded-xl border px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          borderColor: "var(--border-subtle)",
                        }}
                      >
                        {app.installedVersions.length > 1 ? "切换版本" : "详情"}
                      </button>
                      {!app.isScoopCore && (
                        <button
                          type="button"
                          onClick={() =>
                            void enqueue([
                              { kind: "uninstall", target: app.name, isGlobal: app.isGlobal },
                            ])
                          }
                          title="卸载"
                          className="flex h-8 w-8 items-center justify-center rounded-xl border text-[var(--text-muted)] transition-colors hover:border-[var(--danger)]/40 hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                          style={{
                            backgroundColor: "var(--bg-canvas)",
                            borderColor: "var(--border-subtle)",
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
