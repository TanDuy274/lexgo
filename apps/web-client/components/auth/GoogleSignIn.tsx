"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/** Thông báo cho /login?error=<mã> mà api-gateway trả về sau luồng Google */
export const GOOGLE_ERRORS: Record<string, string> = {
  google_cancelled: "Bạn đã hủy đăng nhập bằng Google.",
  google_unverified: "Email Google chưa được xác minh, vui lòng dùng tài khoản khác.",
  google_banned: "Tài khoản đã bị khóa.",
  google_unavailable: "Đăng nhập bằng Google hiện chưa được bật.",
  google_failed: "Đăng nhập bằng Google không thành công, vui lòng thử lại.",
};

/**
 * Nút "Tiếp tục với Google": điều hướng cả trang tới api-gateway (không fetch), gateway đưa sang Google
 * rồi quay về `next` với cookie phiên. Gateway chưa cấu hình GOOGLE_CLIENT_ID thì không hiện gì.
 */
export function GoogleSignIn({ next }: { next: string }) {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    fetch("/api/auth/google/enabled")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setEnabled(!!d?.enabled))
      .catch(() => setEnabled(false));
  }, []);

  if (!enabled) return null;

  return (
    <div className="mt-6">
      <div className="mb-4 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        hoặc
        <span className="h-px flex-1 bg-border" />
      </div>
      <Button
        variant="outline"
        className="w-full"
        nativeButton={false}
        render={<a href={`/api/auth/google?next=${encodeURIComponent(next)}`} />}
      >
        <GoogleLogo />
        Tiếp tục với Google
      </Button>
    </div>
  );
}

/** Chữ G nhiều màu theo hướng dẫn thương hiệu của Google cho nút đăng nhập */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="size-4">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
