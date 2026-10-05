"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileCard, type Profile } from "./ProfileCard";
import { PasswordCard } from "./PasswordCard";

/** Trang /account: tải hồ sơ một lần; hai khối Hồ sơ và Đổi mật khẩu dùng chung */
export function AccountSettings() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch("/api/user-svc/users/me")
      .then(async (res) => (res.ok ? setProfile(await res.json()) : setError("Không tải được hồ sơ")))
      .catch(() => setError("Không tải được hồ sơ"));
  }, []);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!profile) return <Skeleton className="h-64 w-full rounded-2xl" />;
  return (
    <>
      <ProfileCard profile={profile} onSaved={setProfile} />
      {/* Đặt mật khẩu lần đầu (tài khoản Google) xong thì khối đổi sang "Đổi mật khẩu" */}
      <PasswordCard hasPassword={profile.hasPassword} onChanged={() => setProfile({ ...profile, hasPassword: true })} />
    </>
  );
}
