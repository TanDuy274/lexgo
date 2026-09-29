"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { ChevronRight, History } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, RowsSkeleton } from "@/components/lexgo/empty-state";
import { PageHeader } from "@/components/lexgo/page-header";
import { AppShell } from "@/components/app-shell";

type Attempt = {
  id: string;
  testId: string;
  mode: "exam" | "practice";
  scope: string | null;
  status: string;
  submittedAt: string | null;
  scores?: { total?: number; listening?: number; reading?: number } | null;
};
type Detail = { answers?: { isCorrect?: boolean }[] };
type Filter = "all" | "exam" | "practice";

const PAGE = 20;

/** Tên khi đề không nằm trong danh sách đề đã publish (vd. đề luyện chủ đề sinh riêng cho người học). */
function scopeLabel(a: Attempt) {
  if (a.scope === "targeted") return "Luyện theo chủ đề";
  if (a.scope === "listening") return "Phần Nghe";
  if (a.scope === "reading") return "Phần Đọc";
  if (a.scope?.startsWith("parts-"))
    return `Luyện Part ${a.scope.slice(6).split(/[-_]/).join(", ")}`;
  return "Bài làm";
}

/**
 * Lịch sử làm bài (artboard HistoryV2): danh sách gọn, bấm để mở kết quả.
 * Điểm quy đổi chỉ hiện với bài thi Full Test; các bài khác hiện số câu đúng.
 */
export default function HistoryPage() {
  const [attempts, setAttempts] = useState<Attempt[] | null | undefined>(
    undefined,
  );
  const [titles, setTitles] = useState<
    Record<string, { title: string; type: string }>
  >({});
  const [details, setDetails] = useState<
    Record<string, { correct: number; total: number }>
  >({});
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState(PAGE);
  // id đã gọi chi tiết: tránh gọi lại khi trang render lại trong lúc đang tải
  const requested = useRef(new Set<string>());

  useEffect(() => {
    apiFetch("/api/practice-svc/attempts")
      .then((r) => (r.ok ? r.json() : null))
      .then((list: Attempt[] | null) =>
        setAttempts(
          (list ?? [])
            .filter((a) => a.status === "submitted" && a.submittedAt)
            .sort(
              (a, b) =>
                new Date(b.submittedAt!).getTime() -
                new Date(a.submittedAt!).getTime(),
            ),
        ),
      )
      .catch(() => setAttempts(null));
    apiFetch("/api/content-svc/tests?limit=100")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (d: { data?: { id: string; title: string; type: string }[] } | null) =>
          setTitles(
            Object.fromEntries(
              (d?.data ?? []).map((t) => [
                t.id,
                { title: t.title, type: t.type },
              ]),
            ),
          ),
      )
      .catch(() => {});
  }, []);

  const rows = useMemo(
    () => (attempts ?? []).filter((a) => filter === "all" || a.mode === filter),
    [attempts, filter],
  );
  const visible = rows.slice(0, shown);

  // Số câu đúng chỉ có trong chi tiết bài → tải cho các dòng đang hiện
  useEffect(() => {
    const missing = visible
      .filter((a) => !requested.current.has(a.id))
      .map((a) => a.id);
    if (!missing.length) return;
    missing.forEach((id) => requested.current.add(id));
    Promise.all(
      missing.map((id) =>
        apiFetch(`/api/practice-svc/attempts/${id}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d: Detail | null) => [id, d] as const)
          .catch(() => [id, null] as const),
      ),
    ).then((pairs) => {
      setDetails((prev) => {
        const next = { ...prev };
        for (const [id, d] of pairs) {
          const answers = d?.answers ?? [];
          next[id] = {
            correct: answers.filter((x) => x.isCorrect).length,
            total: answers.length,
          };
        }
        return next;
      });
    });
  }, [visible]);

  const exams = (attempts ?? []).filter(
    (a) => a.mode === "exam" && a.scope === "full",
  ).length;

  return (
    <AppShell>
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 p-4 sm:p-10">
        <PageHeader
          title="Lịch sử làm bài"
          breadcrumb={[
            { label: "Lộ trình học", href: "/journey" },
            { label: "Lịch sử làm bài" },
          ]}
          description={
            attempts?.length
              ? `${attempts.length} bài · ${exams} bài thi Full Test`
              : undefined
          }
          action={
            attempts?.length ? (
              <Tabs
                value={filter}
                onValueChange={(v) => {
                  setFilter(v as Filter);
                  setShown(PAGE);
                }}
              >
                <TabsList>
                  <TabsTrigger value="all">Tất cả</TabsTrigger>
                  <TabsTrigger value="exam">Thi</TabsTrigger>
                  <TabsTrigger value="practice">Luyện</TabsTrigger>
                </TabsList>
              </Tabs>
            ) : undefined
          }
        />

        {attempts === undefined ? (
          <RowsSkeleton rows={6} />
        ) : !attempts?.length ? (
          <Card>
            <CardContent>
              <EmptyState
                icon={History}
                message={
                  attempts === null
                    ? "Chưa tải được lịch sử làm bài."
                    : "Bạn chưa làm bài nào."
                }
                action={
                  <Button
                    render={<Link href="/practice/full-test" />}
                    nativeButton={false}
                  >
                    Làm Full Test
                  </Button>
                }
              />
            </CardContent>
          </Card>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Không có bài nào ở mục này.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {visible.map((a) => {
              const t = titles[a.testId];
              const isFull =
                a.mode === "exam" &&
                a.scope === "full" &&
                t?.type === "full_test";
              const d = details[a.id];
              return (
                <li key={a.id}>
                  <Link
                    href={`/practice/results/${a.id}`}
                    className="grid min-h-15 grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-4 rounded-xl border bg-card px-4 py-2 text-sm hover:bg-muted/40"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <b className="truncate">{t?.title ?? scopeLabel(a)}</b>
                      <span className="text-xs text-muted-foreground">
                        {a.mode === "exam" ? "Thi thử" : "Luyện"} ·{" "}
                        {format(new Date(a.submittedAt!), "HH:mm dd/MM/yyyy")}
                      </span>
                    </span>
                    <span className="text-right">
                      {isFull ? (
                        <>
                          <b className="text-base">{a.scores?.total ?? "—"}</b>{" "}
                          <span className="text-muted-foreground">điểm</span>
                        </>
                      ) : d ? (
                        <>
                          <b className="text-base">
                            {d.correct} / {d.total}
                          </b>{" "}
                          <span className="text-muted-foreground">
                            câu đúng
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">…</span>
                      )}
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {rows.length > shown && (
          <Button
            variant="outline"
            className="self-center"
            onClick={() => setShown((n) => n + PAGE)}
          >
            Xem thêm {Math.min(PAGE, rows.length - shown)} bài
          </Button>
        )}
      </div>
    </AppShell>
  );
}
