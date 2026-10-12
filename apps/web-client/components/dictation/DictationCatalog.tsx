"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight, Headphones, Loader2, MoreVertical, PenLine, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EmptyState } from "@/components/lexgo/empty-state";
import { cn } from "@/lib/utils";
import { PART_NAMES } from "@/lib/toeic";
import {
  dictationHref,
  fetchDictationCatalog,
  resetDictationProgress,
  type DictationCatalogPart,
  type DictationCatalogTest,
} from "@/lib/dictation-api";

const TYPE_LABEL: Record<string, string> = {
  full_test: "Đề đầy đủ",
  mini_test: "Đề rút gọn",
  part_practice: "Bài luyện Part",
};

type Status = "new" | "doing" | "done";
type Filter = "all" | Status;
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "doing", label: "Đang luyện" },
  { value: "new", label: "Chưa làm" },
  { value: "done", label: "Đã xong" },
];
// Số thẻ tối đa ở khu "Đang luyện dở"
const RECENT = 4;

const statusOf = (p: DictationCatalogPart): Status =>
  !p.progress || p.progress.done === 0 ? "new" : p.progress.done >= p.sentences ? "done" : "doing";

/** Tab "Nghe chép": đang luyện dở, lọc theo trạng thái, mỗi đề một hàng × Part 1–4 kèm tiến độ */
export function DictationCatalog() {
  const [tests, setTests] = useState<DictationCatalogTest[] | null>(null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [resetting, setResetting] = useState<{ test: DictationCatalogTest; partId: number } | null>(null);

  const load = useCallback(() => {
    fetchDictationCatalog()
      .then(setTests)
      .catch(() => setError(true));
  }, []);
  useEffect(load, [load]);

  if (error || (tests && tests.length === 0)) {
    return (
      <div className="rounded-2xl border bg-card p-6">
        <EmptyState
          icon={PenLine}
          message={
            error
              ? "Không tải được danh sách bài nghe chép. Thử tải lại trang."
              : "Chưa có bài nghe chép nào. Bài nghe chép được dựng từ audio các đề đã xuất bản."
          }
        />
      </div>
    );
  }
  if (!tests) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const signedIn = tests.some((t) => t.parts.some((p) => p.progress));
  const recent = tests
    .flatMap((t) => t.parts.map((p) => ({ test: t, part: p })))
    .filter(({ part }) => statusOf(part) === "doing")
    .sort((a, b) => (b.part.progress?.lastAt ?? "").localeCompare(a.part.progress?.lastAt ?? ""))
    .slice(0, RECENT);
  const rows = tests
    .map((t) => ({ ...t, single: t.parts.length === 1, parts: t.parts.filter((p) => filter === "all" || statusOf(p) === filter) }))
    .filter((t) => t.parts.length > 0);
  // Đề nhiều Part (Full / Mini): mỗi đề một mục. Bài luyện một Part: gom chung một lưới, xếp theo Part rồi theo tên
  // (mỗi bài một mục riêng thì mục nào cũng chỉ có một thẻ → danh sách dài và trống)
  const multiRows = rows.filter((t) => !t.single);
  const singles = rows
    .filter((t) => t.single)
    .map((t) => ({ test: t, part: t.parts[0] }))
    .sort((a, b) => a.part.partId - b.part.partId || a.test.title.localeCompare(b.test.title, "vi", { numeric: true }));
  const onReset = (test: DictationCatalogTest, partId: number) => setResetting({ test, partId });

  return (
    <div className="space-y-8">
      <p className="text-sm text-muted-foreground">
        Nghe từng câu rồi điền từ còn thiếu (Nghe chép), lật từ để tự kiểm tra (Nghe check) hoặc nghe liền cả bài có
        script và dịch nghĩa (Nghe full). Tiến độ được lưu theo tài khoản, mở lại sẽ tiếp tục từ câu chưa làm.
      </p>

      {recent.length > 0 && (
        <section>
          <h3 className="mb-3 font-display text-lg font-bold">Đang luyện dở</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {recent.map(({ test, part }) => (
              <PartCard key={`${test.id}-${part.partId}`} test={test} part={part} showTitle onReset={onReset} />
            ))}
          </div>
        </section>
      )}

      {signedIn && (
        <div role="radiogroup" aria-label="Lọc theo trạng thái" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                filter === f.value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {rows.length === 0 && (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Không có bài nào ở trạng thái này.
        </p>
      )}
      {multiRows.map((t) => (
        <section key={t.id}>
          <div className="mb-3 flex items-center gap-2.5">
            <span className="h-5 w-1 rounded-full bg-primary" />
            <h3 className="font-display text-lg font-bold">{t.title}</h3>
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
              {TYPE_LABEL[t.type] ?? t.type}
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {t.parts.map((p) => (
              <PartCard key={p.partId} test={t} part={p} onReset={onReset} />
            ))}
          </div>
        </section>
      ))}

      {singles.length > 0 && (
        <section>
          <div className="mb-3 flex items-center gap-2.5">
            <span className="h-5 w-1 rounded-full bg-primary" />
            <h3 className="font-display text-lg font-bold">{TYPE_LABEL.part_practice}</h3>
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
              {singles.length} bài
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {singles.map(({ test, part }) => (
              <PartCard key={`${test.id}-${part.partId}`} test={test} part={part} showTitle onReset={onReset} />
            ))}
          </div>
        </section>
      )}

      <AlertDialog open={!!resetting} onOpenChange={(o) => !o && setResetting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Làm lại {resetting && `Part ${resetting.partId} · ${resetting.test.title}`}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Xoá tiến độ nghe chép của Part này để luyện lại từ câu đầu. Câu dùng chung với đề khác (vd đề rút gọn lấy
              từ đề đầy đủ) cũng được đặt lại.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                if (!resetting) return;
                try {
                  await resetDictationProgress(resetting.test.id, resetting.partId);
                  toast.success("Đã đặt lại tiến độ");
                  load();
                } catch {
                  toast.error("Không đặt lại được, thử lại sau");
                }
                setResetting(null);
              }}
            >
              Làm lại
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PartCard({
  test,
  part: p,
  showTitle,
  onReset,
}: {
  test: DictationCatalogTest;
  part: DictationCatalogPart;
  showTitle?: boolean;
  onReset: (test: DictationCatalogTest, partId: number) => void;
}) {
  const status = statusOf(p);
  const done = Math.min(p.progress?.done ?? 0, p.sentences);
  const pct = p.sentences ? Math.round((done / p.sentences) * 100) : 0;
  const href = dictationHref(test.id, p.partId);

  return (
    <div className="flex flex-col rounded-2xl bg-card p-5 shadow-(--shadow-card) transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
          Part {p.partId}
        </span>
        <div className="flex min-w-0 items-center gap-1">
          <span className="truncate text-xs text-muted-foreground">{PART_NAMES[p.partId]}</span>
          {status !== "new" && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    aria-label="Tuỳ chọn"
                    className="-mr-1.5 grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                }
              />
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => onReset(test, p.partId)}>
                  <RotateCcw /> Làm lại từ đầu
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
      {showTitle && (
        <p title={test.title} className="mt-3 truncate font-display text-sm font-semibold">
          {test.title}
        </p>
      )}
      <Link href={href} className={cn("flex items-center gap-3", showTitle ? "mt-2" : "mt-4")}>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          {status === "done" ? <CheckCircle2 className="h-5 w-5" /> : <Headphones className="h-5 w-5" />}
        </span>
        <div>
          <p className="font-display text-2xl font-bold leading-none">
            {p.sentences} <span className="text-base font-medium text-muted-foreground">câu</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {p.tracks} {p.partId <= 2 ? "câu hỏi" : "đoạn"}
          </p>
        </div>
      </Link>

      <div className="mt-4 border-t pt-3">
        {p.progress && status !== "new" && (
          <div className="mb-3">
            <div className="mb-1 flex justify-between text-xs text-muted-foreground">
              <span>
                {done}/{p.sentences} câu{p.progress.correct ? ` · ${p.progress.correct} tự điền đúng` : ""}
              </span>
              <span className="tabular-nums">{pct}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={cn("h-full rounded-full", status === "done" ? "bg-success" : "bg-primary")}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {status === "new" ? "Chưa bắt đầu" : status === "done" ? "Đã xong" : "Đang luyện"}
          </span>
          <Link href={href} className={cn(buttonVariants({ size: "sm" }), "h-8 gap-1 rounded-lg px-3")}>
            {status === "new" ? "Luyện tập" : status === "done" ? "Luyện lại" : "Tiếp tục"}
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
