"use client";

import { useEffect, useState } from "react";
import { fetchApi } from "@/lib/api";

/** Payload JWT mà gateway trả ở /auth/me. */
export type CurrentUser = { sub: string; username: string; roles: string[] };

export function useCurrentUser() {
  const [user, setUser] = useState<CurrentUser | null>(null);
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
