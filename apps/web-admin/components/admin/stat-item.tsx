"use client";

import { cn } from "@/lib/utils";

/** Một số trong dải số liệu đầu trang danh sách admin; có onClick thì bấm để lọc theo số đó. */
export function StatItem({
  value,
  label,
  warn,
  active,
  onClick,
}: {
  value?: number;
  label: string;
  warn?: boolean;
  active?: boolean;
  onClick?: () => void;
}) {
  const content = (
    <>
      <b className="font-semibold text-foreground tabular-nums">{value ?? "–"}</b>
      <span className="text-muted-foreground">{label}</span>
      {warn && !!value && <span className="size-1.5 -translate-y-0.5 rounded-full bg-warning" />}
    </>
  );
  if (!onClick) return <span className="flex items-baseline gap-1.5">{content}</span>;
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex cursor-pointer items-baseline gap-1.5 rounded-md px-1.5 py-0.5 transition-colors hover:bg-muted",
        active && "bg-primary/10",
      )}
    >
      {content}
    </button>
  );
}
