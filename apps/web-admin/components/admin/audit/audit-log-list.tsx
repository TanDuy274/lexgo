"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CircleCheck, CircleX, ScrollText, Search, X } from "lucide-react";
import { fetchApi } from "@/lib/api";
import { actionLabel, resourceHref, SERVICE_OPTIONS, type AuditLog } from "@/lib/audit";
import { roleLabel } from "@/lib/current-user";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/lexgo/page-header";
import { EmptyState } from "@/components/lexgo/empty-state";
import { FilterMenu } from "@/components/admin/filter-menu";
import { AdminPagination } from "@/components/admin/content/shared/admin-pagination";

type Page = { data: AuditLog[]; meta: { total: number; page: number; totalPages: number } };

const RESULT_OPTIONS: [string, string][] = [
  ["ok", "Thành công"],
  ["failed", "Thất bại / bị từ chối"],
];

/** Trường của detail hiện thành chip cạnh thao tác (đã đọc thành chữ ở nhãn thì bỏ qua) */
const DETAIL_LABEL: Record<string, string> = {
  reason: "Lý do",
  title: "Tiêu đề",
  name: "Tên",
  word: "Từ",
  pool: "Kho",
  part: "Part",
  partId: "Part",
  difficulty: "Độ khó",
  n: "Số câu",
  count: "Số lượng",
  idsCount: "Số mục",
  questionIdsCount: "Số câu",
  itemsCount: "Số mục",
  wordsCount: "Số từ",
  attempted: "Tên đăng nhập đã nhập",
  permissions: "Quyền sau khi sửa",
};

/** Ngày (YYYY-MM-DD theo giờ máy người xem) → mốc ISO: `to` lấy hết ngày đó */
const dayStart = (d: string) => new Date(`${d}T00:00:00`).toISOString();
const dayEnd = (d: string) => new Date(new Date(`${d}T00:00:00`).getTime() + 86_400_000).toISOString();

/** FR-25: nhật ký thao tác quản trị (chỉ admin) */
export function AuditLogList() {
  // ?actor=username: mở từ trang Người dùng ("Xem thao tác quản trị")
  const initialActor = useSearchParams().get("actor") ?? "";
  const [page, setPage] = useState(1);
  const [actorInput, setActorInput] = useState(initialActor);
  const [actor, setActor] = useState(initialActor);
  const [service, setService] = useState("");
  const [result, setResult] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [res, setRes] = useState<{ key: string; page?: Page; error?: string } | null>(null);

  // Gõ tên người làm: chờ 300 ms rồi mới lọc
  useEffect(() => {
    const t = setTimeout(() => {
      setActor(actorInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [actorInput]);

  const params = new URLSearchParams({ page: String(page), limit: "30" });
  if (actor) params.set("actor", actor);
  if (service) params.set("service", service);
  if (result) params.set("result", result);
  if (from) params.set("from", dayStart(from));
  if (to) params.set("to", dayEnd(to));
  const key = params.toString();

  useEffect(() => {
    let alive = true;
    fetchApi(`/user-svc/audit-logs?${key}`, { silent: true })
      .then((p: Page) => alive && setRes({ key, page: p }))
      .catch((e: Error) => alive && setRes({ key, error: e.message }));
    return () => {
      alive = false;
    };
  }, [key]);

  const loading = res?.key !== key;
  const data = res?.page;
  const filterOn = !!(actor || service || result || from || to);
  const pick = (set: (v: string) => void) => (v: string | null) => {
    set(v ?? "");
    setPage(1);
  };
  const clearFilters = () => {
    setActorInput("");
    setActor("");
    setService("");
    setResult("");
    setFrom("");
    setTo("");
    setPage(1);
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4">
      <PageHeader
        title="Nhật ký quản trị"
        breadcrumb={[{ label: "Hệ thống" }, { label: "Nhật ký quản trị" }]}
        description="Mọi thao tác thay đổi dữ liệu của quản trị viên và biên tập viên, cùng các lần đăng nhập trang quản trị."
      />

      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Người làm (username)…"
              className="h-8 pl-8"
              value={actorInput}
              onChange={(e) => setActorInput(e.target.value)}
            />
          </div>
          <FilterMenu label="Nhóm" value={service} options={SERVICE_OPTIONS} onChange={pick(setService)} />
          <FilterMenu label="Kết quả" value={result} options={RESULT_OPTIONS} onChange={pick(setResult)} />
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Từ
            <Input type="date" className="h-8 w-36" value={from} max={to || undefined} onChange={(e) => pick(setFrom)(e.target.value)} />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            đến
            <Input type="date" className="h-8 w-36" value={to} min={from || undefined} onChange={(e) => pick(setTo)(e.target.value)} />
          </label>
          {filterOn && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X /> Xóa lọc
            </Button>
          )}
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            {data ? `${data.meta.total.toLocaleString("vi-VN")} thao tác` : ""}
          </span>
        </div>

        {res?.error && !loading ? (
          <p className="px-4 py-6 text-sm text-destructive">Không tải được nhật ký: {res.error}</p>
        ) : !data ? (
          <div className="flex flex-col gap-2 p-3">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : data.data.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ScrollText}
              message={filterOn ? "Không có thao tác nào khớp bộ lọc." : "Chưa có thao tác quản trị nào được ghi lại."}
            />
          </div>
        ) : (
          <Table className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <TableHeader>
              <TableRow>
                <TableHead className="w-36">Thời gian</TableHead>
                <TableHead className="w-48">Người làm</TableHead>
                <TableHead>Thao tác</TableHead>
                <TableHead className="w-36">Kết quả</TableHead>
                <TableHead className="w-32">IP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.data.map((log) => (
                <Row key={log.id} log={log} />
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      {data && <AdminPagination page={page} totalPages={data.meta.totalPages} onPageChange={setPage} />}
    </div>
  );
}

function Row({ log }: { log: AuditLog }) {
  const ok = log.statusCode < 400;
  const href = resourceHref(log);
  const at = new Date(log.createdAt);
  const chips = Object.entries(log.detail ?? {}).filter(([k, v]) => DETAIL_LABEL[k] && v !== "" && v != null);

  return (
    <TableRow className="align-top">
      <TableCell className="text-xs tabular-nums">
        <div className="font-semibold">{at.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</div>
        <div className="text-muted-foreground">{at.toLocaleDateString("vi-VN")}</div>
      </TableCell>
      <TableCell className="text-sm">
        {log.actorUsername ? (
          <>
            <div className="font-semibold">{log.actorUsername}</div>
            <div className="text-xs text-muted-foreground">{roleLabel(log.actorRoles)}</div>
          </>
        ) : (
          <span className="text-muted-foreground">Chưa xác định</span>
        )}
      </TableCell>
      <TableCell className="text-sm whitespace-normal">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold">{actionLabel(log)}</span>
          {href && (
            <Link href={href} className="font-mono text-xs text-primary hover:underline">
              {log.resourceId!.slice(0, 8)}
            </Link>
          )}
          {log.detail?.portal === "client" && (
            <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">từ trang học viên</span>
          )}
        </div>
        {chips.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            {chips.map(([k, v]) => (
              <span key={k}>
                {DETAIL_LABEL[k]}:{" "}
                <span className="text-foreground">{Array.isArray(v) ? v.join(", ") || "(không còn quyền nào)" : String(v)}</span>
              </span>
            ))}
          </div>
        )}
        <div className="mt-1 font-mono text-[11px] text-muted-foreground" title={log.path}>
          {log.action}
        </div>
      </TableCell>
      <TableCell className="text-sm">
        <span className={ok ? "flex items-center gap-1.5 text-[oklch(0.45_0.12_155)]" : "flex items-center gap-1.5 text-destructive"}>
          {ok ? <CircleCheck className="size-4" /> : <CircleX className="size-4" />}
          {ok ? "Thành công" : `Thất bại (${log.statusCode})`}
        </span>
      </TableCell>
      <TableCell className="font-mono text-xs text-muted-foreground" title={log.userAgent ?? undefined}>
        {log.ip ?? "—"}
      </TableCell>
    </TableRow>
  );
}
