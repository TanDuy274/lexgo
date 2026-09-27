"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ClipboardList, Plus, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, RowsSkeleton } from "@/components/lexgo/empty-state";
import { fetchApi } from "@/lib/api";
import type { Paginated } from "@/lib/content";
import { cn } from "@/lib/utils";
import { TEST_STATUS, TEST_TYPE_LABELS, type TestStatus, type TestType } from "./types";

type TestRow = {
  id: string;
  title: string;
  type: TestType;
  skill: string | null;
  status: TestStatus;
  totalQuestions: number | null;
  durationMinutes: number | null;
  createdAt: string;
  /** Số câu trong đề chưa được duyệt (admin) */
  pendingCount?: number;
};

/** Tên loại theo nơi học viên thấy đề (khớp form tạo đề) */
function kindLabel(t: TestRow) {
  if (t.type === "mini_test")
    return t.skill === "listening" ? "Đề luyện Nghe" : t.skill === "reading" ? "Đề luyện Đọc" : "Đề rút gọn";
  return TEST_TYPE_LABELS[t.type] ?? t.type;
}

const SKILL: Record<string, string> = { listening: "Nghe", reading: "Đọc", mixed: "Nghe + Đọc" };

/** Danh sách đề (không gồm đề sinh riêng cho học viên). Bộ lọc nằm trên URL. */
export function TestsList() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const type = sp.get("type") ?? "";
  const status = sp.get("status") ?? "";
  const q = sp.get("q") ?? "";
  const [search, setSearch] = useState(q);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(sp);
    if (v) next.set(k, v);
    else next.delete(k);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };

  const params = new URLSearchParams({ limit: "100" });
  if (type) params.set("type", type);
  if (status) params.set("status", status);
  if (q) params.set("search", q);
  const url = `/content-svc/tests?${params}`;
  const [result, setResult] = useState<{ key: string; rows: TestRow[] } | null>(null);

  // Gõ tìm: chờ 300ms rồi mới đổi URL
  useEffect(() => {
    if (search === q) return;
    const t = setTimeout(() => setParam("q", search), 300);
    return () => clearTimeout(t);
  });

  useEffect(() => {
    let cancelled = false;
    fetchApi(url)
      .then((res: Paginated<TestRow>) => !cancelled && setResult({ key: url, rows: res.data }))
      .catch(() => !cancelled && setResult({ key: url, rows: [] }));
    return () => {
      cancelled = true;
    };
  }, [url]);

  const rows = result?.rows ?? [];
  const loading = result?.key !== url;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-bold">Đề thi</h1>
          <p className="text-sm text-muted-foreground">
            Đề dựng từ câu trong ngân hàng theo khung chuẩn. Chỉ đề đã publish mới hiện với học viên.
          </p>
        </div>
        <Button render={<Link href="/dashboard/content/tests/new" />} nativeButton={false}>
          <Plus />
          Tạo đề
        </Button>
      </div>

      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center gap-1 border-b px-3 py-2">
          <Seg value={type} onChange={(v) => setParam("type", v)} options={[["", "Tất cả"], ...Object.entries(TEST_TYPE_LABELS)]} />
          <span className="mx-2 h-5 w-px bg-border" />
          <Seg
            value={status}
            onChange={(v) => setParam("status", v)}
            options={[["", "Mọi trạng thái"], ...Object.entries(TEST_STATUS).map(([k, v]) => [k, v.label] as [string, string])]}
          />
          <div className="relative ml-auto w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm tên đề…" className="h-8 pl-8" />
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">{loading ? "" : `${rows.length} đề`}</span>
        </div>
        {loading && !result ? (
          <div className="p-4">
            <RowsSkeleton rows={6} />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState icon={ClipboardList} message="Chưa có đề nào khớp bộ lọc." />
          </div>
        ) : (
          <div className={cn("overflow-x-auto", loading && "opacity-60")}>
            <table className="w-full text-sm">
              <thead>
                <tr className="h-9 border-b bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
                  <th className="px-4">Tên đề</th>
                  <th className="w-36 px-2">Loại</th>
                  <th className="w-28 px-2">Kỹ năng</th>
                  <th className="w-20 px-2 text-right">Số câu</th>
                  <th className="w-24 px-2 text-right">Thời lượng</th>
                  <th className="w-32 px-2">Trạng thái</th>
                  <th className="w-28 px-2 text-right">Chưa duyệt</th>
                  <th className="w-28 px-4">Tạo ngày</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr
                    key={t.id}
                    className="h-11 cursor-pointer border-b last:border-0 hover:bg-muted/40"
                    onClick={() => router.push(`/dashboard/content/tests/${t.id}`)}
                  >
                    <td className="px-4 font-medium">{t.title}</td>
                    <td className="px-2 text-muted-foreground">{kindLabel(t)}</td>
                    <td className="px-2 text-muted-foreground">{t.skill ? SKILL[t.skill] : "—"}</td>
                    <td className="px-2 text-right tabular-nums">{t.totalQuestions ?? 0}</td>
                    <td className="px-2 text-right tabular-nums">
                      {t.durationMinutes ? `${t.durationMinutes} phút` : <span className="text-warning-foreground">Chưa đặt</span>}
                    </td>
                    <td className="px-2">
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-medium">
                        <span className={cn("size-2 rounded-full", TEST_STATUS[t.status]?.dot)} />
                        {TEST_STATUS[t.status]?.label ?? t.status}
                      </span>
                    </td>
                    <td className="px-2 text-right tabular-nums">
                      {t.pendingCount ? <span className="text-warning-foreground">{t.pendingCount} câu</span> : "—"}
                    </td>
                    <td className="px-4 text-muted-foreground tabular-nums">
                      {new Date(t.createdAt).toLocaleDateString("vi-VN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Seg({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-1">
      {options.map(([k, label]) => (
        <button
          key={k || "all"}
          onClick={() => onChange(k)}
          aria-pressed={value === k}
          className={cn(
            "h-7 cursor-pointer rounded-md px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted",
            value === k && "bg-primary/10 text-primary",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
