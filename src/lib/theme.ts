import type { ThemeMode } from "@/types/scoop";
import { getCurrentWindow } from "@tauri-apps/api/window";

let mediaListenerAttached = false;
let currentMode: ThemeMode = "system";

export function resolveEffectiveTheme(mode: ThemeMode): "light" | "dark" {
  if (mode === "light" || mode === "dark") return mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export async function applyTheme(mode: ThemeMode): Promise<void> {
  currentMode = mode;
  const effective = resolveEffectiveTheme(mode);
  const root = document.documentElement;
  if (effective === "dark") {
    root.classList.add("dark");
    root.style.colorScheme = "dark";
  } else {
    root.classList.remove("dark");
    root.style.colorScheme = "light";
  }

  try {
    const win = getCurrentWindow();
    await win.setTheme(mode === "system" ? null : effective);
  } catch {
    // Ignore when running outside Tauri webview during preview
  }

  if (!mediaListenerAttached) {
    mediaListenerAttached = true;
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (currentMode === "system") {
        void applyTheme("system");
      }
    });
  }
}
