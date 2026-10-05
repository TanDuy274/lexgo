import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import { ChevronRight, CircleAlert } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Source } from "./data";

/** Một khối của Tổng quan: tiêu đề + mô tả một dòng, liên kết "xem thêm" bên phải. */
export function Panel({
  title,
  description,
  href,
  hrefLabel = "Xem chi tiết",
  action,
  className,
  children,
}: {
  title: string;
  description?: ReactNode;
  href?: string;
  hrefLabel?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/8 shadow-card", className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-base font-bold">{title}</h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {action}
        {href && (
          <Link
            href={href}
            className="inline-flex items-center gap-0.5 rounded-md text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            {hrefLabel}
            <ChevronRight className="size-3.5" />
          </Link>
        )}
      </header>
      {children}
    </section>
  );
}

/** Nhãn nhóm khối (Học tập · Trợ lý AI · Nội dung) */
export function SectionLabel({ icon: Icon, children }: { icon: ComponentType<{ className?: string }>; children: ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 pt-2 text-xs font-bold tracking-wider text-muted-foreground uppercase">
      <Icon className="size-4" />
      {children}
    </h2>
  );
}

/**
 * Hiện nội dung khi nguồn đã có dữ liệu; đang tải lần đầu → skeleton; lỗi → một dòng nói rõ dịch vụ nào.
 */
export function Loaded<T>({
  source,
  service,
  skeleton = "h-40",
  children,
}: {
  source: Source<T>;
  service: string;
  skeleton?: string;
  children: (data: T) => ReactNode;
}) {
  if (source === undefined) return <Skeleton className={cn("w-full", skeleton)} />;
  if (source.error !== undefined)
    return (
      <p className="flex items-start gap-2 rounded-lg bg-destructive/6 px-3 py-2.5 text-sm text-destructive">
        <CircleAlert className="mt-0.5 size-4 shrink-0" />
        <span>
          Không tải được số liệu từ <b>{service}</b>
          {source.error ? ` (lỗi ${source.error})` : " (không kết nối được)"}.
        </span>
      </p>
    );
  return <>{children(source.data)}</>;
}

/** Trạng thái trống gọn trong khối: vì sao trống + việc làm ra dữ liệu */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{children}</p>;
}
