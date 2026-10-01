"use client";

import { useState } from "react";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Ô nhập email + nút gửi lại mail xác minh (trang đăng nhập và trang /verify-email dùng chung) */
export function ResendVerification({
  initialEmail = "",
  hint,
}: {
  initialEmail?: string;
  hint: string;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [sending, setSending] = useState(false);

  async function handleResend() {
    const value = email.trim();
    if (!z.string().email().safeParse(value).success) {
      toast.error("Vui lòng nhập email đã dùng để đăng ký");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) toast.success(data.message || "Đã gửi lại email xác minh");
      else toast.error(data.message || "Không gửi được email, vui lòng thử lại");
    } catch {
      toast.error("Có lỗi xảy ra, vui lòng thử lại");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-border/60 bg-muted/40 p-3">
      <p className="text-xs text-muted-foreground">{hint}</p>
      <div className="flex gap-2">
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email đã đăng ký"
          aria-label="Email đã đăng ký"
        />
        <Button type="button" variant="outline" onClick={handleResend} disabled={sending}>
          {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Gửi lại
        </Button>
      </div>
    </div>
  );
}
