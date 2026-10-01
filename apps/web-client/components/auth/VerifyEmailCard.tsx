"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { ResendVerification } from "@/components/auth/ResendVerification";

/**
 * Trang đích của link trong mail xác minh. Chỉ xác minh khi người dùng bấm nút (POST), không tự chạy
 * lúc mở trang: trình quét link của hộp thư mở link trước người dùng và sẽ dùng mất token.
 * Xác minh xong là đã đăng nhập (gateway đặt cookie) → sang trang đặt mục tiêu để lập lộ trình.
 */
export function VerifyEmailCard({ token }: { token: string }) {
  const router = useRouter();
  const { refreshAuth } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    token ? null : "Link xác minh không hợp lệ",
  );

  async function handleVerify() {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || "Link xác minh không hợp lệ hoặc đã hết hạn");
        return;
      }
      await refreshAuth();
      toast.success("Xác minh email thành công");
      // Tài khoản vừa kích hoạt nên chưa có mục tiêu thi
      router.replace("/goal-setting");
    } catch {
      setError("Có lỗi xảy ra, vui lòng thử lại");
    } finally {
      setLoading(false);
    }
  }

  if (error) {
    return (
      <div className="space-y-4">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">Không xác minh được email</h1>
          <p className="text-sm text-muted-foreground">{error}</p>
        </div>
        <ResendVerification hint="Nhập email đã đăng ký để nhận link xác minh mới." />
        <Button
          variant="ghost"
          className="w-full"
          render={<Link href="/login" />}
          nativeButton={false}
        >
          Về trang đăng nhập
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-center">
      <MailCheck className="mx-auto size-10 text-primary" />
      <div className="space-y-1">
        <h1 className="text-lg font-semibold">Xác nhận email của bạn</h1>
        <p className="text-sm text-muted-foreground">
          Bấm nút bên dưới để kích hoạt tài khoản. Bạn sẽ được đăng nhập và đặt mục tiêu ngay.
        </p>
      </div>
      <Button className="w-full" onClick={handleVerify} disabled={loading}>
        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Xác nhận email
      </Button>
    </div>
  );
}
