"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { SidebarTrigger } from "@/components/ui/sidebar";

const navItems = [
  { name: "Dashboard", url: "/dashboard" },
  { name: "Taxonomy", url: "/dashboard/taxonomy" },
  { name: "Content", url: "/dashboard/content" },
  { name: "Users", url: "/dashboard/users" },
  { name: "Settings", url: "/dashboard/settings" },
];

export function AppHeader() {
  const pathname = usePathname();
  const currentPage =
    navItems.find((n) => n.url === pathname)?.name || "Admin Panel";

  return (
    <header className="flex h-16 shrink-0 items-center gap-4 border-b bg-background/80 backdrop-blur-md px-6 sticky top-0 z-10 shadow-sm">
      <SidebarTrigger className="-ml-2" />
      <div className="flex-1">
        <h1 className="text-lg font-semibold">{currentPage}</h1>
      </div>
      <div className="flex items-center gap-4">
        <div className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-semibold text-sm shadow-md">
          A
        </div>
      </div>
    </header>
  );
}
