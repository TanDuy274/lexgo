"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Search } from "lucide-react";

export function AppHeader() {
  const pathname = usePathname();
  
  // Extract the last part of the path for the breadcrumb, or default to Dashboard
  const segments = pathname.split('/').filter(Boolean);
  const lastSegment = segments.length > 0 ? segments[segments.length - 1] : "dashboard";
  const formattedPageName = lastSegment.charAt(0).toUpperCase() + lastSegment.slice(1);

  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b bg-white px-6 sticky top-0 z-10 shadow-sm">
      <div className="flex items-center gap-4">
        <SidebarTrigger className="-ml-2 text-slate-500 hover:text-slate-700" />
        <div className="flex items-center text-sm font-medium text-slate-500">
          <span>Admin</span>
          <span className="mx-2 text-slate-300">/</span>
          <span className="text-slate-800 font-semibold">{formattedPageName}</span>
        </div>
      </div>
      
      <div className="flex items-center gap-6">
        {/* Search Bar (UI Only) */}
        <div className="relative hidden md:block w-72">
          <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
            <Search className="w-4 h-4 text-slate-400" />
          </div>
          <input
            type="text"
            className="block w-full p-2 pl-9 text-sm text-slate-900 border border-slate-200 rounded-lg bg-slate-50 focus:ring-indigo-500 focus:border-indigo-500 focus:bg-white transition-colors placeholder:text-slate-400"
            placeholder="Tìm nội dung, người dùng..."
          />
          <div className="absolute inset-y-0 right-0 flex items-center pr-2 pointer-events-none">
            <span className="text-[10px] font-mono text-slate-400 bg-white border border-slate-200 px-1.5 py-0.5 rounded shadow-sm">
              ⌘K
            </span>
          </div>
        </div>

        {/* Sync Status */}
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <span className="text-sm font-medium text-slate-600">Đồng bộ</span>
        </div>
      </div>
    </header>
  );
}
