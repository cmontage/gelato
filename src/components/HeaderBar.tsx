import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Activity,
  Box,
  Compass,
  FolderGit2,
  Loader2,
  Minus,
  Moon,
  Search,
  Square,
  Sun,
  Wrench,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { resolveEffectiveTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import type { NavTab } from "@/types/scoop";
import appLogo from "../../src-tauri/icons/128x128.png";

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Compass }> = [
  { id: "explore", label: "探索", icon: Compass },
  { id: "installed", label: "已安装", icon: Box },
  { id: "buckets", label: "存储桶", icon: FolderGit2 },
  { id: "toolbox", label: "工具箱", icon: Wrench },
];

export function HeaderBar() {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const env = useAppStore((s) => s.env);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const installed = useAppStore((s) => s.installed);
  const tasks = useAppStore((s) => s.tasks);
  const queueDrawerOpen = useAppStore((s) => s.queueDrawerOpen);
  const setQueueDrawerOpen = useAppStore((s) => s.setQueueDrawerOpen);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);

  const [isMaximized, setIsMaximized] = useState(false);

  const updatableCount = installed.filter((a) => a.hasUpdate).length;
  const activeTasksCount = tasks.filter(
    (t) => t.status === "running" || t.status === "pending"
  ).length;
  const hasRunning = tasks.some((t) => t.status === "running");

  const effectiveTheme = resolveEffectiveTheme(settings.theme);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    try {
      const win = getCurrentWindow();
      void win.isMaximized().then(setIsMaximized);
      void win
        .onResized(async () => {
          setIsMaximized(await win.isMaximized());
        })
        .then((fn) => {
          unlisten = fn;
        });
    } catch {
      // Ignore outside Tauri
    }
    return () => {
      unlisten?.();
    };
  }, []);

  const handleToggleTheme = () => {
    const next = effectiveTheme === "dark" ? "light" : "dark";
    void updateSettings({ theme: next });
  };

  const stopDrag = (e: React.MouseEvent) => e.stopPropagation();

  const handleMinimize = async () => {
    try {
      await getCurrentWindow().minimize();
    } catch {
      // ignore
    }
  };

  const handleMaximize = async () => {
    try {
      const win = getCurrentWindow();
      await win.toggleMaximize();
      setIsMaximized(await win.isMaximized());
    } catch {
      // ignore
    }
  };

  const handleClose = async () => {
    try {
      await getCurrentWindow().close();
    } catch {
      // ignore
    }
  };

  return (
    <header
      data-tauri-drag-region
      className="relative z-30 flex h-[54px] shrink-0 items-center justify-between border-b px-3 backdrop-blur-xl"
      style={{
        backgroundColor: "var(--bg-header)",
        borderColor: "var(--border-subtle)",
      }}
    >
      {/* Left: Brand & Scoop Env Indicator */}
      <div className="flex min-w-[200px] items-center gap-2.5" data-tauri-drag-region>
        <img
          src={appLogo}
          alt="Gelato"
          draggable={false}
          className="h-8 w-8 shrink-0 select-none object-contain"
        />
        <div className="flex items-center gap-2" data-tauri-drag-region>
          <span className="text-[14px] font-semibold tracking-tight text-[var(--text-primary)]">
            Gelato
          </span>
          <button
            type="button"
            onMouseDown={stopDrag}
            onClick={() => setActiveTab("toolbox")}
            title={env?.rootPath ?? "点击查看 Scoop 环境详情"}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors",
              env?.detected
                ? "bg-[var(--success-soft)] text-[var(--success)] hover:opacity-85"
                : "bg-[var(--warning-soft)] text-[var(--warning)]"
            )}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                env?.detected ? "bg-[var(--success)]" : "bg-[var(--warning)]"
              )}
            />
            {env?.detected
              ? env.scoopVersion
                ? `Scoop ${env.scoopVersion}`
                : "Scoop 就绪"
              : "未检测到 Scoop"}
          </button>
        </div>
      </div>

      {/* Center: Bazaar Segmented ViewSwitcher */}
      <nav
        onMouseDown={stopDrag}
        className="flex items-center gap-1 rounded-2xl border p-1"
        style={{
          backgroundColor: "var(--bg-subtle)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={cn(
                "relative flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                active
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {active && (
                <motion.span
                  layoutId="header-nav-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl shadow-xs"
                  style={{
                    backgroundColor: "var(--bg-card)",
                    border: "1px solid var(--border-subtle)",
                  }}
                />
              )}
              <span className="relative z-10 flex items-center gap-1.5">
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.id === "installed" && updatableCount > 0 && (
                  <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.2 text-[10px] font-semibold text-white">
                    {updatableCount}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Right: Quick Search, Theme Toggle, Task Queue Pill, Window Buttons */}
      <div className="flex min-w-[200px] items-center justify-end gap-1.5">
        <button
          type="button"
          onMouseDown={stopDrag}
          onClick={() => setCommandPaletteOpen(true)}
          title="快捷搜索与命令 (Ctrl+K)"
          className="inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          style={{
            backgroundColor: "var(--bg-card)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Ctrl+K</span>
        </button>

        <button
          type="button"
          onMouseDown={stopDrag}
          onClick={handleToggleTheme}
          title={effectiveTheme === "dark" ? "切换为浅色主题" : "切换为深色主题"}
          className="flex h-8 w-8 items-center justify-center rounded-xl border text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          style={{
            backgroundColor: "var(--bg-card)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {effectiveTheme === "dark" ? (
            <Sun className="h-3.5 w-3.5" />
          ) : (
            <Moon className="h-3.5 w-3.5" />
          )}
        </button>

        {/* Bazaar Progress Drawer Trigger Pill */}
        <button
          type="button"
          onMouseDown={stopDrag}
          onClick={() => setQueueDrawerOpen(!queueDrawerOpen)}
          title="打开任务队列与实时终端"
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors",
            queueDrawerOpen || activeTasksCount > 0
              ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          )}
          style={
            queueDrawerOpen || activeTasksCount > 0
              ? undefined
              : {
                  backgroundColor: "var(--bg-card)",
                  borderColor: "var(--border-subtle)",
                }
          }
        >
          {hasRunning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Activity className="h-3.5 w-3.5" />
          )}
          <span>队列</span>
          {tasks.length > 0 && (
            <span className="rounded-full bg-[var(--accent)] px-1.5 text-[10px] font-semibold text-white">
              {activeTasksCount > 0 ? activeTasksCount : tasks.length}
            </span>
          )}
        </button>

        <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

        {/* Window Controls */}
        <div className="flex items-center gap-0.5" onMouseDown={stopDrag}>
          <button
            type="button"
            onClick={handleMinimize}
            title="最小化"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleMaximize}
            title={isMaximized ? "还原窗口" : "最大化"}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <Square className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            title="关闭"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--danger)] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
