"use client";

import { useEffect, useState } from "react";
import { fetchApi } from "@/lib/api";

/** Payload JWT mà gateway trả ở /auth/me (`permissions`: quyền theo ma trận vai trò–quyền, xem lib/permissions.ts). */
export type CurrentUser = { sub: string; username: string; roles: string[]; permissions?: string[] };

/** `undefined`: đang tải; `null`: không lấy được (chưa đăng nhập / lỗi). */
export function useCurrentUser() {
  const [user, setUser] = useState<CurrentUser | null | undefined>(undefined);
  useEffect(() => {
    fetchApi("/auth/me")
      .then((u) => setUser(u?.sub ? u : null))
      .catch(() => setUser(null));
  }, []);
  return user;
}

export function roleLabel(roles?: string[]) {
  if (!roles) return "";
  if (roles.includes("admin")) return "Quản trị viên";
  if (roles.includes("content_manager")) return "Biên tập nội dung";
  return roles.join(", ");
}
