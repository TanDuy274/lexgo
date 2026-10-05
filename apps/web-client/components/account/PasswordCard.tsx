"use client";

import { useState } from "react";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "./ProfileCard";

const schema = z
  .object({
    currentPassword: z.string(),
    newPassword: z.string().min(6, "Mật khẩu mới tối thiểu 6 ký tự").max(72, "Mật khẩu mới tối đa 72 ký tự"),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Mật khẩu nhập lại không khớp",
    path: ["confirmPassword"],
  });

/**
 * Đổi mật khẩu khi đang đăng nhập. Tài khoản chỉ đăng nhập Google (`hasPassword = false`) thì đặt mật khẩu lần đầu,
 * không cần mật khẩu hiện tại. Xong: các thiết bị khác bị đăng xuất, thiết bị này vẫn đăng nhập (gateway đặt cookie mới).
 */
export function PasswordCard({ hasPassword, onChanged }: { hasPassword: boolean; onChanged: () => void }) {
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const parsed = schema.safeParse({
      currentPassword: String(form.get("currentPassword") ?? ""),
      newPassword: String(form.get("newPassword") ?? ""),
      confirmPassword: String(form.get("confirmPassword") ?? ""),
    });
    const next: Record<string, string> = {};
    if (!parsed.success) parsed.error.issues.forEach((i) => (next[i.path[0] as string] = i.message));
    if (hasPassword && !String(form.get("currentPassword") ?? "")) next.currentPassword = "Vui lòng nhập mật khẩu hiện tại";
    setErrors(next);
    if (!parsed.success || Object.keys(next).length) return;

    setSaving(true);
    try {
      const res = await apiFetch("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify(hasPassword ? parsed.data : { ...parsed.data, currentPassword: undefined }),
      });
      if (!res.ok) {
        const message = await errorMessage(res, "Không đổi được mật khẩu");
        setErrors(res.status === 400 && /hiện tại/.test(message) ? { currentPassword: message } : { form: message });
        return;
      }
      formEl.reset();
      toast.success(hasPassword ? "Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất." : "Đã đặt mật khẩu");
      onChanged();
    } catch {
      setErrors({ form: "Có lỗi xảy ra, vui lòng thử lại" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6 rounded-2xl border bg-card p-6">
      <div>
        <h2 className="text-lg font-semibold">{hasPassword ? "Đổi mật khẩu" : "Đặt mật khẩu"}</h2>
        <p className="text-sm text-muted-foreground">
          {hasPassword
            ? "Sau khi đổi, các thiết bị khác đang đăng nhập sẽ bị đăng xuất."
            : "Tài khoản đang đăng nhập bằng Google. Đặt mật khẩu để đăng nhập được cả bằng email và mật khẩu."}
        </p>
      </div>
      <div className="grid gap-4">
        {hasPassword && (
          <div className="space-y-1.5">
            <Label htmlFor="current-password">Mật khẩu hiện tại</Label>
            <Input id="current-password" name="currentPassword" type="password" autoComplete="current-password" />
            {errors.currentPassword && <p className="text-xs text-destructive">{errors.currentPassword}</p>}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="new-password">Mật khẩu mới</Label>
            <Input id="new-password" name="newPassword" type="password" autoComplete="new-password" />
            {errors.newPassword && <p className="text-xs text-destructive">{errors.newPassword}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirm-new-password">Nhập lại mật khẩu mới</Label>
            <Input id="confirm-new-password" name="confirmPassword" type="password" autoComplete="new-password" />
            {errors.confirmPassword && <p className="text-xs text-destructive">{errors.confirmPassword}</p>}
          </div>
        </div>
      </div>
      {errors.form && <p className="text-sm text-destructive">{errors.form}</p>}
      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
          {hasPassword ? "Đổi mật khẩu" : "Đặt mật khẩu"}
        </Button>
      </div>
    </form>
  );
}
