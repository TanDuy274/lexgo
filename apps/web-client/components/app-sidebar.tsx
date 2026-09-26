"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Headphones,
  BookOpen,
  FileText,
  BarChart3,
  Sparkles,
  Target,
  ChevronDown,
  Flame,
  Map,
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
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuGroup,
} from "@/components/ui/dropdown-menu";
import { apiFetch } from "@/lib/api";
import { LogoMark } from "@/components/lexgo/logo";

const STREAK_GOAL_DAYS = 7;

const learn = [
  { title: "Dashboard", url: "/", icon: LayoutDashboard },
  { title: "Luyện Listening", url: "/practice/listening", icon: Headphones },
  { title: "Luyện Reading", url: "/practice/reading", icon: BookOpen },
  { title: "Full Test", url: "/practice/full-test", icon: FileText },
];

const insights = [
  { title: "Lộ trình học", url: "/journey", icon: Map },
  { title: "Năng lực của tôi", url: "/analytics", icon: BarChart3 },
  { title: "AI Coach", url: "/ai-coach", icon: Sparkles },
  { title: "Mục tiêu", url: "/goal-setting", icon: Target },
];

const library = [
  { title: "Từ vựng của tôi", url: "/library/vocab", icon: BookOpen },
];

export function AppSidebar() {
  const pathname = usePathname();
  const isActive = (url: string) =>
    url === "/" ? pathname === "/" : pathname?.startsWith(url);

  const [streak, setStreak] = useState<number | null>(null);
  const [targetScore, setTargetScore] = useState<string | null>(null);

  useEffect(() => {
    apiFetch("/api/practice-svc/attempts/analytics/dashboard?timeframe=today")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setStreak(data?.streak ?? 0))
      .catch(() => setStreak(null));
    apiFetch("/api/user-svc/exam-goals/1")
      .then((res) => (res.ok ? res.json() : null))
      .then((goal) => setTargetScore(goal?.targetScore ?? null))
      .catch(() => setTargetScore(null));
  }, []);

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="border-b border-sidebar-border px-4 py-4 group-data-[collapsible=icon]:px-2">
        <Link
          href="/"
          aria-label="Lexgo, về Dashboard"
          className="flex items-center gap-2.5 group-data-[collapsible=icon]:justify-center"
        >
          <LogoMark className="size-9 group-data-[collapsible=icon]:size-8" />
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <div className="font-display text-base font-bold text-sidebar-foreground">
              Lexgo
            </div>
            <div className="text-xs text-sidebar-foreground/70">
              Luyện thi TOEIC thích ứng
            </div>
          </div>
        </Link>
      </SidebarHeader>

      <SidebarContent className="px-2 group-data-[collapsible=icon]:px-0">
        <ExamSwitcher targetScore={targetScore} />

        <SidebarGroup>
          <SidebarGroupLabel>Học tập</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {learn.map((item) => (
                <SidebarMenuItem key={item.url}>
                  <SidebarMenuButton
                    render={<Link href={item.url} />}
                    isActive={isActive(item.url)}
                    tooltip={item.title}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Phân tích & AI</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {insights.map((item) => (
                <SidebarMenuItem key={item.url}>
                  <SidebarMenuButton
                    render={<Link href={item.url} />}
                    isActive={isActive(item.url)}
                    tooltip={item.title}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Thư viện</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {library.map((item) => (
                <SidebarMenuItem key={item.url}>
                  <SidebarMenuButton
                    render={<Link href={item.url} />}
                    isActive={isActive(item.url)}
                    tooltip={item.title}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {streak !== null && (
        <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:hidden">
          <div className="flex flex-col gap-2 rounded-lg bg-sidebar-accent p-3 text-sidebar-foreground">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Flame className="size-4" />
              Chuỗi {streak} ngày
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-sidebar-border">
              <div
                className="h-full rounded-full bg-sidebar-primary"
                style={{ width: `${(Math.min(streak, STREAK_GOAL_DAYS) / STREAK_GOAL_DAYS) * 100}%` }}
              />
            </div>
            <div className="text-xs text-sidebar-foreground/70">
              {streak >= STREAK_GOAL_DAYS
                ? "Đã giữ chuỗi trọn một tuần"
                : `Mục tiêu ${STREAK_GOAL_DAYS} ngày liên tục`}
            </div>
          </div>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}

function ExamSwitcher({ targetScore }: { targetScore: string | null }) {
  return (
    <div className="px-2 py-3 group-data-[collapsible=icon]:hidden">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button className="flex w-full items-center gap-2 rounded-lg bg-sidebar-accent px-3 py-2.5 text-left text-sidebar-foreground transition-colors hover:bg-sidebar-accent/70">
              <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar text-sidebar-primary">
                <span className="font-display text-xs font-bold">TO</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold">TOEIC LR</div>
                <div className="truncate text-xs text-sidebar-foreground/70">
                  {targetScore ? `Mục tiêu ${targetScore}` : "Chưa đặt mục tiêu"}
                </div>
              </div>
              <ChevronDown className="size-4 shrink-0 text-sidebar-foreground/70" />
            </button>
          }
        />
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Kỳ thi đang theo</DropdownMenuLabel>
            <DropdownMenuItem>TOEIC Listening & Reading</DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Sắp hỗ trợ</DropdownMenuLabel>
            <DropdownMenuItem disabled>TOEIC Speaking & Writing</DropdownMenuItem>
            <DropdownMenuItem disabled>IELTS · HSK · JLPT</DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<Link href="/goal-setting" />}>
            Chỉnh mục tiêu
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
