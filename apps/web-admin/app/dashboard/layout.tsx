"use client";

import { ReactNode } from "react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppSidebar } from "@/components/admin/app-sidebar";
import { AppHeader } from "@/components/admin/app-header";
import { AiStatusBanner } from "@/components/admin/ai-status";
import { PermissionGate } from "@/components/admin/permission-gate";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider>
      <SidebarProvider style={{ "--sidebar-width": "15rem" } as React.CSSProperties}>
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col bg-background">
          <AppHeader />
          <AiStatusBanner />
          <main className="flex-1 overflow-y-auto p-6 md:p-8">
            <PermissionGate>{children}</PermissionGate>
          </main>
        </div>
      </SidebarProvider>
    </TooltipProvider>
  );
}
