import { useState } from "react";
import {
  Check,
  FolderGit2,
  FolderOpen,
  GitBranch,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { api } from "@/lib/tauri";
import { cn, formatRelativeDate } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";

export function BucketsView() {
  const buckets = useAppStore((s) => s.buckets);
  const knownBuckets = useAppStore((s) => s.knownBuckets);
  const refreshing = useAppStore((s) => s.refreshing);
  const enqueue = useAppStore((s) => s.enqueue);
  const refreshCatalog = useAppStore((s) => s.refreshCatalog);
  const setSelectedBucket = useAppStore((s) => s.setSelectedBucket);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [confirmRemoveBucket, setConfirmRemoveBucket] = useState<string | null>(null);

  const handleBrowseBucket = (bucketName: string) => {
    setSelectedBucket(bucketName);
    setActiveTab("explore");
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customName.trim();
    const url = customUrl.trim();
    if (!name) return;
    void enqueue(
      [{ kind: "bucketAdd", target: name, url: url || undefined }],
      true
    );
    setCustomName("");
    setCustomUrl("");
    setAddModalOpen(false);
  };

  return (
    <div className="h-full overflow-y-auto px-5 py-5">
      <div className="mx-auto max-w-[1160px] space-y-5">
        {/* Top Header */}
        <div className="bazaar-card flex flex-wrap items-center justify-between gap-4 rounded-[24px] p-5">
          <div>
            <h1 className="text-lg font-bold text-[var(--text-primary)]">
              存储桶管理 (Buckets)
            </h1>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              当前已挂载 {buckets.length} 个本地存储桶，支持单桶 Git 拉取更新、已知桶快速接入或添加自定义仓库
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshCatalog(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
              <span>刷新列表</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void enqueue([{ kind: "bucketUpdateAll", target: "all" }], true)
              }
              className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-strong)",
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>更新全部存储桶</span>
            </button>
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>添加存储桶</span>
            </button>
          </div>
        </div>

        {/* Installed Buckets Grid */}
        {buckets.length === 0 ? (
          <div className="bazaar-card rounded-3xl p-12 text-center">
            <FolderGit2 className="mx-auto mb-3 h-9 w-9 text-[var(--text-muted)]" />
            <p className="text-sm font-medium text-[var(--text-primary)]">
              暂无检测到存储桶
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              点击右上角“添加存储桶”接入官方或自定义 Scoop 仓库
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {buckets.map((bucket) => (
              <div
                key={bucket.name}
                className="bazaar-card flex flex-col justify-between rounded-[22px] p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                        <FolderGit2 className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-bold text-[var(--text-primary)]">
                            {bucket.name}
                          </h2>
                          <span className="rounded-full bg-[var(--bg-pill)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                            {bucket.manifestCount.toLocaleString()} 个应用
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          最近同步: {formatRelativeDate(bucket.lastUpdated)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleBrowseBucket(bucket.name)}
                      className="rounded-xl bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white"
                    >
                      浏览应用
                    </button>
                  </div>

                  {bucket.source && (
                    <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                      <GitBranch className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                      <span className="selectable truncate font-mono text-[11.5px]">
                        {bucket.source}
                      </span>
                    </div>
                  )}

                  {bucket.categories.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-[var(--text-muted)]">
                        包含子分类:
                      </span>
                      {bucket.categories.map((cat) => (
                        <span
                          key={cat}
                          className="rounded-full bg-[var(--bg-pill)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)]"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t pt-3.5">
                  <span className="selectable max-w-[240px] truncate text-[11px] text-[var(--text-muted)]">
                    {bucket.path}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void enqueue(
                          [{ kind: "bucketUpdate", target: bucket.name }],
                          true
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>更新</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void api.openPathInExplorer(bucket.path)}
                      title="打开目录"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                    {confirmRemoveBucket === bucket.name ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            void enqueue(
                              [{ kind: "bucketRemove", target: bucket.name }],
                              true
                            );
                            setConfirmRemoveBucket(null);
                          }}
                          className="rounded-xl bg-[var(--danger)] px-2.5 py-1.5 text-xs font-semibold text-white"
                        >
                          确认移除
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveBucket(null)}
                          className="rounded-xl px-2 py-1.5 text-xs text-[var(--text-muted)]"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveBucket(bucket.name)}
                        title="移除存储桶"
                        className="flex h-8 w-8 items-center justify-center rounded-xl border text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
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
            ))}
          </div>
        )}
      </div>

      {/* Add Bucket Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setAddModalOpen(false)}
            className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
          />
          <div
            className="bazaar-card relative z-10 w-full max-w-[600px] overflow-hidden rounded-[26px]"
            style={{ backgroundColor: "var(--bg-card)" }}
          >
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                添加 Scoop 存储桶
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[75vh] space-y-5 overflow-y-auto p-5">
              {/* Custom Git Bucket Form */}
              <form onSubmit={handleAddCustom} className="space-y-3">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  添加自定义存储桶
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="名称（如 extras）"
                    className="rounded-xl border px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                    }}
                  />
                  <input
                    type="text"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="Git 仓库地址（已知桶可留空）"
                    className="rounded-xl border px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none sm:col-span-2"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                    }}
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>添加到队列</span>
                  </button>
                </div>
              </form>

              <div className="border-t pt-4">
                <div className="mb-2.5 text-xs font-semibold text-[var(--text-primary)]">
                  Scoop 官方已知存储桶 (Known Buckets)
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {knownBuckets.map((kb) => (
                    <div
                      key={kb.name}
                      className="flex items-center justify-between rounded-2xl border px-3.5 py-2.5"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="text-xs font-semibold text-[var(--text-primary)]">
                          {kb.name}
                        </div>
                        <div className="truncate text-[10.5px] text-[var(--text-muted)]">
                          {kb.url}
                        </div>
                      </div>
                      {kb.installed ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--success-soft)] px-2.5 py-1 text-[10.5px] font-medium text-[var(--success)]">
                          <Check className="h-3 w-3" />
                          已存在
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            void enqueue(
                              [{ kind: "bucketAdd", target: kb.name, url: kb.url }],
                              true
                            );
                            setAddModalOpen(false);
                          }}
                          className="shrink-0 rounded-xl bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white"
                        >
                          接入
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
