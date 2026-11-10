"use client";

import { useEffect, useState, type ComponentType } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Library,
  ClipboardList,
  BookOpen,
  Database,
  Users,
  Tags,
  LogOut,
  Dumbbell,
  Lock,
  ScrollText,
  KeyRound,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { LogoMark } from "@/components/lexgo/logo";
import { fetchApi } from "@/lib/api";
import { useCurrentUser, roleLabel } from "@/lib/current-user";
import { can, pagePermission } from "@/lib/permissions";

type Item = {
  title: string;
  url: string;
  icon: ComponentType<{ className?: string }>;
  /** Khóa số lượng chờ duyệt hiện cạnh mục */
  badge?: "questions" | "vocabulary";
};

// Menu 8 mục theo docs/pham_vi_admin.md §2, thêm "Phân quyền" và "Nhật ký quản trị" (FR-25).
// Mục chỉ hiện khi có quyền mở trang (lib/permissions.ts); backend vẫn tự kiểm quyền.
const groups: { label?: string; items: Item[] }[] = [
  { items: [{ title: "Tổng quan", url: "/dashboard", icon: LayoutDashboard }] },
  {
    label: "Nội dung",
    items: [
      { title: "Ngân hàng câu hỏi", url: "/dashboard/content/questions", icon: Library, badge: "questions" },
      { title: "Đề thi", url: "/dashboard/content/tests", icon: ClipboardList },
      { title: "Từ vựng", url: "/dashboard/content/vocabulary", icon: BookOpen, badge: "vocabulary" },
    ],
  },
  {
    // Sinh bằng AI nằm trong từng kho, nơi thấy chỗ thiếu (docs/phan_tich_sinh_bang_ai.md §4)
    label: "Kho câu",
    items: [
      { title: "Câu cho đề thi", url: "/dashboard/content/exam-pool", icon: Lock },
      { title: "Câu luyện tập", url: "/dashboard/content/practice-pool", icon: Dumbbell },
    ],
  },
  {
    label: "AI",
    items: [{ title: "Kho tri thức", url: "/dashboard/knowledge-base", icon: Database }],
  },
  {
    label: "Hệ thống",
    items: [
      { title: "Người dùng", url: "/dashboard/users", icon: Users },
      { title: "Phân loại", url: "/dashboard/taxonomy", icon: Tags },
      { title: "Phân quyền", url: "/dashboard/roles", icon: KeyRound },
      { title: "Nhật ký quản trị", url: "/dashboard/audit-logs", icon: ScrollText },
    ],
  },
];

const allUrls = groups.flatMap((g) => g.items.map((i) => i.url));

/** Mục khớp đường dẫn dài nhất, để "Sinh bằng AI" không làm sáng luôn "Ngân hàng câu hỏi". */
function activeUrl(pathname: string) {
  return allUrls
    .filter((u) => pathname === u || (u !== "/dashboard" && pathname.startsWith(u + "/")))
    .sort((a, b) => b.length - a.length)[0];
}

/** Số mục đang chờ duyệt (câu hỏi, từ vựng) để hiện badge trên menu. */
function usePendingCounts() {
  const [counts, setCounts] = useState<{ questions?: number; vocabulary?: number }>({});
  useEffect(() => {
    Promise.all([
      fetchApi("/content-svc/questions/stats").catch(() => null),
      fetchApi("/content-svc/vocabulary?reviewStatus=pending&limit=1").catch(() => null),
    ]).then(([q, v]) =>
      setCounts({ questions: q?.pending, vocabulary: v?.meta?.total }),
    );
  }, []);
  return counts;
}

export function AppSidebar() {
  const pathname = usePathname();
  const current = activeUrl(pathname);
  const pending = usePendingCounts();
  const user = useCurrentUser();

  const handleLogout = async () => {
    try {
      await fetchApi("/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/admin/login";
    }
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border px-4 py-4 group-data-[collapsible=icon]:px-2">
        <Link
          href="/dashboard"
          aria-label="Lexgo Quản trị, về Tổng quan"
          className="flex items-center gap-2.5 group-data-[collapsible=icon]:justify-center"
        >
          {/* Logo navy: hạc tông sáng trên ô primary, giống favicon */}
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary">
            <LogoMark tone="dark" className="size-6" />
          </span>
          <div className="flex min-w-0 items-center gap-2 group-data-[collapsible=icon]:hidden">
            <span className="font-display text-base font-bold">Lexgo</span>
            <span className="rounded-md bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
              Quản trị
            </span>
          </div>
        </Link>
      </SidebarHeader>

      <SidebarContent className="px-2 group-data-[collapsible=icon]:px-0">
        {groups
          .map((group) => ({
            ...group,
            items: group.items.filter((item) => {
              const perm = pagePermission(item.url);
              return !perm || can(user, perm);
            }),
          }))
          .filter((group) => group.items.length > 0)
          .map((group, gi) => (
          <SidebarGroup key={group.label ?? gi}>
            {group.label && <SidebarGroupLabel>{group.label}</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const count = item.badge ? pending[item.badge] : undefined;
                  return (
                    <SidebarMenuItem key={item.url}>
                      <SidebarMenuButton
                        render={<Link href={item.url} />}
                        isActive={current === item.url}
                        tooltip={item.title}
                      >
                        <item.icon />
                        <span>{item.title}</span>
                      </SidebarMenuButton>
                      {!!count && (
                        <SidebarMenuBadge
                          title={`${count} mục chờ duyệt`}
                          className="rounded-full bg-warning/20 text-warning-foreground"
                        >
                          {count}
                        </SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:p-2">
        <div className="flex items-center gap-2.5 group-data-[collapsible=icon]:justify-center">
          {user ? (
            <>
              <div className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                {user.username.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                <div className="truncate text-sm font-semibold">{user.username}</div>
                <div className="truncate text-xs text-muted-foreground">{roleLabel(user.roles)}</div>
              </div>
            </>
          ) : (
            <>
              <Skeleton className="size-8 shrink-0 rounded-full" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5 group-data-[collapsible=icon]:hidden">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3 w-16" />
              </div>
            </>
          )}
          <button
            type="button"
            onClick={handleLogout}
            title="Đăng xuất"
            aria-label="Đăng xuất"
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive group-data-[collapsible=icon]:hidden"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
