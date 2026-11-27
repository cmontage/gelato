import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, CheckCircle2, Info, Loader2, X } from "lucide-react";
import { BucketsView } from "@/components/BucketsView";
import { CommandPalette } from "@/components/CommandPalette";
import { ExploreView } from "@/components/ExploreView";
import { HeaderBar } from "@/components/HeaderBar";
import { InstalledView } from "@/components/InstalledView";
import { PackageDetailSheet } from "@/components/PackageDetailSheet";
import { TaskQueueDrawer } from "@/components/TaskQueueDrawer";
import { ToolboxView } from "@/components/ToolboxView";
import { subscribeTaskEvents } from "@/lib/tauri";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";

export function App() {
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const activeTab = useAppStore((s) => s.activeTab);
  const toasts = useAppStore((s) => s.toasts);
  const init = useAppStore((s) => s.init);
  const refreshCatalog = useAppStore((s) => s.refreshCatalog);
  const handleTaskUpdated = useAppStore((s) => s.handleTaskUpdated);
  const handleTaskLog = useAppStore((s) => s.handleTaskLog);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);

  const refreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    void init();

    let unlisteners: Array<() => void> = [];
    void subscribeTaskEvents({
      onTaskUpdated: handleTaskUpdated,
      onTaskLog: handleTaskLog,
      onCatalogInvalidate: () => {
        if (refreshTimerRef.current) {
          window.clearTimeout(refreshTimerRef.current);
        }
        refreshTimerRef.current = window.setTimeout(() => {
          void refreshCatalog(true);
        }, 250);
      },
    }).then((fns) => {
      unlisteners = fns;
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen(!useAppStore.getState().commandPaletteOpen);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (refreshTimerRef.current) {
        window.clearTimeout(refreshTimerRef.current);
      }
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  }, [init, refreshCatalog, handleTaskUpdated, handleTaskLog, setCommandPaletteOpen]);

  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <HeaderBar />

      <main className="relative min-h-0 flex-1 overflow-hidden">
        {loading ? (
          <div className="flex h-full flex-col items-center justify-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--accent)]" />
            <div className="text-sm font-medium text-[var(--text-secondary)]">
              正在识别本机 Scoop 环境与存储桶清单...
            </div>
          </div>
        ) : error ? (
          <div className="flex h-full items-center justify-center p-6">
            <div className="bazaar-card max-w-md rounded-3xl p-6 text-center">
              <AlertCircle className="mx-auto mb-3 h-8 w-8 text-[var(--danger)]" />
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                初始化 Scoop 环境失败
              </h2>
              <p className="selectable mt-1.5 text-xs text-[var(--text-secondary)]">
                {error}
              </p>
              <button
                type="button"
                onClick={() => void init()}
                className="mt-4 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                重试初始化
              </button>
            </div>
          </div>
        ) : (
          <div className="h-full">
            {activeTab === "explore" && <ExploreView />}
            {activeTab === "installed" && <InstalledView />}
            {activeTab === "buckets" && <BucketsView />}
            {activeTab === "toolbox" && <ToolboxView />}
          </div>
        )}
      </main>

      <PackageDetailSheet />
      <TaskQueueDrawer />
      <CommandPalette />

      {/* Bottom-right Toast Notifications */}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className="bazaar-card pointer-events-auto flex w-80 items-start gap-2.5 rounded-2xl p-3.5 shadow-lg"
            >
              {toast.tone === "success" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" />
              ) : toast.tone === "error" || toast.tone === "warning" ? (
                <AlertCircle
                  className={cn(
                    "mt-0.5 h-4 w-4 shrink-0",
                    toast.tone === "error"
                      ? "text-[var(--danger)]"
                      : "text-[var(--warning)]"
                  )}
                />
              ) : (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {toast.title}
                </div>
                {toast.description && (
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {toast.description}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="rounded-lg p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default App;
