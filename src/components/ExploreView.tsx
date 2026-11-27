import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowUpCircle,
  CheckCircle2,
  Download,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { AppIconBadge } from "@/components/AppIconBadge";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import type { PackageSummary } from "@/types/scoop";

export function ExploreView() {
  const packages = useAppStore((s) => s.packages);
  const installed = useAppStore((s) => s.installed);
  const buckets = useAppStore((s) => s.buckets);
  const settings = useAppStore((s) => s.settings);
  const refreshing = useAppStore((s) => s.refreshing);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const selectedBucket = useAppStore((s) => s.selectedBucket);
  const selectedCategory = useAppStore((s) => s.selectedCategory);
  const exploreFilter = useAppStore((s) => s.exploreFilter);

  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const setSelectedBucket = useAppStore((s) => s.setSelectedBucket);
  const setSelectedCategory = useAppStore((s) => s.setSelectedCategory);
  const setExploreFilter = useAppStore((s) => s.setExploreFilter);
  const setSelectedPackage = useAppStore((s) => s.setSelectedPackage);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const enqueue = useAppStore((s) => s.enqueue);
  const refreshCatalog = useAppStore((s) => s.refreshCatalog);

  const scrollParentRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(1100);

  useEffect(() => {
    const el = scrollParentRef.current;
    if (!el) return;
    setContainerWidth(el.clientWidth);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pkg of packages) {
      if (selectedBucket !== "all" && pkg.bucket !== selectedBucket) continue;
      if (pkg.category) {
        counts.set(pkg.category, (counts.get(pkg.category) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));
  }, [packages, selectedBucket]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return packages.filter((pkg) => {
      if (selectedBucket !== "all" && pkg.bucket !== selectedBucket) return false;
      if (selectedCategory !== "all" && pkg.category !== selectedCategory) return false;
      if (exploreFilter === "installed" && !pkg.installed) return false;
      if (exploreFilter === "updatable" && !pkg.hasUpdate) return false;
      if (q) {
        const matchName = pkg.name.toLowerCase().includes(q);
        const matchDesc = pkg.description.toLowerCase().includes(q);
        const matchCat = pkg.category?.toLowerCase().includes(q) ?? false;
        if (!matchName && !matchDesc && !matchCat) return false;
      }
      return true;
    });
  }, [packages, selectedBucket, selectedCategory, exploreFilter, searchQuery]);

  const viewMode = settings.viewMode;
  const columns =
    viewMode === "list"
      ? 1
      : containerWidth >= 1080
      ? 3
      : containerWidth >= 680
      ? 2
      : 1;

  const rowCount = Math.ceil(filtered.length / columns);
  const estimatedRowHeight = viewMode === "list" ? 80 : 168;

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => estimatedRowHeight,
    overscan: 6,
  });

  const updatableApps = useMemo(
    () => installed.filter((a) => a.hasUpdate && !a.isHeld),
    [installed]
  );

  const showHero =
    searchQuery.trim() === "" &&
    selectedBucket === "all" &&
    selectedCategory === "all" &&
    exploreFilter === "all";

  const handleQuickInstall = (e: React.MouseEvent, pkg: PackageSummary) => {
    e.stopPropagation();
    void enqueue(
      [
        {
          kind: pkg.hasUpdate ? "update" : "install",
          target: pkg.name,
          bucket: pkg.hasUpdate ? undefined : pkg.bucket,
          isGlobal: pkg.installedGlobal,
        },
      ],
      false
    );
  };

  const handleUpdateAll = () => {
    if (updatableApps.length === 0) return;
    void enqueue(
      updatableApps.map((app) => ({
        kind: "update" as const,
        target: app.name,
        isGlobal: app.isGlobal,
      })),
      true
    );
  };

  const handleRefreshBucketsAndStatus = () => {
    void enqueue([{ kind: "scoopUpdate", target: "scoop" }], true);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Sticky Bazaar Search & Filter Header */}
      <div
        className="shrink-0 border-b px-5 py-3.5"
        style={{
          backgroundColor: "var(--bg-canvas)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="mx-auto flex max-w-[1380px] flex-col gap-3">
          {/* Row 1: Search Bar + Status Filter + View Toggle */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="relative flex min-w-[260px] flex-1 items-center rounded-2xl border px-3.5 py-2 transition-colors focus-within:border-[var(--accent)]"
              style={{
                backgroundColor: "var(--bg-card)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <Search className="mr-2.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`搜索 ${packages.length.toLocaleString()} 个 Scoop 软件包（名称、描述、分类）...`}
                className="w-full bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="ml-2 rounded-lg p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Status Segmented Filter */}
            <div
              className="flex items-center gap-1 rounded-2xl border p-1"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-subtle)",
              }}
            >
              {[
                { id: "all" as const, label: "全部" },
                { id: "installed" as const, label: "已安装" },
                { id: "updatable" as const, label: `可更新 (${updatableApps.length})` },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setExploreFilter(item.id)}
                  className={cn(
                    "rounded-xl px-3 py-1 text-xs font-medium transition-colors",
                    exploreFilter === item.id
                      ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Grid/List Toggle */}
            <div
              className="flex items-center gap-0.5 rounded-2xl border p-1"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <button
                type="button"
                onClick={() => void updateSettings({ viewMode: "grid" })}
                title="卡片网格"
                className={cn(
                  "rounded-xl p-1.5 transition-colors",
                  viewMode === "grid"
                    ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void updateSettings({ viewMode: "list" })}
                title="紧凑列表"
                className={cn(
                  "rounded-xl p-1.5 transition-colors",
                  viewMode === "list"
                    ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                )}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => void refreshCatalog(true)}
              disabled={refreshing}
              title="重新扫描本地存储桶清单"
              className="inline-flex h-9 items-center gap-1.5 rounded-2xl border px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-card)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
              <span>重扫</span>
            </button>
          </div>

          {/* Row 2: Bucket & Category Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <span className="shrink-0 text-[11px] font-medium text-[var(--text-muted)]">
              存储桶:
            </span>
            <button
              type="button"
              onClick={() => setSelectedBucket("all")}
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                selectedBucket === "all"
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--bg-pill)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              全部 ({packages.length.toLocaleString()})
            </button>
            {buckets.map((b) => (
              <button
                key={b.name}
                type="button"
                onClick={() => setSelectedBucket(b.name)}
                className={cn(
                  "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                  selectedBucket === b.name
                    ? "bg-[var(--accent)] text-white"
                    : "bg-[var(--bg-pill)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                {b.name} ({b.manifestCount.toLocaleString()})
              </button>
            ))}

            {categories.length > 0 && (
              <>
                <span className="mx-1 h-3.5 w-px shrink-0 bg-[var(--border-strong)]" />
                <span className="shrink-0 text-[11px] font-medium text-[var(--text-muted)]">
                  分类:
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCategory("all")}
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                    selectedCategory === "all"
                      ? "bg-[var(--text-primary)] text-[var(--bg-canvas)]"
                      : "bg-[var(--bg-pill)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  全部分类
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => setSelectedCategory(cat.name)}
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedCategory === cat.name
                        ? "bg-[var(--text-primary)] text-[var(--bg-canvas)]"
                        : "bg-[var(--bg-pill)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    {cat.name} ({cat.count})
                  </button>
                ))}
              </>
            )}

            <span className="ml-auto shrink-0 pl-2 text-[11px] text-[var(--text-muted)]">
              显示 {filtered.length.toLocaleString()} 项
            </span>
          </div>
        </div>
      </div>

      {/* Virtualized Scroll Content */}
      <div ref={scrollParentRef} className="flex-1 overflow-y-auto px-5 py-4">
        <div className="mx-auto max-w-[1380px]">
          {/* Bazaar Overview Hero Banner */}
          {showHero && (
            <div className="bazaar-card mb-5 overflow-hidden rounded-[22px] p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Scoop 软件探索商店</span>
                  </div>
                  <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                    发现、安装与维护你的便携 Windows 工具链
                  </h1>
                  <p className="text-xs text-[var(--text-secondary)]">
                    已索引 {buckets.length} 个存储桶共{" "}
                    <strong className="font-semibold text-[var(--text-primary)]">
                      {packages.length.toLocaleString()}
                    </strong>{" "}
                    个应用清单 · 已安装{" "}
                    <strong className="font-semibold text-[var(--text-primary)]">
                      {installed.length}
                    </strong>{" "}
                    个应用 · 待更新{" "}
                    <strong className="font-semibold text-[var(--accent)]">
                      {updatableApps.length}
                    </strong>{" "}
                    个
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRefreshBucketsAndStatus}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-strong)",
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>同步存储桶 (scoop update)</span>
                  </button>
                  {updatableApps.length > 0 && (
                    <button
                      type="button"
                      onClick={handleUpdateAll}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[var(--accent-hover)]"
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5" />
                      <span>一键更新全部 ({updatableApps.length})</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="bazaar-card flex flex-col items-center justify-center rounded-3xl py-16 text-center">
              <Search className="mb-3 h-8 w-8 text-[var(--text-muted)]" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                未找到匹配的软件包
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                尝试更改搜索关键词、存储桶或状态筛选条件
              </p>
            </div>
          ) : (
            <div
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                width: "100%",
                position: "relative",
              }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const startIndex = virtualRow.index * columns;
                const rowItems = filtered.slice(startIndex, startIndex + columns);
                return (
                  <div
                    key={virtualRow.key}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: `${virtualRow.size}px`,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className={cn(
                      "pb-3",
                      viewMode === "list"
                        ? "grid grid-cols-1 gap-3"
                        : columns === 3
                        ? "grid grid-cols-3 gap-3.5"
                        : columns === 2
                        ? "grid grid-cols-2 gap-3.5"
                        : "grid grid-cols-1 gap-3.5"
                    )}
                  >
                    {rowItems.map((pkg) =>
                      viewMode === "list" ? (
                        <PackageListRow
                          key={pkg.id}
                          pkg={pkg}
                          onSelect={() =>
                            setSelectedPackage({
                              bucket: pkg.bucket,
                              name: pkg.name,
                              category: pkg.category,
                            })
                          }
                          onAction={(e) => handleQuickInstall(e, pkg)}
                        />
                      ) : (
                        <PackageGridCard
                          key={pkg.id}
                          pkg={pkg}
                          onSelect={() =>
                            setSelectedPackage({
                              bucket: pkg.bucket,
                              name: pkg.name,
                              category: pkg.category,
                            })
                          }
                          onAction={(e) => handleQuickInstall(e, pkg)}
                        />
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PackageGridCard({
  pkg,
  onSelect,
  onAction,
}: {
  pkg: PackageSummary;
  onSelect: () => void;
  onAction: (e: React.MouseEvent) => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => e.key === "Enter" && onSelect()}
      className="bazaar-card-interactive group flex h-[154px] cursor-pointer flex-col justify-between rounded-[20px] p-4 text-left"
    >
      <div className="flex items-start gap-3">
        <AppIconBadge name={pkg.name} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate text-[14.5px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
              {pkg.name}
            </h3>
            <span className="shrink-0 rounded-full bg-[var(--bg-pill)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
              {pkg.version}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
            {pkg.description || "暂无简介描述"}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
            {pkg.category ? `${pkg.bucket} / ${pkg.category}` : pkg.bucket}
          </span>
          {pkg.installed && (
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                pkg.hasUpdate
                  ? "bg-[var(--warning-soft)] text-[var(--warning)]"
                  : "bg-[var(--success-soft)] text-[var(--success)]"
              )}
            >
              <CheckCircle2 className="h-3 w-3" />
              {pkg.hasUpdate ? `可更新 (${pkg.installedVersion})` : "已安装"}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={pkg.installed && !pkg.hasUpdate ? undefined : onAction}
          className={cn(
            "shrink-0 rounded-xl px-2.5 py-1 text-xs font-medium transition-colors",
            pkg.hasUpdate
              ? "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
              : pkg.installed
              ? "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              : "bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white"
          )}
        >
          {pkg.hasUpdate ? (
            <span className="inline-flex items-center gap-1">
              <ArrowUpCircle className="h-3 w-3" />
              更新
            </span>
          ) : pkg.installed ? (
            "管理"
          ) : (
            <span className="inline-flex items-center gap-1">
              <Download className="h-3 w-3" />
              安装
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

function PackageListRow({
  pkg,
  onSelect,
  onAction,
}: {
  pkg: PackageSummary;
  onSelect: () => void;
  onAction: (e: React.MouseEvent) => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => e.key === "Enter" && onSelect()}
      className="bazaar-card-interactive group flex h-[68px] cursor-pointer items-center justify-between gap-4 rounded-2xl px-4 text-left"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <AppIconBadge name={pkg.name} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
              {pkg.name}
            </span>
            <span className="rounded-full bg-[var(--bg-pill)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
              {pkg.version}
            </span>
            <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
              {pkg.category ? `${pkg.bucket} / ${pkg.category}` : pkg.bucket}
            </span>
            {pkg.installed && (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-medium",
                  pkg.hasUpdate
                    ? "bg-[var(--warning-soft)] text-[var(--warning)]"
                    : "bg-[var(--success-soft)] text-[var(--success)]"
                )}
              >
                {pkg.hasUpdate ? `可更新 (${pkg.installedVersion})` : "已安装"}
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
            {pkg.description || "暂无简介描述"}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={pkg.installed && !pkg.hasUpdate ? undefined : onAction}
        className={cn(
          "shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors",
          pkg.hasUpdate
            ? "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
            : pkg.installed
            ? "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            : "bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white"
        )}
      >
        {pkg.hasUpdate ? "更新" : pkg.installed ? "详情" : "安装"}
      </button>
    </div>
  );
}
