"use client";

import { useState } from "react";
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import type { ConversationSummary } from "@/lib/coach-api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** "Hôm nay 14:05", "Hôm qua", "08/10" */
function when(iso: string) {
  const d = new Date(iso);
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  if (days === 1) return "Hôm qua";
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

/** Danh sách cuộc trò chuyện với AI Coach (lưu phía server): mở, đổi tên, xoá. */
export function ConversationList({
  items,
  activeId,
  onOpen,
  onNew,
  onRename,
  onDelete,
  disabled,
  className,
}: {
  /** null = đang tải */
  items: ConversationSummary[] | null;
  activeId: string | null;
  onOpen: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState<ConversationSummary | null>(null);

  const commit = () => {
    if (editing && editing.title.trim()) onRename(editing.id, editing.title.trim());
    setEditing(null);
  };

  return (
    <div className={cn("flex min-h-0 flex-col gap-2", className)}>
      <Button variant="outline" size="sm" onClick={onNew} disabled={disabled} className="justify-start">
        <Plus /> Cuộc trò chuyện mới
      </Button>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {items === null ? (
          <div className="flex flex-col gap-2 p-1">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">
            Chưa có cuộc trò chuyện nào. Câu hỏi của bạn được lưu lại để mở ở máy khác.
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {items.map((c) => (
              <li key={c.id}>
                {editing?.id === c.id ? (
                  <input
                    autoFocus
                    value={editing.title}
                    maxLength={120}
                    aria-label="Tên cuộc trò chuyện"
                    onChange={(e) => setEditing({ id: c.id, title: e.target.value })}
                    onBlur={commit}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commit();
                      if (e.key === "Escape") setEditing(null);
                    }}
                    className="w-full rounded-lg border bg-card px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                  />
                ) : (
                  <div
                    className={cn(
                      "group flex items-center gap-1 rounded-lg pr-1 transition-colors hover:bg-muted",
                      c.id === activeId && "bg-muted",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onOpen(c.id)}
                      disabled={disabled}
                      aria-current={c.id === activeId ? "true" : undefined}
                      className="flex min-w-0 flex-1 flex-col px-2.5 py-2 text-left"
                    >
                      <span className={cn("truncate text-sm", c.id === activeId && "font-semibold")}>{c.title}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {when(c.updated_at)}
                        {c.last_message ? ` · ${c.last_message}` : ""}
                      </span>
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Thao tác với "${c.title}"`}
                            className="shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100"
                          />
                        }
                      >
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-40">
                        <DropdownMenuItem onClick={() => setEditing({ id: c.id, title: c.title })}>
                          <Pencil /> Đổi tên
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onClick={() => setDeleting(c)}>
                          <Trash2 /> Xoá
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xoá cuộc trò chuyện “{deleting?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Cuộc trò chuyện biến mất khỏi danh sách trên mọi thiết bị. Bài luyện và lộ trình Coach đã tạo vẫn giữ nguyên.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deleting) onDelete(deleting.id);
                setDeleting(null);
              }}
            >
              Xoá
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
