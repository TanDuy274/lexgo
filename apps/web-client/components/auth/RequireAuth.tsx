"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth";

/**
 * Chặn trang cần đăng nhập (làm bài, xem kết quả, lịch sử): khách bị chuyển tới /login?next=<trang hiện tại>.
 * Chặn ở client chứ không ở proxy: cookie refresh_token chỉ gửi tới /api/auth/refresh, nên server không biết
 * phiên còn sống khi access_token (15 phút) đã hết hạn; useAuth thì tự refresh qua apiFetch.
 */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { session, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (isLoading || session) return;
    // Đọc query lúc chuyển hướng (không dùng useSearchParams để khỏi bọc Suspense ở mọi layout)
    const next = pathname + window.location.search;
    router.replace(`/login?next=${encodeURIComponent(next)}`);
  }, [isLoading, session, pathname, router]);

  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  return <>{children}</>;
}
