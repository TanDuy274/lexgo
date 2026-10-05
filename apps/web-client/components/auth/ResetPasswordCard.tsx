"use client";

import Link from "next/link";
import { useState } from "react";
import { z } from "zod";
import { CircleCheck, KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiMessage } from "@/components/auth/ForgotPasswordCard";

const schema = z
  .object({
    password: z.string().min(6, "Mật khẩu tối thiểu 6 ký tự").max(72, "Mật khẩu tối đa 72 ký tự"),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Mật khẩu nhập lại không khớp",
    path: ["confirmPassword"],
  });

/**
 * Trang đích của link trong mail quên mật khẩu: đặt mật khẩu mới. Không tự đăng nhập; backend thu hồi
 * mọi phiên cũ (ai đang giữ phiên của tài khoản này đều bị đăng xuất).
 */
export function ResetPasswordCard({ token }: { token: string }) {
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [linkError, setLinkError] = useState<string | null>(token ? null : "Link đặt lại mật khẩu không hợp lệ");
  const [done, setDone] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = schema.safeParse({
      password: String(form.get("password") ?? ""),
      confirmPassword: String(form.get("confirmPassword") ?? ""),
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      parsed.error.issues.forEach((i) => (next[i.path[0] as string] = i.message));
      setErrors(next);
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...parsed.data }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setDone(apiMessage(data, "Đã đặt mật khẩu mới"));
      // 401: token sai / hết hạn / đã dùng → phải xin link mới; lỗi khác (429, 409) thì sửa và thử lại
      else if (res.status === 401) setLinkError(apiMessage(data, "Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn"));
      else setErrors({ form: apiMessage(data, "Không đặt được mật khẩu, vui lòng thử lại") });
    } catch {
      setErrors({ form: "Có lỗi xảy ra, vui lòng thử lại" });
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <CircleCheck className="mx-auto size-10 text-primary" />
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">Đã đổi mật khẩu</h1>
          <p className="text-sm text-muted-foreground">{done}</p>
        </div>
        <Button className="w-full" render={<Link href="/login" />} nativeButton={false}>
          Đăng nhập
        </Button>
      </div>
    );
  }

  if (linkError) {
    return (
      <div className="space-y-4">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">Không đặt lại được mật khẩu</h1>
          <p className="text-sm text-muted-foreground">{linkError}</p>
        </div>
        <Button className="w-full" render={<Link href="/forgot-password" />} nativeButton={false}>
          Gửi link mới
        </Button>
        <Button variant="ghost" className="w-full" render={<Link href="/login" />} nativeButton={false}>
          Về trang đăng nhập
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1 text-center">
        <KeyRound className="mx-auto size-10 text-primary" />
        <h1 className="text-lg font-semibold">Đặt mật khẩu mới</h1>
        <p className="text-sm text-muted-foreground">Sau khi đổi, bạn sẽ bị đăng xuất khỏi mọi thiết bị đang đăng nhập.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="new-password">Mật khẩu mới</Label>
        <Input id="new-password" name="password" type="password" autoComplete="new-password" placeholder="••••••••" autoFocus />
        {errors.password && <p className="text-xs text-destructive">{errors.password}</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm-password">Nhập lại mật khẩu mới</Label>
        <Input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" placeholder="••••••••" />
        {errors.confirmPassword && <p className="text-xs text-destructive">{errors.confirmPassword}</p>}
      </div>
      {errors.form && <p className="text-sm text-destructive">{errors.form}</p>}
      <Button type="submit" className="w-full" disabled={loading}>
        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Đặt mật khẩu mới
      </Button>
    </form>
  );
}
