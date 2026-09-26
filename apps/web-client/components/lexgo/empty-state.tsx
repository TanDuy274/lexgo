import type { ComponentType, ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Trạng thái trống trong một card: ô icon, một câu nói vì sao trống,
 * một hành động tạo ra dữ liệu. Không bao giờ hiện số mẫu giả.
 */
export function EmptyState({
  icon: Icon,
  message,
  action,
}: {
  /** Icon lucide hoặc icon riêng (CraneIcon), nhận className. */
  icon: ComponentType<{ className?: string }>;
  message: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <span className="grid size-10 place-items-center rounded-lg bg-muted text-primary">
        <Icon className="size-5" />
      </span>
      <p className="text-sm text-muted-foreground">{message}</p>
      {action}
    </div>
  );
}

/** Skeleton dạng danh sách dòng (tên · thanh · số), cùng kích thước SkillList. */
export function RowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Đang tải">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_48px] items-center gap-4"
        >
          <Skeleton className="h-4" />
          <Skeleton className="h-2 rounded-full" />
          <Skeleton className="h-4" />
        </div>
      ))}
    </div>
  );
}
