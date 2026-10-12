import { apiFetch } from "./api";

const BASE = "/api/user-svc/notifications";

/** Khớp NOTIFICATION_TYPES của user-svc */
export type NotificationType =
  "roadmap_ready" | "vocab_due" | "coach_tip" | "attempt_scored" | "system";

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  /** Đường dẫn trong ứng dụng khi bấm vào */
  link: string | null;
  readAt: string | null;
  /** Chuỗi ISO (UTC) */
  createdAt: string;
}

async function json<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok)
    throw new Error(
      (Array.isArray(data?.message)
        ? data.message.join(", ")
        : data?.message) || fallback,
    );
  return data as T;
}

export async function fetchNotifications(limit = 20) {
  const res = await apiFetch(`${BASE}?limit=${limit}`);
  return json<{ data: AppNotification[]; unreadCount: number }>(
    res,
    "Không tải được thông báo",
  );
}

export async function fetchUnreadCount() {
  const res = await apiFetch(`${BASE}/unread-count`);
  return (await json<{ unreadCount: number }>(res, "Không tải được thông báo"))
    .unreadCount;
}

export async function markNotificationRead(id: string) {
  const res = await apiFetch(`${BASE}/${id}/read`, { method: "PATCH" });
  await json(res, "Không cập nhật được thông báo");
}

export async function markAllNotificationsRead() {
  const res = await apiFetch(`${BASE}/read-all`, { method: "POST" });
  await json(res, "Không cập nhật được thông báo");
}

export async function deleteNotification(id: string) {
  const res = await apiFetch(`${BASE}/${id}`, { method: "DELETE" });
  await json(res, "Không xóa được thông báo");
}
