import { cn } from "@/lib/utils";
import type { ReviewStatus } from "@/lib/content";

const REVIEW: Record<ReviewStatus, { label: string; dot: string }> = {
  draft: { label: "Nháp", dot: "bg-muted-foreground" },
  approved: { label: "Đã duyệt", dot: "bg-success" },
  pending: { label: "Chờ duyệt", dot: "bg-warning" },
  rejected: { label: "Trả lại", dot: "bg-destructive" },
};

/** Một kiểu nhãn trạng thái cho mọi trang admin: chấm màu + chữ. */
export function ReviewBadge({ status, className }: { status: ReviewStatus; className?: string }) {
  const s = REVIEW[status] ?? REVIEW.pending;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap", className)}>
      <span className={cn("size-2 shrink-0 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

/** Ô trống cần bổ sung (nhãn, giải thích…): viền đứt màu cảnh báo. */
export function MissingChip({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className="inline-flex h-5 items-center rounded-md border border-dashed border-warning px-1.5 text-[11px] font-semibold whitespace-nowrap text-warning-foreground"
    >
      {children}
    </span>
  );
}
