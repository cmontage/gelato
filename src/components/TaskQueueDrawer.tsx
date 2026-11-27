import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle2,
  Clock,
  Copy,
  Eraser,
  Loader2,
  RotateCcw,
  Square,
  Terminal,
  X,
  XCircle,
} from "lucide-react";
import { cn, parseAnsiLine } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import type { QueueTask } from "@/types/scoop";

export function TaskQueueDrawer() {
  const open = useAppStore((s) => s.queueDrawerOpen);
  const setOpen = useAppStore((s) => s.setQueueDrawerOpen);
  const tasks = useAppStore((s) => s.tasks);
  const selectedTaskId = useAppStore((s) => s.selectedTaskId);
  const setSelectedTaskId = useAppStore((s) => s.setSelectedTaskId);
  const cancelTask = useAppStore((s) => s.cancelTask);
  const retryTask = useAppStore((s) => s.retryTask);
  const clearFinishedTasks = useAppStore((s) => s.clearFinishedTasks);
  const addToast = useAppStore((s) => s.addToast);

  const [autoScroll, setAutoScroll] = useState(true);
  const logContainerRef = useRef<HTMLDivElement>(null);

  const activeTask = useMemo(() => {
    if (selectedTaskId) {
      const found = tasks.find((t) => t.id === selectedTaskId);
      if (found) return found;
    }
    return (
      tasks.find((t) => t.status === "running") ??
      tasks[tasks.length - 1] ??
      null
    );
  }, [tasks, selectedTaskId]);

  useEffect(() => {
    if (!autoScroll || !logContainerRef.current) return;
    logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
  }, [activeTask?.logs.length, autoScroll, open]);

  const handleCopyLogs = async () => {
    if (!activeTask) return;
    const text = activeTask.logs.map((l) => l.text).join("\n");
    await navigator.clipboard.writeText(text);
    addToast("已复制任务日志", "success");
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/25"
          />

          <motion.aside
            initial={{ x: 420 }}
            animate={{ x: 0 }}
            exit={{ x: 420 }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className="relative z-10 flex h-full w-full max-w-[480px] flex-col border-l shadow-2xl"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            {/* Header */}
            <div
              className="flex shrink-0 items-center justify-between border-b px-4 py-3.5"
              style={{
                backgroundColor: "var(--bg-header)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[var(--accent)]" />
                <span className="text-sm font-bold text-[var(--text-primary)]">
                  后台任务队列 ({tasks.length})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {tasks.some((t) =>
                  ["success", "failed", "cancelled"].includes(t.status)
                ) && (
                  <button
                    type="button"
                    onClick={() => void clearFinishedTasks()}
                    title="清除已完成记录"
                    className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>清理记录</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Task List */}
            <div className="max-h-[44%] shrink-0 overflow-y-auto border-b p-3 space-y-2">
              {tasks.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                  暂无队列任务，在商店或已安装页面触发安装、更新或切换版本时会显示在此处
                </div>
              ) : (
                [...tasks].reverse().map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    selected={activeTask?.id === task.id}
                    onSelect={() => setSelectedTaskId(task.id)}
                    onCancel={() => void cancelTask(task.id)}
                    onRetry={() => void retryTask(task.id)}
                  />
                ))
              )}
            </div>

            {/* Live Terminal Output */}
            <div className="flex min-h-0 flex-1 flex-col bg-zinc-950 text-zinc-100">
              <div className="flex shrink-0 items-center justify-between border-b border-zinc-800 px-3.5 py-2 text-[11px] text-zinc-400">
                <span className="truncate font-mono">
                  {activeTask ? activeTask.commandPreview : "实时输出终端"}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <label className="flex cursor-pointer items-center gap-1">
                    <input
                      type="checkbox"
                      checked={autoScroll}
                      onChange={() => setAutoScroll((v) => !v)}
                      className="accent-[var(--accent)]"
                    />
                    <span>自动滚动</span>
                  </label>
                  {activeTask && (
                    <button
                      type="button"
                      onClick={() => void handleCopyLogs()}
                      className="inline-flex items-center gap-1 rounded bg-zinc-800 px-2 py-0.5 text-zinc-300 hover:bg-zinc-700"
                    >
                      <Copy className="h-3 w-3" />
                      <span>复制</span>
                    </button>
                  )}
                </div>
              </div>

              <div
                ref={logContainerRef}
                className="selectable flex-1 overflow-y-auto p-3 font-mono text-[11.5px] leading-relaxed"
              >
                {!activeTask ? (
                  <div className="text-zinc-500">选择一个任务以查看实时输出...</div>
                ) : activeTask.logs.length === 0 ? (
                  <div className="text-zinc-500">等待进程输出...</div>
                ) : (
                  activeTask.logs.map((line, i) => {
                    const segs = parseAnsiLine(line.text);
                    return (
                      <div
                        key={i}
                        className={cn(
                          "whitespace-pre-wrap break-all",
                          line.stream === "system" && "text-sky-400",
                          line.stream === "stderr" && "text-rose-400"
                        )}
                      >
                        {segs.map((seg, j) => (
                          <span
                            key={j}
                            className={cn(
                              seg.colorClass,
                              seg.bold && "font-semibold"
                            )}
                          >
                            {seg.text}
                          </span>
                        ))}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

function TaskRow({
  task,
  selected,
  onSelect,
  onCancel,
  onRetry,
}: {
  task: QueueTask;
  selected: boolean;
  onSelect: () => void;
  onCancel: () => void;
  onRetry: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => e.key === "Enter" && onSelect()}
      className={cn(
        "flex cursor-pointer items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 transition-colors",
        selected
          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
          : "border-[var(--border-subtle)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)]"
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <TaskStatusIcon status={task.status} />
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
            {task.title}
          </div>
          <div className="truncate font-mono text-[10.5px] text-[var(--text-muted)]">
            {task.errorMessage ?? task.commandPreview}
          </div>
        </div>
      </div>

      <div
        className="flex shrink-0 items-center gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        {(task.status === "pending" || task.status === "running") && (
          <button
            type="button"
            onClick={onCancel}
            title="取消任务"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--danger)] hover:bg-[var(--danger-soft)]"
          >
            <Square className="h-3 w-3 fill-current" />
          </button>
        )}
        {(task.status === "failed" || task.status === "cancelled") && (
          <button
            type="button"
            onClick={onRetry}
            title="重新执行"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--accent)] hover:bg-[var(--accent-soft)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

function TaskStatusIcon({ status }: { status: QueueTask["status"] }) {
  switch (status) {
    case "running":
      return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--accent)]" />;
    case "pending":
      return <Clock className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />;
    case "success":
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success)]" />;
    case "failed":
    case "cancelled":
      return <XCircle className="h-4 w-4 shrink-0 text-[var(--danger)]" />;
  }
}
