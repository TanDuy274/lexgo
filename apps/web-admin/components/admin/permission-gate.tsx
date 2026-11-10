"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/lib/current-user";
import { can, pagePermission } from "@/lib/permissions";

/**
 * Chặn trang cần quyền khi gõ thẳng URL (menu đã ẩn mục không có quyền). Chỉ là trải nghiệm:
 * backend vẫn trả 403 cho mọi API mà vai trò không có quyền.
 */
export function PermissionGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const user = useCurrentUser();
  const required = pagePermission(pathname);

  if (!required) return <>{children}</>;
  if (user === undefined) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (can(user, required)) return <>{children}</>;

  return (
    <div className="flex max-w-lg flex-col items-start gap-3 rounded-xl border bg-card p-6">
      <span className="grid size-10 place-items-center rounded-lg bg-muted text-destructive">
        <ShieldAlert className="size-5" />
      </span>
      <h1 className="font-display text-lg font-bold">Bạn không có quyền xem trang này</h1>
      <p className="text-sm text-muted-foreground">
        Vai trò của bạn chưa được cấp quyền <code className="rounded bg-muted px-1 font-mono text-xs">{required}</code>.
        Nhờ quản trị viên cấp thêm ở Hệ thống → Phân quyền nếu cần.
      </p>
      <Button variant="outline" size="sm" render={<Link href="/dashboard" />} nativeButton={false}>
        Về Tổng quan
      </Button>
    </div>
  );
}
