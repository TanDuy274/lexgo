import Link from "next/link";
import { TrendingDown, TrendingUp } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

export type SkillRow = {
  id: string;
  name: string;
  /** Mức thành thạo 0–100. */
  value: number;
  href?: string;
  /** Thay đổi 7 ngày (điểm %), chỉ truyền khi có lịch sử thật. */
  trend?: number | null;
};

/** Dưới ngưỡng này tô `warning` (cần ưu tiên). */
export const PRIORITY_THRESHOLD = 50;

/**
 * Danh sách mức thành thạo: tên · thanh · %. Dưới 50% tô warning, còn lại primary.
 */
export function SkillList({
  rows,
  showLegend = true,
}: {
  rows: SkillRow[];
  showLegend?: boolean;
}) {
  const hasTrend = rows.some((r) => r.trend != null);
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r) => {
        const low = r.value < PRIORITY_THRESHOLD;
        const name = (
          <span className="text-sm leading-5 font-semibold text-pretty">{r.name}</span>
        );
        return (
          <div
            key={r.id}
            className={cn(
              "grid items-center gap-4",
              hasTrend
                ? "grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_48px_56px]"
                : "grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_48px]",
            )}
          >
            {r.href ? (
              <Link href={r.href} className="min-w-0 hover:underline">
                {name}
              </Link>
            ) : (
              name
            )}
            <Progress
              value={r.value}
              aria-label={`${r.name}: ${Math.round(r.value)}%`}
              className={cn(
                "[&_[data-slot=progress-track]]:h-2",
                low && "[&_[data-slot=progress-indicator]]:bg-warning",
              )}
            />
            <span className="text-right text-sm font-bold tabular-nums">
              {Math.round(r.value)}%
            </span>
            {hasTrend && <Trend value={r.trend} />}
          </div>
        );
      })}
      {showLegend && (
        <div className="flex flex-wrap gap-4 pt-1 text-xs font-semibold text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-warning" />
            Dưới {PRIORITY_THRESHOLD}%: nên ưu tiên
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-primary" />
            Từ {PRIORITY_THRESHOLD}%
          </span>
        </div>
      )}
    </div>
  );
}

function Trend({ value }: { value?: number | null }) {
  if (value == null) return <span />;
  const up = value >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span
      className={cn(
        "flex items-center justify-end gap-1 text-xs font-bold tabular-nums",
        up ? "text-foreground" : "text-destructive",
      )}
    >
      <Icon className={cn("size-3.5", up && "text-success")} />
      {up ? "+" : ""}
      {Math.round(value)}
    </span>
  );
}
