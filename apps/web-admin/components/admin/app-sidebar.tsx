"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  LineChart,
  FileText,
  HelpCircle,
  ClipboardList,
  BookType,
  Library,
  Users,
  Settings,
  LogOut,
  ChevronDown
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
  SidebarSeparator,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { fetchApi } from "@/lib/api";

const menuGroups = [
  {
    label: "TỔNG QUAN",
    items: [
      { name: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
      { name: "Analytics", url: "/dashboard/analytics", icon: LineChart },
    ],
  },
  {
    label: "NỘI DUNG TOEIC",
    items: [
      { name: "Passages", url: "/dashboard/content/passages", icon: FileText },
      { name: "Questions", url: "/dashboard/content/questions", icon: HelpCircle },
      { name: "Tests", url: "/dashboard/content/tests", icon: ClipboardList },
      { name: "Vocabulary", url: "/dashboard/content/vocabulary", icon: BookType },
      { name: "Knowledge Base", url: "/dashboard/knowledge-base", icon: BookType },
    ],
  },
  {
    label: "HỆ THỐNG (DÙNG CHUNG)",
    items: [
      { name: "Taxonomy", url: "/dashboard/taxonomy", icon: Library },
      { name: "Users", url: "/dashboard/users", icon: Users },
      { name: "Settings", url: "/dashboard/settings", icon: Settings },
    ],
  },
];

export function AppSidebar() {
  const pathname = usePathname();

  const handleLogout = async () => {
    try {
      await fetchApi("/auth/logout", { method: "POST" });
    } catch (error) {
      console.error("Logout error", error);
    } finally {
      window.location.href = "/admin/login";
    }
  };

  return (
    <Sidebar className="border-r-0">
      <SidebarHeader className="p-4 border-b border-white/5">
        <DropdownMenu>
          <DropdownMenuTrigger className="outline-none w-full border-none bg-transparent p-0 m-0">
            <div className="flex items-center gap-3 bg-white/5 p-2.5 rounded-xl cursor-pointer hover:bg-white/10 transition-colors outline-none">
              <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-inner shrink-0">
                Lx
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-sm font-semibold text-white truncate">TOEIC</h2>
                <p className="text-[11px] text-slate-400 truncate">Phạm vi nội dung</p>
              </div>
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            </div>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64 bg-slate-900 border-white/10 text-slate-300 ml-4 p-1 shadow-lg" align="start">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs font-normal text-slate-400 p-2 leading-relaxed">
                Chỉ lọc các trang Nội dung theo phạm vi đã chọn, các trang khác giữ nguyên.
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="bg-white/10" />
              <DropdownMenuItem className="focus:bg-white/10 focus:text-white cursor-pointer py-2.5 px-3 rounded-md">
                <span className="font-medium text-white">TOEIC</span>
              </DropdownMenuItem>
              <DropdownMenuItem disabled className="opacity-50 py-2.5 px-3 rounded-md flex items-center justify-between data-[disabled]:pointer-events-none data-[disabled]:opacity-50">
                <span className="font-medium text-slate-300">IELTS</span>
                <span className="text-[10px] text-indigo-300 font-semibold tracking-wider bg-indigo-500/20 px-1.5 py-0.5 rounded">SẮP CÓ</span>
              </DropdownMenuItem>
              <DropdownMenuItem disabled className="opacity-50 py-2.5 px-3 rounded-md flex items-center justify-between data-[disabled]:pointer-events-none data-[disabled]:opacity-50">
                <span className="font-medium text-slate-300">HSK</span>
                <span className="text-[10px] text-indigo-300 font-semibold tracking-wider bg-indigo-500/20 px-1.5 py-0.5 rounded">SẮP CÓ</span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarHeader>

      <SidebarContent className="px-2 py-4 gap-6">
        {menuGroups.map((group) => (
          <SidebarGroup key={group.label} className="p-0">
            <SidebarGroupLabel className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase mb-2 px-3">
              {group.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const isActive = pathname === item.url || (pathname.startsWith(item.url) && item.url !== "/dashboard");
                  return (
                    <SidebarMenuItem key={item.name}>
                      <SidebarMenuButton
                        render={<Link href={item.url} />}
                        isActive={isActive}
                        className={`h-10 px-3 rounded-lg transition-colors ${
                          isActive 
                            ? "bg-indigo-600/10 text-indigo-400 font-medium" 
                            : "text-slate-300 hover:bg-white/5 hover:text-white"
                        }`}
                      >
                        <item.icon className={`mr-2 h-4 w-4 ${isActive ? "text-indigo-400" : "text-slate-400"}`} />
                        <span>{item.name}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <div className="mt-auto p-4">
        <div className="flex items-center gap-3 bg-white/5 p-3 rounded-xl">
          <div className="w-10 h-10 rounded-full bg-slate-800 text-slate-300 flex items-center justify-center font-bold text-sm border border-white/10 shrink-0">
            MA
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-white truncate">Mai Anh</h3>
            <p className="text-[11px] text-slate-400 truncate">Super admin</p>
          </div>
          <button 
            onClick={handleLogout}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-rose-400/10 transition-colors shrink-0 cursor-pointer"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </Sidebar>
  );
}
