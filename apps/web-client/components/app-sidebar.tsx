"use client";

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
  Library,
  Settings,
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

const learn = [
  { title: "Dashboard", url: "/", icon: LayoutDashboard },
  { title: "Luyện Listening", url: "/practice/listening", icon: Headphones },
  { title: "Luyện Reading", url: "/practice/reading", icon: BookOpen },
  { title: "Full Test", url: "/practice/full-test", icon: FileText },
];

const insights = [
  { title: "Hành trình học tập", url: "/journey", icon: Map },
  { title: "Phân tích năng lực", url: "/analytics", icon: BarChart3 },
  { title: "AI Coach", url: "/ai-coach", icon: Sparkles },
  { title: "Mục tiêu", url: "/onboarding/goal-setting", icon: Target },
];

const library = [
  { title: "Ngân hàng đề", url: "/library/tests", icon: Library },
  { title: "Từ vựng của tôi", url: "/library/vocab", icon: BookOpen },
];

export function AppSidebar() {
  const pathname = usePathname();
  const isActive = (url: string) =>
    url === "/" ? pathname === "/" : pathname?.startsWith(url);

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="border-b border-sidebar-border/60 px-4 py-4">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-linear-to-br from-accent to-secondary text-primary shadow-lg">
            <span className="font-display text-lg font-bold">L</span>
          </div>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <div className="font-display text-base font-bold text-sidebar-foreground">
              Lexgo
            </div>
            <div className="text-[11px] text-sidebar-foreground/60">
              TOEIC · IELTS · HSK
            </div>
          </div>
        </Link>
      </SidebarHeader>

      <SidebarContent className="px-2">
        <ExamSwitcher />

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

      <SidebarFooter className="border-t border-sidebar-border/60 p-3">
        <div className="rounded-xl bg-sidebar-accent p-3 group-data-[collapsible=icon]:hidden">
          <div className="flex items-center gap-2 text-xs font-medium text-sidebar-foreground">
            <Flame className="h-3.5 w-3.5 text-accent" />
            Chuỗi 12 ngày
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-sidebar-border/40">
            <div className="h-full w-3/4 rounded-full bg-linear-to-r from-accent to-secondary" />
          </div>
          <div className="mt-1.5 text-[11px] text-sidebar-foreground/60">
            Giữ lửa nào — còn 2 bài hôm nay
          </div>
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Cài đặt">
              <Settings />
              <span>Cài đặt</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

function ExamSwitcher() {
  return (
    <div className="px-2 py-3 group-data-[collapsible=icon]:hidden">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button className="flex w-full items-center gap-2 rounded-xl border border-sidebar-border/60 bg-sidebar-accent px-3 py-2.5 text-left text-sidebar-foreground transition hover:bg-sidebar-accent/70">
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent/20 text-accent">
                <span className="font-display text-xs font-bold">TO</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold">TOEIC LR</div>
                <div className="truncate text-[10px] text-sidebar-foreground/60">
                  Mục tiêu 850
                </div>
              </div>
              <ChevronDown className="h-4 w-4 shrink-0 text-sidebar-foreground/60" />
            </button>
          }
        />
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Kỳ thi đang theo</DropdownMenuLabel>
            <DropdownMenuItem>TOEIC Listening & Reading</DropdownMenuItem>
            <DropdownMenuItem>TOEIC Speaking & Writing</DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Khác</DropdownMenuLabel>
            <DropdownMenuItem>IELTS Academic</DropdownMenuItem>
            <DropdownMenuItem>HSK 4</DropdownMenuItem>
            <DropdownMenuItem>JLPT N3</DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-primary">
            + Thêm kỳ thi mới
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
