import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  FolderGit2,
  HardDrive,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Wrench,
  Zap,
} from "lucide-react";
import { AppIconBadge } from "@/components/AppIconBadge";
import { api } from "@/lib/tauri";
import { resolveEffectiveTheme } from "@/lib/theme";
import { formatBytes } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";

export function CommandPalette() {
  const open = useAppStore((s) => s.commandPaletteOpen);
  const setOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const packages = useAppStore((s) => s.packages);
  const settings = useAppStore((s) => s.settings);
  const aria2 = useAppStore((s) => s.aria2);

  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const setSelectedPackage = useAppStore((s) => s.setSelectedPackage);
  const setQueueDrawerOpen = useAppStore((s) => s.setQueueDrawerOpen);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const updateAria2 = useAppStore((s) => s.updateAria2);
  const enqueue = useAppStore((s) => s.enqueue);
  const addToast = useAppStore((s) => s.addToast);

  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  const matchedPackages = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const results = [];
    for (const pkg of packages) {
      if (
        pkg.name.toLowerCase().includes(q) ||
        pkg.description.toLowerCase().includes(q)
      ) {
        results.push(pkg);
        if (results.length >= 10) break;
      }
    }
    return results;
  }, [packages, query]);

  const effectiveTheme = resolveEffectiveTheme(settings.theme);

  const handleQuickCleanOutdatedCache = async () => {
    setOpen(false);
    try {
      const res = await api.clearCache("outdated");
      addToast(
        `已清理 ${res.deletedCount} 个过期缓存，释放 ${formatBytes(res.freedBytes)}`,
        "success"
      );
    } catch (err) {
      addToast("清理缓存失败", "error", String(err));
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="bazaar-card relative z-10 w-full max-w-[600px] overflow-hidden rounded-[24px] shadow-2xl"
            style={{ backgroundColor: "var(--bg-card)" }}
          >
            <div className="flex items-center gap-3 border-b px-4 py-3.5">
              <Search className="h-4 w-4 text-[var(--text-muted)]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="输入软件包名称快速直达，或选择下方快捷操作..."
                className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <span className="rounded-lg bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-muted)]">
                ESC
              </span>
            </div>

            <div className="max-h-[420px] overflow-y-auto p-2.5">
              {query.trim() ? (
                matchedPackages.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                    未找到匹配的软件包
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      匹配软件包
                    </div>
                    {matchedPackages.map((pkg) => (
                      <button
                        key={pkg.id}
                        type="button"
                        onClick={() => {
                          setSelectedPackage({
                            bucket: pkg.bucket,
                            name: pkg.name,
                            category: pkg.category,
                          });
                          setOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-2xl px-3 py-2 text-left hover:bg-[var(--bg-subtle)]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <AppIconBadge name={pkg.name} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                              {pkg.name}
                            </div>
                            <div className="truncate text-[11px] text-[var(--text-muted)]">
                              {pkg.description || pkg.bucket}
                            </div>
                          </div>
                        </div>
                        <span className="ml-2 shrink-0 rounded-full bg-[var(--bg-pill)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)]">
                          {pkg.version}
                        </span>
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <div className="space-y-1">
                  <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    快捷命令
                  </div>
                  <PaletteAction
                    icon={RefreshCw}
                    label="同步 Scoop 与所有存储桶 (scoop update)"
                    onClick={() => {
                      setOpen(false);
                      void enqueue([{ kind: "scoopUpdate", target: "scoop" }], true);
                    }}
                  />
                  <PaletteAction
                    icon={HardDrive}
                    label="清理过期下载缓存与 .download 残留"
                    onClick={() => void handleQuickCleanOutdatedCache()}
                  />
                  {aria2 && (
                    <PaletteAction
                      icon={Zap}
                      label={
                        aria2.enabled
                          ? "关闭 Aria2 多线程加速"
                          : "开启 Aria2 多线程加速"
                      }
                      onClick={() => {
                        setOpen(false);
                        void updateAria2({ ...aria2, enabled: !aria2.enabled });
                      }}
                    />
                  )}
                  <PaletteAction
                    icon={effectiveTheme === "dark" ? Sun : Moon}
                    label={
                      effectiveTheme === "dark"
                        ? "切换为浅色主题"
                        : "切换为深色主题"
                    }
                    onClick={() => {
                      setOpen(false);
                      void updateSettings({
                        theme: effectiveTheme === "dark" ? "light" : "dark",
                      });
                    }}
                  />
                  <PaletteAction
                    icon={Activity}
                    label="打开任务队列与实时终端"
                    onClick={() => {
                      setOpen(false);
                      setQueueDrawerOpen(true);
                    }}
                  />
                  <PaletteAction
                    icon={FolderGit2}
                    label="跳转到存储桶管理"
                    onClick={() => {
                      setOpen(false);
                      setActiveTab("buckets");
                    }}
                  />
                  <PaletteAction
                    icon={Wrench}
                    label="跳转到 Scoop 工具箱"
                    onClick={() => {
                      setOpen(false);
                      setActiveTab("toolbox");
                    }}
                  />
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function PaletteAction({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Search;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
    >
      <Icon className="h-4 w-4 text-[var(--accent)]" />
      <span>{label}</span>
    </button>
  );
}
