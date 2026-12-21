"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, ChevronDown, Loader2, RefreshCw, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, fetchApi } from "@/lib/api";
import { POOL_LABELS, type QuestionPool, type Topic } from "@/lib/content";
import {
  cancelLot,
  DIFFICULTY_LABEL,
  getLot,
  GROUP_PARTS,
  isRunning,
  listLots,
  refillLot,
  reviewHref,
  STAGE_LABEL,
  type JobStatus,
  type Lot,
  type LotDetail,
} from "@/lib/generate";
import { cn } from "@/lib/utils";

const POLL_MS = 5000;

const STATUS: Record<JobStatus, { label: string; variant: "neutral" | "warning" | "success" | "danger" }> = {
  queued: { label: "Chờ", variant: "neutral" },
  processing: { label: "Đang sinh", variant: "warning" },
  done: { label: "Xong", variant: "success" },
  failed: { label: "Lỗi", variant: "danger" },
  cancelled: { label: "Đã hủy", variant: "neutral" },
};

/**
 * Lô gần đây (docs/phan_tich_sinh_bang_ai.md §3.2): lô lưu ở server nên rời trang vẫn theo dõi tiếp.
 * Có lô đang chạy thì hỏi lại mỗi 5 giây; lô kết thúc thì gọi `onFinished` (để trang tải lại độ phủ).
 */
export function LotsPanel({
  pool,
  reloadKey = 0,
  onFinished,
  testId,
}: {
  /** Kho hiện mặc định (người dùng đổi được bằng chip); bỏ trống = mọi kho */
  pool?: QuestionPool;
  /** Tăng khi vừa đặt lô mới, để tải lại ngay */
  reloadKey?: number;
  onFinished?: () => void;
  /** Chỉ các lô sinh cho một đề đang ráp (trình dựng đề); khi đó không có chip chọn kho */
  testId?: string;
}) {
  const [filter, setFilter] = useState<QuestionPool | "all">(pool ?? "all");
  const [lots, setLots] = useState<Lot[] | null | undefined>(undefined);
  const [topics, setTopics] = useState<Map<number, string>>(new Map());
  const running = useRef<Set<string>>(new Set());

  const load = useCallback(() => {
    listLots(filter === "all" ? undefined : filter, 20, testId)
      .then((data) => {
        const nowRunning = new Set(data.filter((l) => isRunning(l.status)).map((l) => l.job_id));
        const finished = data.filter((l) => running.current.has(l.job_id) && !nowRunning.has(l.job_id));
        running.current = nowRunning;
        setLots(data);
        // Lô kết thúc trong lúc đang mở trang: báo ngay, không bắt người soạn canh danh sách
        for (const l of finished) {
          const what = `Lô ${l.request?.part_code ?? ""}`.trim();
          if (l.status === "done")
            toast.success(`${what} xong: ${l.result?.created ?? 0}/${l.result?.requested ?? 0} câu`, {
              description: l.result?.rejected ? `${l.result.rejected} câu / nhóm bị loại, xem lý do ở lô.` : "Câu đã vào Chờ duyệt.",
            });
          else if (l.status === "failed") toast.error(`${what} lỗi`, { description: l.error ?? undefined });
        }
        if (finished.length) onFinished?.();
      })
      .catch(() => setLots((prev) => prev ?? null));
  }, [filter, onFinished, testId]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  useEffect(() => {
    fetchApi("/content-svc/taxonomy/grammar-topics", { silent: true })
      .then((ts: Topic[]) => setTopics(new Map(ts.map((t) => [t.id, t.name]))))
      .catch(() => {});
  }, []);

  const anyRunning = !!lots?.some((l) => isRunning(l.status));
  useEffect(() => {
    if (!anyRunning) return;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [anyRunning, load]);

  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex flex-col">
          <h2 className="font-display text-base font-bold">{testId ? "Lô AI của đề này" : "Lô gần đây"}</h2>
          <span className="text-xs text-muted-foreground">Lưu ở server, rời trang vẫn chạy tiếp</span>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Tải lại" onClick={load}>
          <RefreshCw />
        </Button>
      </div>
      <div role="radiogroup" aria-label="Kho" className={cn("flex gap-1.5 border-b px-4 py-2", testId && "hidden")}>
        {(["all", "exam", "practice"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={filter === k}
            onClick={() => {
              setLots(undefined);
              setFilter(k);
            }}
            className={cn(
              "cursor-pointer rounded-full px-2.5 py-1 text-xs transition-colors",
              filter === k ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            {k === "all" ? "Tất cả" : k === "exam" ? "Kho đề" : "Kho luyện"}
          </button>
        ))}
      </div>
      {lots === undefined ? (
        <div className="flex flex-col gap-2 p-4">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : lots === null ? (
        <p className="flex items-center gap-2 p-4 text-sm text-destructive">
          <AlertTriangle className="size-4" /> Không tải được danh sách lô.
        </p>
      ) : lots.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">Chưa có lô nào. Đặt yêu cầu ở form để bắt đầu.</p>
      ) : (
        <ul className="max-h-[640px] overflow-y-auto">
          {lots.map((l) => (
            <LotRow key={l.job_id} lot={l} topics={topics} onChanged={load} showPool={filter === "all"} />
          ))}
        </ul>
      )}
    </section>
  );
}

function lotTitle(l: Lot, topics: Map<number, string>): string {
  const r = l.request;
  if (!r) return "Lô sinh câu";
  const group = GROUP_PARTS.includes(r.part_code);
  const topic = (r.grammar_topic_ids ?? []).map((id) => topics.get(id)).filter(Boolean).join(", ");
  return [
    r.part_code,
    topic || (r.question_format === "vocabulary" ? "Từ vựng" : null),
    DIFFICULTY_LABEL[r.difficulty],
    group ? `${r.count} nhóm` : `${r.count} câu`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function time(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso.endsWith("Z") ? iso : `${iso}Z`);
  return d.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
}

/** Số phút từ lúc đặt lô (để báo lô chờ lâu bất thường) */
function minutesSince(iso: string | null): number {
  if (!iso) return 0;
  return Math.floor((Date.now() - new Date(iso.endsWith("Z") ? iso : `${iso}Z`).getTime()) / 60000);
}
/** Lô vẫn "Chờ" sau ngần này phút: thường là ai-consumer (bộ xử lý hàng đợi) đang dừng */
const QUEUED_WARN_MIN = 5;

function LotRow({
  lot: l,
  topics,
  onChanged,
  showPool,
}: {
  lot: Lot;
  topics: Map<number, string>;
  onChanged: () => void;
  showPool: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<LotDetail | null>(null);
  const [busy, setBusy] = useState(false);
  // Số câu của lô còn chờ duyệt (null = chưa biết); nút "Duyệt lô này" dựa vào đây để không hiện mãi
  const [pending, setPending] = useState<number | null>(null);
  const r = l.result;
  const missing = r ? Math.max(0, r.requested_units - r.created_units) : l.status === "failed" ? l.request?.count ?? 0 : 0;
  const refilled = !!l.refilled_by;
  const ended = !isRunning(l.status);
  const unit = l.request && GROUP_PARTS.includes(l.request.part_code) ? "nhóm" : "câu";

  const hasCreated = !!r && r.created > 0;
  const lotEnded = !isRunning(l.status);
  useEffect(() => {
    if (!hasCreated || !lotEnded) return;
    let cancelled = false;
    const loadPending = () => {
      const params = new URLSearchParams({ sourceRef: l.job_id, reviewStatus: "pending", limit: "1" });
      fetchApi(`/content-svc/questions?${params}`, { silent: true })
        .then((res) => !cancelled && setPending(res?.meta?.total ?? null))
        .catch(() => {});
    };
    loadPending();
    // Duyệt ở tab khác rồi quay lại: tự cập nhật số câu chờ duyệt, không cần tải lại trang
    const onVisible = () => document.visibilityState === "visible" && loadPending();
    window.addEventListener("focus", loadPending);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", loadPending);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // `l` đổi mỗi lần danh sách lô được tải lại (nút Tải lại / bộ lọc), nên số cũng được làm mới theo
  }, [hasCreated, lotEnded, l]);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && !detail) getLot(l.job_id).then(setDetail).catch(() => {});
  };

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      onChanged();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-col gap-1.5 border-b px-4 py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-sm font-semibold">{lotTitle(l, topics)}</span>
        <Badge variant={STATUS[l.status].variant} className="shrink-0">
          {isRunning(l.status) && <Loader2 className="animate-spin" />}
          {STATUS[l.status].label}
          {r && ` ${r.created_units}/${r.requested_units}`}
        </Badge>
      </div>
      <span className="text-xs text-muted-foreground">
        {time(l.created_at)}
        {showPool && l.pool ? ` · ${POOL_LABELS[l.pool]}` : ""}
        {r ? ` · ${r.llm_calls} lượt AI` : ""}
        {r?.rejected ? ` · ${r.rejected} bị loại` : ""}
      </span>
      {l.status === "queued" && minutesSince(l.created_at) >= QUEUED_WARN_MIN && (
        <span className="text-xs text-warning-foreground">
          Chờ đã {minutesSince(l.created_at)} phút: bộ xử lý AI có thể đang dừng. Có thể huỷ lô rồi đặt lại sau.
        </span>
      )}
      {l.error && l.status !== "done" && (
        <span className="line-clamp-2 text-xs text-destructive" title={l.error}>
          {l.error}
        </span>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {r && r.created > 0 && (
          pending === 0 ? (
            <>
              <Badge variant="success">Đã duyệt hết</Badge>
              <Button size="xs" variant="ghost" render={<Link href={reviewHref(l)} />} nativeButton={false}>
                Xem lại <ArrowRight />
              </Button>
            </>
          ) : (
            <Button size="xs" render={<Link href={reviewHref(l)} />} nativeButton={false}>
              Duyệt lô này{pending ? ` (${pending} chờ duyệt)` : ""}
            </Button>
          )
        )}
        {ended && missing > 0 && refilled && <span className="text-xs text-muted-foreground">Đã sinh bù</span>}
        {ended && missing > 0 && !refilled && (
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => act(() => refillLot(l.job_id), `Đã đặt lô sinh bù ${missing} ${unit}`)}
          >
            <RefreshCw /> Sinh bù {missing} {unit}
          </Button>
        )}
        {isRunning(l.status) && (
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => act(() => cancelLot(l.job_id), "Đã hủy lô")}>
            <X /> Hủy
          </Button>
        )}
        {l.test_id && (
          <Button
            size="xs"
            variant="ghost"
            render={<Link href={`/dashboard/content/tests/${l.test_id}`} />}
            nativeButton={false}
          >
            Quay lại đề <ArrowRight />
          </Button>
        )}
        {ended && (r?.rejected || l.status === "failed") ? (
          <Button size="xs" variant="ghost" onClick={toggle} aria-expanded={open}>
            Lý do <ChevronDown className={cn("transition-transform", open && "rotate-180")} />
          </Button>
        ) : null}
      </div>
      {open && (
        <div className="mt-1 flex flex-col gap-2 rounded-lg bg-muted px-3 py-2 text-xs">
          {!detail ? (
            <Skeleton className="h-8 w-full" />
          ) : detail.rejected.length === 0 ? (
            <span className="text-muted-foreground">{detail.error_message ?? "Không có câu bị loại."}</span>
          ) : (
            detail.rejected.map((x, i) => (
              <div key={i} className="flex flex-col gap-0.5">
                <span className="font-semibold">{STAGE_LABEL[x.stage]}</span>
                <span>{x.reasons.join(" ")}</span>
                {x.preview && <span className="truncate text-muted-foreground">“{x.preview}”</span>}
              </div>
            ))
          )}
        </div>
      )}
    </li>
  );
}
