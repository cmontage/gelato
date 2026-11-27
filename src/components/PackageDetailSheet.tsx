import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRightLeft,
  ArrowUpCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Lock,
  ShieldAlert,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { AppIconBadge } from "@/components/AppIconBadge";
import { api } from "@/lib/tauri";
import { cn, formatBytes, formatRelativeDate } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import type { PackageDetail } from "@/types/scoop";

export function PackageDetailSheet() {
  const selectedPackage = useAppStore((s) => s.selectedPackage);
  const setSelectedPackage = useAppStore((s) => s.setSelectedPackage);
  const enqueue = useAppStore((s) => s.enqueue);
  const addToast = useAppStore((s) => s.addToast);

  const [detail, setDetail] = useState<PackageDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [installGlobal, setInstallGlobal] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!selectedPackage) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setShowJson(false);

    void api
      .getPackageDetail(
        selectedPackage.bucket,
        selectedPackage.name,
        selectedPackage.category
      )
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedPackage]);

  useEffect(() => {
    if (!selectedPackage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedPackage(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedPackage, setSelectedPackage]);

  const handleCopyJson = async () => {
    if (!detail) return;
    await navigator.clipboard.writeText(detail.rawJson);
    setCopied(true);
    addToast("已复制 Manifest JSON", "success");
    window.setTimeout(() => setCopied(false), 1800);
  };

  const installed = detail?.installedInfo ?? null;
  const hasUpdate =
    Boolean(installed && detail && !installed.isScoopCore && installed.currentVersion !== detail.version);

  return (
    <AnimatePresence>
      {selectedPackage && (
        <div className="fixed inset-0 z-40 flex justify-end">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setSelectedPackage(null)}
            className="absolute inset-0 bg-black/35 backdrop-blur-[2px]"
          />

          {/* Slide-over Bazaar Details Sheet */}
          <motion.aside
            initial={{ x: 48, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 48, opacity: 0 }}
            transition={{ type: "spring", stiffness: 360, damping: 32 }}
            className="relative z-10 flex h-full w-full max-w-[680px] flex-col border-l shadow-2xl"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            {/* Top Sheet Header */}
            <div
              className="flex shrink-0 items-center justify-between border-b px-5 py-3.5"
              style={{
                backgroundColor: "var(--bg-header)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span className="rounded-full bg-[var(--bg-pill)] px-2.5 py-0.5 font-medium">
                  {selectedPackage.category
                    ? `${selectedPackage.bucket} / ${selectedPackage.category}`
                    : selectedPackage.bucket}
                </span>
                <span>/</span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {selectedPackage.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPackage(null)}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5">
              {loading ? (
                <div className="space-y-4">
                  <div className="bazaar-card h-36 animate-pulse rounded-3xl p-5" />
                  <div className="bazaar-card h-24 animate-pulse rounded-3xl p-5" />
                  <div className="bazaar-card h-44 animate-pulse rounded-3xl p-5" />
                </div>
              ) : error ? (
                <div className="bazaar-card rounded-3xl p-6 text-center">
                  <p className="text-sm font-medium text-[var(--danger)]">
                    加载软件详情失败
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">{error}</p>
                </div>
              ) : detail ? (
                <div className="space-y-4">
                  {/* Hero Card */}
                  <div className="bazaar-card rounded-[24px] p-5">
                    <div className="flex flex-wrap items-start gap-4">
                      <AppIconBadge name={detail.name} size="lg" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                            {detail.name}
                          </h2>
                          {installed && (
                            <span className="rounded-full bg-[var(--success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                              已安装 {installed.currentVersion}
                            </span>
                          )}
                          {installed?.isGlobal && (
                            <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-medium text-violet-600 dark:text-violet-300">
                              全局安装
                            </span>
                          )}
                          {installed?.isHeld && (
                            <span className="rounded-full bg-[var(--warning-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--warning)]">
                              已锁定更新
                            </span>
                          )}
                        </div>
                        <p className="selectable mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                          {detail.description || "暂无软件简介"}
                        </p>

                        {/* Primary & Secondary Action Bar */}
                        <div className="mt-4 flex flex-wrap items-center gap-2">
                          {!installed ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  void enqueue(
                                    [
                                      {
                                        kind: "install",
                                        target: detail.name,
                                        bucket: detail.bucket,
                                        isGlobal: installGlobal,
                                      },
                                    ],
                                    true
                                  )
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[var(--accent-hover)]"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>
                                  {installGlobal ? "全局安装 (-g)" : "立即安装"}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setInstallGlobal((v) => !v)}
                                className={cn(
                                  "rounded-xl border px-3 py-2 text-xs font-medium transition-colors",
                                  installGlobal
                                    ? "border-violet-500/40 bg-violet-500/15 text-violet-600 dark:text-violet-300"
                                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                )}
                                style={
                                  installGlobal
                                    ? undefined
                                    : {
                                        backgroundColor: "var(--bg-canvas)",
                                        borderColor: "var(--border-subtle)",
                                      }
                                }
                              >
                                {installGlobal ? "已切为全局 (-g)" : "切为全局安装"}
                              </button>
                            </>
                          ) : (
                            <>
                              {hasUpdate && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void enqueue(
                                      [
                                        {
                                          kind: "update",
                                          target: installed.name,
                                          isGlobal: installed.isGlobal,
                                        },
                                      ],
                                      true
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[var(--accent-hover)]"
                                >
                                  <ArrowUpCircle className="h-3.5 w-3.5" />
                                  <span>更新至 {detail.version}</span>
                                </button>
                              )}

                              {!installed.isScoopCore && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void enqueue(
                                      [
                                        {
                                          kind: installed.isHeld ? "unhold" : "hold",
                                          target: installed.name,
                                          isGlobal: installed.isGlobal,
                                        },
                                      ],
                                      true
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                  style={{
                                    backgroundColor: "var(--bg-canvas)",
                                    borderColor: "var(--border-subtle)",
                                  }}
                                >
                                  {installed.isHeld ? (
                                    <>
                                      <Unlock className="h-3.5 w-3.5" />
                                      <span>解除锁定</span>
                                    </>
                                  ) : (
                                    <>
                                      <Lock className="h-3.5 w-3.5" />
                                      <span>锁定版本 (Hold)</span>
                                    </>
                                  )}
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  void api.openPathInExplorer(installed.installDir)
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                style={{
                                  backgroundColor: "var(--bg-canvas)",
                                  borderColor: "var(--border-subtle)",
                                }}
                              >
                                <FolderOpen className="h-3.5 w-3.5" />
                                <span>安装目录</span>
                              </button>

                              {!installed.isScoopCore && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void enqueue(
                                      [
                                        {
                                          kind: "uninstall",
                                          target: installed.name,
                                          isGlobal: installed.isGlobal,
                                        },
                                      ],
                                      true
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                                  style={{
                                    backgroundColor: "var(--bg-canvas)",
                                    borderColor: "var(--border-subtle)",
                                  }}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>卸载</span>
                                </button>
                              )}
                            </>
                          )}

                          {detail.homepage && (
                            <button
                              type="button"
                              onClick={() => void api.openExternalUrl(detail.homepage!)}
                              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              style={{
                                backgroundColor: "var(--bg-canvas)",
                                borderColor: "var(--border-subtle)",
                              }}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>主页</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Bazaar Info Pills */}
                    <div className="mt-5 grid grid-cols-2 gap-2.5 border-t pt-4 sm:grid-cols-4">
                      <InfoPill label="清单版本" value={detail.version} />
                      <InfoPill
                        label="存储桶"
                        value={
                          detail.category
                            ? `${detail.bucket} (${detail.category})`
                            : detail.bucket
                        }
                      />
                      <InfoPill label="许可证" value={detail.license ?? "未指定"} />
                      <InfoPill
                        label="支持架构"
                        value={
                          detail.architectures.length > 0
                            ? detail.architectures.join(", ")
                            : "通用"
                        }
                      />
                    </div>
                  </div>

                  {/* Installed Multi-Version Switcher */}
                  {installed && installed.installedVersions.length > 0 && (
                    <div className="bazaar-card rounded-[24px] p-5">
                      <div className="mb-3 flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                            本地已安装版本与切换
                          </h3>
                          <p className="text-xs text-[var(--text-muted)]">
                            通过 <code className="rounded bg-[var(--bg-subtle)] px-1">scoop reset</code> 切换当前生效版本，持久化数据保留不变
                          </p>
                        </div>
                        <span className="rounded-full bg-[var(--bg-pill)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                          共 {installed.installedVersions.length} 个版本
                        </span>
                      </div>

                      <div className="space-y-2">
                        {installed.installedVersions.map((ver) => (
                          <div
                            key={ver.version}
                            className={cn(
                              "flex items-center justify-between rounded-2xl border px-3.5 py-2.5",
                              ver.isCurrent
                                ? "border-[var(--success)]/40 bg-[var(--success-soft)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="selectable text-sm font-semibold text-[var(--text-primary)]">
                                  {ver.version}
                                </span>
                                {ver.isCurrent && (
                                  <span className="rounded-full bg-[var(--success)] px-2 py-0.5 text-[10px] font-semibold text-white">
                                    当前使用 (current)
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                                占用 {formatBytes(ver.sizeBytes)} ·{" "}
                                {formatRelativeDate(ver.modifiedAt)}
                              </p>
                            </div>

                            {!ver.isCurrent && !installed.isScoopCore && (
                              <button
                                type="button"
                                onClick={() =>
                                  void enqueue(
                                    [
                                      {
                                        kind: "switchVersion",
                                        target: installed.name,
                                        version: ver.version,
                                        isGlobal: installed.isGlobal,
                                      },
                                    ],
                                    true
                                  )
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--accent)] shadow-xs ring-1 ring-[var(--border-subtle)] hover:bg-[var(--accent)] hover:text-white"
                              >
                                <ArrowRightLeft className="h-3.5 w-3.5" />
                                <span>切换至此版本</span>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Notes */}
                  {detail.notes.length > 0 && (
                    <div className="bazaar-card rounded-[24px] p-5">
                      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-[var(--warning)]">
                        <ShieldAlert className="h-4 w-4" />
                        <span>安装注意事项 (Notes)</span>
                      </div>
                      <div className="selectable space-y-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {detail.notes.map((line, i) => (
                          <p key={i}>{line}</p>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Technical Metadata: Bins, Shortcuts, Persist, Depends */}
                  {(detail.bins.length > 0 ||
                    detail.shortcuts.length > 0 ||
                    detail.persist.length > 0 ||
                    detail.depends.length > 0) && (
                    <div className="bazaar-card space-y-3 rounded-[24px] p-5">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        清单属性
                      </h3>
                      {detail.depends.length > 0 && (
                        <TagRow label="依赖 (depends)" items={detail.depends} />
                      )}
                      {detail.bins.length > 0 && (
                        <TagRow label="命令入口 (bin)" items={detail.bins} />
                      )}
                      {detail.shortcuts.length > 0 && (
                        <TagRow label="快捷方式 (shortcuts)" items={detail.shortcuts} />
                      )}
                      {detail.persist.length > 0 && (
                        <TagRow label="持久化目录 (persist)" items={detail.persist} />
                      )}
                    </div>
                  )}

                  {/* Collapsible Manifest JSON */}
                  <div className="bazaar-card overflow-hidden rounded-[24px]">
                    <button
                      type="button"
                      onClick={() => setShowJson((v) => !v)}
                      className="flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)]"
                    >
                      <span>查看原始 Manifest JSON</span>
                      <div className="flex items-center gap-2">
                        {showJson ? (
                          <ChevronUp className="h-4 w-4 text-[var(--text-muted)]" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
                        )}
                      </div>
                    </button>
                    {showJson && (
                      <div className="border-t px-5 py-3">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="selectable truncate text-[11px] text-[var(--text-muted)]">
                            {detail.manifestPath}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyJson()}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            {copied ? (
                              <>
                                <Check className="h-3 w-3 text-[var(--success)]" />
                                <span>已复制</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>复制 JSON</span>
                              </>
                            )}
                          </button>
                        </div>
                        <pre className="selectable max-h-[340px] overflow-auto rounded-2xl bg-zinc-950 p-4 font-mono text-[11.5px] leading-relaxed text-zinc-200">
                          {detail.rawJson}
                        </pre>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

function InfoPill({ label, value }: { label: string; value: string }) {
  return (
    <div
      className="rounded-2xl border px-3 py-2"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="text-[10.5px] text-[var(--text-muted)]">{label}</div>
      <div className="selectable mt-0.5 truncate text-xs font-semibold text-[var(--text-primary)]">
        {value}
      </div>
    </div>
  );
}

function TagRow({ label, items }: { label: string; items: string[] }) {
  return (
    <div>
      <div className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
        {label}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item, idx) => (
          <span
            key={`${item}-${idx}`}
            className="selectable rounded-lg bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
          >
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}
