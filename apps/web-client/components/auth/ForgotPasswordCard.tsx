"use client";

import Link from "next/link";
import { useState } from "react";
import { z } from "zod";
import { KeyRound, Loader2, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Thông báo lỗi của API: class-validator trả mảng, các lỗi khác trả chuỗi */
export function apiMessage(data: { message?: string | string[] }, fallback: string) {
  if (Array.isArray(data.message)) return data.message.join(". ");
  return data.message || fallback;
}

/**
 * Quên mật khẩu: nhập email → gửi link đặt lại. Backend luôn trả cùng một thông báo dù email có tồn tại
 * hay không (không lộ email nào đã đăng ký), nên trang cũng chỉ báo "nếu email đã đăng ký…".
 */
export function ForgotPasswordCard() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = email.trim();
    if (!z.string().email().safeParse(value).success) {
      setError("Vui lòng nhập email đã dùng để đăng ký");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(apiMessage(data, "Không gửi được email, vui lòng thử lại"));
        return;
      }
      setSent(apiMessage(data, "Đã gửi link đặt lại mật khẩu"));
    } catch {
      setError("Có lỗi xảy ra, vui lòng thử lại");
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-4 text-center">
        <MailCheck className="mx-auto size-10 text-primary" />
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">Kiểm tra hộp thư của bạn</h1>
          <p className="text-sm text-muted-foreground">{sent}</p>
          <p className="text-sm text-muted-foreground">Link có hiệu lực trong 30 phút và chỉ dùng được một lần.</p>
        </div>
        <Button variant="outline" className="w-full" onClick={() => setSent(null)}>
          Gửi lại tới email khác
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
        <h1 className="text-lg font-semibold">Quên mật khẩu</h1>
        <p className="text-sm text-muted-foreground">
          Nhập email đã đăng ký, chúng tôi sẽ gửi link để bạn đặt mật khẩu mới.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="forgot-email">Email</Label>
        <Input
          id="forgot-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="john@email.com"
          autoFocus
        />
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
      <Button type="submit" className="w-full" disabled={loading}>
        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Gửi link đặt lại mật khẩu
      </Button>
      <Button variant="ghost" className="w-full" render={<Link href="/login" />} nativeButton={false}>
        Về trang đăng nhập
      </Button>
    </form>
  );
}
