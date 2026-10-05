"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toAvatarDataUrl } from "./avatar-image";

export type Profile = {
  id: string;
  username: string;
  email: string;
  fullName: string | null;
  avatarUrl: string | null;
  hasPassword: boolean;
  providers: string[];
  createdAt: string;
};

/** Thông báo lỗi của API: class-validator trả mảng, các lỗi khác trả chuỗi */
export async function errorMessage(res: Response, fallback: string) {
  const data = await res.json().catch(() => ({}));
  if (Array.isArray(data.message)) return data.message.join(". ");
  return data.message || fallback;
}

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .map((s) => s[0])
    .filter(Boolean)
    .slice(-2)
    .join("")
    .toUpperCase();

/** Hồ sơ: ảnh đại diện + họ tên. Tên đăng nhập và email chỉ xem (đổi email cần xác minh lại, chưa hỗ trợ). */
export function ProfileCard({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const { reloadSession } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fullName, setFullName] = useState(profile.fullName ?? "");
  // undefined: giữ ảnh hiện tại · null: bỏ ảnh · chuỗi: ảnh mới (data URL, chưa tải lên)
  const [newAvatar, setNewAvatar] = useState<string | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shownAvatar = newAvatar === undefined ? profile.avatarUrl : newAvatar;
  const dirty = newAvatar !== undefined || fullName.trim() !== (profile.fullName ?? "");

  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      setNewAvatar(await toAvatarDataUrl(file));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim()) {
      setError("Họ và tên không được để trống");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let avatarUrl: string | null | undefined = undefined;
      if (typeof newAvatar === "string") {
        const up = await apiFetch("/api/content-svc/upload/avatar", {
          method: "POST",
          body: JSON.stringify({ image: newAvatar }),
        });
        if (!up.ok) throw new Error(await errorMessage(up, "Không tải được ảnh lên"));
        avatarUrl = (await up.json()).url;
      } else if (newAvatar === null) {
        avatarUrl = null;
      }
      const res = await apiFetch("/api/user-svc/users/me", {
        method: "PATCH",
        body: JSON.stringify({ fullName: fullName.trim(), ...(avatarUrl !== undefined ? { avatarUrl } : {}) }),
      });
      if (!res.ok) throw new Error(await errorMessage(res, "Không lưu được hồ sơ"));
      onSaved(await res.json());
      setNewAvatar(undefined);
      await reloadSession(); // thanh trên cùng hiện tên / ảnh mới
      toast.success("Đã lưu hồ sơ");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-6 rounded-2xl border bg-card p-6">
      <div>
        <h2 className="text-lg font-semibold">Hồ sơ</h2>
        <p className="text-sm text-muted-foreground">Tên và ảnh hiển thị trên Lexgo.</p>
      </div>

      <div className="flex flex-wrap items-center gap-5">
        <Avatar className="size-20">
          {shownAvatar && <AvatarImage src={shownAvatar} alt="Ảnh đại diện" />}
          <AvatarFallback className="bg-primary text-xl text-primary-foreground">
            {initialsOf(fullName || profile.username) || "U"}
          </AvatarFallback>
        </Avatar>
        <div className="flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pickFile} />
          <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
            <Camera /> {shownAvatar ? "Đổi ảnh" : "Tải ảnh lên"}
          </Button>
          {shownAvatar && (
            <Button type="button" variant="ghost" onClick={() => setNewAvatar(null)}>
              <Trash2 /> Bỏ ảnh
            </Button>
          )}
        </div>
        <p className="w-full text-xs text-muted-foreground">PNG, JPEG hoặc WebP. Ảnh được cắt vuông và thu nhỏ trước khi tải lên.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="profile-name">Họ và tên</Label>
          <Input id="profile-name" value={fullName} maxLength={100} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="profile-username">Tên đăng nhập</Label>
          <Input id="profile-username" value={profile.username} disabled />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="profile-email">Email</Label>
          <Input id="profile-email" value={profile.email} disabled />
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        {dirty && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setNewAvatar(undefined);
              setFullName(profile.fullName ?? "");
              setError(null);
            }}
          >
            Hủy thay đổi
          </Button>
        )}
        <Button type="submit" disabled={!dirty || saving}>
          {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
          Lưu hồ sơ
        </Button>
      </div>
    </form>
  );
}
