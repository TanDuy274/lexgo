"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  BookOpen,
  ClipboardCheck,
  Info,
  Route,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/time-ago";
import {
  deleteNotification,
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
  type NotificationType,
} from "@/lib/notifications-api";

const ICONS: Record<
  NotificationType,
  React.ComponentType<{ className?: string }>
> = {
  roadmap_ready: Route,
  vocab_due: BookOpen,
  coach_tip: Sparkles,
  attempt_scored: ClipboardCheck,
  system: Info,
};

/** Hỏi lại số chưa đọc mỗi chừng này khi tab đang mở (và ngay khi quay lại tab) */
const POLL_MS = 60_000;

/** Chuông thông báo ở thanh trên: badge chưa đọc, danh sách bung xuống, bấm vào thì đánh dấu đã đọc và chuyển trang */
export function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState(false);

  const refreshCount = useCallback(async () => {
    try {
      setUnread(await fetchUnreadCount());
    } catch {
      // mạng chập chờn: giữ số cũ, lần hỏi sau sẽ cập nhật
    }
  }, []);

  useEffect(() => {
    // Hỏi số chưa đọc khi vào trang, theo chu kỳ và khi quay lại tab (setState nằm trong .then, không đồng bộ)
    const tick = () =>
      fetchUnreadCount()
        .then(setUnread)
        .catch(() => {
          // mạng chập chờn: giữ số cũ, lần hỏi sau sẽ cập nhật
        });
    tick();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") tick();
    }, POLL_MS);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", tick);
    };
  }, []);

  const loadList = async () => {
    try {
      const r = await fetchNotifications();
      setItems(r.data);
      setUnread(r.unreadCount);
      setError(false);
    } catch {
      setError(true);
    }
  };

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) void loadList();
  };

  const openItem = (n: AppNotification) => {
    setOpen(false);
    if (!n.readAt) {
      setItems(
        (prev) =>
          prev?.map((x) =>
            x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x,
          ) ?? prev,
      );
      setUnread((u) => Math.max(0, u - 1));
      markNotificationRead(n.id).catch(() => void refreshCount());
    }
    if (n.link) router.push(n.link);
  };

  const readAll = () => {
    setItems(
      (prev) =>
        prev?.map((x) => ({
          ...x,
          readAt: x.readAt ?? new Date().toISOString(),
        })) ?? prev,
    );
    setUnread(0);
    markAllNotificationsRead().catch(() => void loadList());
  };

  const remove = (n: AppNotification) => {
    setItems((prev) => prev?.filter((x) => x.id !== n.id) ?? prev);
    if (!n.readAt) setUnread((u) => Math.max(0, u - 1));
    deleteNotification(n.id).catch(() => void loadList());
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={unread ? `Thông báo, ${unread} chưa đọc` : "Thông báo"}
            className="relative"
          >
            <Bell />
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-destructive px-1 text-[9px] font-semibold leading-none text-white ring-2 ring-background">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </Button>
        }
      />
      <PopoverContent
        align="end"
        className="w-[22rem] max-w-[calc(100vw-1.5rem)] gap-0 p-0"
      >
        <div className="flex items-center justify-between border-b px-3 py-2.5">
          <div className="text-sm font-semibold">Thông báo</div>
          {unread > 0 && (
            <button
              type="button"
              onClick={readAll}
              className="text-xs font-semibold text-primary hover:underline"
            >
              Đánh dấu đã đọc tất cả
            </button>
          )}
        </div>
        <div className="max-h-[26rem] overflow-y-auto">
          {error ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-sm text-muted-foreground">
              Không tải được thông báo.
              <button
                type="button"
                onClick={() => void loadList()}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Thử lại
              </button>
            </div>
          ) : items === null ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              Đang tải…
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-sm text-muted-foreground">
              <BellOff className="h-6 w-6" />
              Chưa có thông báo nào
            </div>
          ) : (
            items.map((n) => {
              const Icon = ICONS[n.type] ?? Info;
              return (
                <div
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openItem(n)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") openItem(n);
                  }}
                  className={cn(
                    "group relative flex cursor-pointer gap-3 border-b px-3 py-3 last:border-0 hover:bg-muted/60",
                    !n.readAt && "bg-primary/5",
                  )}
                >
                  <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div
                      className={cn(
                        "text-sm leading-snug",
                        !n.readAt ? "font-semibold" : "font-medium",
                      )}
                    >
                      {n.title}
                    </div>
                    {n.body && (
                      <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                        {n.body}
                      </div>
                    )}
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      {timeAgo(n.createdAt)}
                    </div>
                  </div>
                  {/* Một ô chung bên phải: chấm chưa đọc, rê chuột vào thì đổi thành nút xóa (không chồng lên nhau) */}
                  <div className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center">
                    {!n.readAt && (
                      <span
                        className="h-2 w-2 rounded-full bg-primary group-hover:hidden group-focus-within:hidden"
                        aria-label="Chưa đọc"
                      />
                    )}
                    <button
                      type="button"
                      title="Xóa thông báo"
                      onClick={(e) => {
                        e.stopPropagation();
                        remove(n);
                      }}
                      className="hidden rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive group-hover:block group-focus-within:block"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
