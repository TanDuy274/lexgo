"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, User as UserIcon, Search, Bell } from "lucide-react";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuGroup,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/lib/auth";

export function TopBar() {
  const { user, signOut } = useAuth();
  const router = useRouter();

  const initials = (user?.fullName || user?.username || user?.email || "?")
    .split(/\s+/)
    .map((s) => s[0])
    .filter(Boolean)
    .slice(-2) // tên Việt: lấy đệm + tên ("Nguyễn Thị Lan" → TL), khớp trang Tài khoản
    .join("")
    .toUpperCase();

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b bg-background px-4 sm:gap-4 sm:px-8">
      <SidebarTrigger />
      <div className="relative hidden w-full max-w-sm md:block">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Tìm câu hỏi, chủ đề ngữ pháp, từ vựng…"
          aria-label="Tìm kiếm"
          className="h-10 pl-9"
        />
      </div>
      <div className="ml-auto flex items-center gap-2">
        <Button
          variant="ghost"
          className="hidden sm:inline-flex"
          render={<Link href="/ai-coach" />}
          nativeButton={false}
        >
          <CraneIcon className="text-secondary" /> Hỏi AI Coach
        </Button>
        <Button variant="ghost" size="icon" aria-label="Thông báo">
          <Bell />
        </Button>
        {user ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-muted">
                  <Avatar className="h-8 w-8">
                    {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
                    <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                      {initials || "U"}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden text-sm font-semibold sm:inline">
                    {user.username ?? user.email}
                  </span>
                </button>
              }
            />
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  <div className="text-sm">{user.fullName || "Học viên"}</div>
                  <div className="text-xs font-normal text-muted-foreground">
                    {user.email}
                  </div>
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => router.push("/account")}>
                <UserIcon /> Hồ sơ
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={async () => {
                  await signOut();
                  router.push("/login");
                }}
              >
                <LogOut /> Đăng xuất
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button size="sm" onClick={() => router.push("/login")}>
            Đăng nhập
          </Button>
        )}
      </div>
    </header>
  );
}
