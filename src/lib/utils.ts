import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatRelativeDate(iso: string | null | undefined): string {
  if (!iso) return "未知";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "未知";
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "刚刚";
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return date.toLocaleDateString("zh-CN");
}

const BAZAAR_PALETTES = [
  { bg: "from-sky-500/20 to-blue-600/20", text: "text-blue-600 dark:text-sky-300", border: "border-blue-500/20" },
  { bg: "from-emerald-500/20 to-teal-600/20", text: "text-emerald-600 dark:text-emerald-300", border: "border-emerald-500/20" },
  { bg: "from-violet-500/20 to-indigo-600/20", text: "text-violet-600 dark:text-violet-300", border: "border-violet-500/20" },
  { bg: "from-amber-500/20 to-orange-600/20", text: "text-amber-700 dark:text-amber-300", border: "border-amber-500/20" },
  { bg: "from-rose-500/20 to-pink-600/20", text: "text-rose-600 dark:text-rose-300", border: "border-rose-500/20" },
  { bg: "from-cyan-500/20 to-teal-600/20", text: "text-cyan-700 dark:text-cyan-300", border: "border-cyan-500/20" },
];

export function getAppPalette(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return BAZAAR_PALETTES[hash % BAZAAR_PALETTES.length];
}

export interface AnsiSegment {
  text: string;
  colorClass?: string;
  bold?: boolean;
}

const ANSI_CODE_CLASS: Record<number, string> = {
  30: "text-zinc-500",
  31: "text-rose-400",
  32: "text-emerald-400",
  33: "text-amber-300",
  34: "text-sky-400",
  35: "text-purple-400",
  36: "text-cyan-300",
  37: "text-zinc-200",
  90: "text-zinc-400",
  91: "text-rose-300",
  92: "text-emerald-300",
  93: "text-amber-200",
  94: "text-sky-300",
  95: "text-purple-300",
  96: "text-cyan-200",
  97: "text-white",
};

export function parseAnsiLine(input: string): AnsiSegment[] {
  const regex = /\x1b\[([0-9;]*)m/g;
  const segments: AnsiSegment[] = [];
  let lastIndex = 0;
  let currentColor: string | undefined;
  let bold = false;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: input.slice(lastIndex, match.index),
        colorClass: currentColor,
        bold,
      });
    }
    const codes = (match[1] || "0")
      .split(";")
      .map((s) => Number.parseInt(s, 10))
      .filter((n) => !Number.isNaN(n));
    for (const code of codes) {
      if (code === 0) {
        currentColor = undefined;
        bold = false;
      } else if (code === 1) {
        bold = true;
      } else if (code === 39) {
        currentColor = undefined;
      } else if (ANSI_CODE_CLASS[code]) {
        currentColor = ANSI_CODE_CLASS[code];
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({
      text: input.slice(lastIndex),
      colorClass: currentColor,
      bold,
    });
  }

  if (segments.length === 0) {
    segments.push({ text: input });
  }
  return segments;
}
