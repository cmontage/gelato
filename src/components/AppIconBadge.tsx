import { cn, getAppPalette } from "@/lib/utils";

interface AppIconBadgeProps {
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function AppIconBadge({ name, size = "md", className }: AppIconBadgeProps) {
  const palette = getAppPalette(name);
  const label = name.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "").slice(0, 2).toUpperCase() || "SC";

  const sizeClass =
    size === "lg"
      ? "h-16 w-16 rounded-[20px] text-xl"
      : size === "sm"
      ? "h-9 w-9 rounded-xl text-xs"
      : "h-12 w-12 rounded-2xl text-sm";

  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center border bg-gradient-to-br font-bold tracking-tight shadow-xs",
        palette.bg,
        palette.text,
        palette.border,
        sizeClass,
        className
      )}
    >
      <span>{label}</span>
    </div>
  );
}
