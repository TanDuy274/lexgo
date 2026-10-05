"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, ExternalLink } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";

/** Tên hiển thị của từng đoạn đường dẫn; đoạn không có trong bảng (id…) thì bỏ qua. */
const LABELS: Record<string, { label: string; group?: string }> = {
  "/dashboard": { label: "Tổng quan" },
  "/dashboard/content/questions": { label: "Ngân hàng câu hỏi", group: "Nội dung" },
  "/dashboard/content/tests": { label: "Đề thi", group: "Nội dung" },
  "/dashboard/content/vocabulary": { label: "Từ vựng", group: "Nội dung" },
  "/dashboard/content/exam-pool": { label: "Câu cho đề thi", group: "Kho câu" },
  "/dashboard/content/practice-pool": { label: "Câu luyện tập", group: "Kho câu" },
  "/dashboard/content/questions/new": { label: "Soạn mới", group: "Nội dung" },
  "/dashboard/content/questions/group": { label: "Nhóm câu", group: "Nội dung" },
  "/dashboard/knowledge-base": { label: "Kho tri thức", group: "AI" },
  "/dashboard/users": { label: "Người dùng", group: "Hệ thống" },
  "/dashboard/taxonomy": { label: "Phân loại", group: "Hệ thống" },
  "/dashboard/audit-logs": { label: "Nhật ký quản trị", group: "Hệ thống" },
};

/** [nhóm menu] › [mục đang ở] › [Chi tiết | Tạo mới] — lấy mục khớp đường dẫn dài nhất. */
function crumbs(pathname: string) {
  const path = Object.keys(LABELS)
    .filter((p) => pathname === p || (p !== "/dashboard" && pathname.startsWith(p + "/")))
    .sort((a, b) => b.length - a.length)[0];
  if (!path) return [{ label: "Tổng quan", href: "/dashboard" }];
  const { label, group } = LABELS[path];
  const out: { label: string; href?: string }[] = [];
  if (group) out.push({ label: group });
  out.push({ label, href: path });
  const rest = pathname.slice(path.length).split("/").filter(Boolean);
  if (rest.length) out.push({ label: rest[0] === "new" ? "Tạo mới" : "Chi tiết" });
  return out;
}

export function AppHeader() {
  const pathname = usePathname();
  const items = crumbs(pathname);

  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-3 border-b bg-card px-4 md:px-6">
      <SidebarTrigger className="-ml-1 text-muted-foreground" />
      <Separator orientation="vertical" className="h-5" />
      <nav aria-label="Vị trí" className="flex min-w-0 items-center gap-1.5 text-sm">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <Fragment key={i}>
              {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />}
              {c.href && !last ? (
                <Link href={c.href} className="truncate text-muted-foreground hover:text-foreground">
                  {c.label}
                </Link>
              ) : (
                <span className={last ? "truncate font-semibold" : "truncate text-muted-foreground"}>
                  {c.label}
                </span>
              )}
            </Fragment>
          );
        })}
      </nav>
      {/* Trang học viên nằm ngoài basePath /admin nên dùng <a> thường */}
      <a
        href="/"
        target="_blank"
        rel="noreferrer"
        className="ml-auto flex shrink-0 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ExternalLink className="size-4" />
        Trang học viên
      </a>
    </header>
  );
}
