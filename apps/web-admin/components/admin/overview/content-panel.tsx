"use client";

import Link from "next/link";
import type { ComponentType } from "react";
import {
  BookOpen,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Library,
  TriangleAlert,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Legend } from "./charts";
import {
  PART_NAMES,
  PER_TEST,
  THIN_TESTS,
  nf,
  type ContentStats,
  type JobsSummary,
  type Overview,
  type Source,
  type VocabStats,
} from "./data";
import { Loaded, Panel } from "./panel";

// ---------- Ngân hàng đủ ráp bao nhiêu đề ----------

/**
 * Mỗi Part quy ra "số đề": số câu chia cho số câu Part đó trong một đề Full (P1 6 câu, P7 54 câu…),
 * nên các Part so được với nhau trên cùng một trục. Tách kho đề thi / kho luyện tập.
 */
export function BankPanel({ all, practice, className }: { all: Source<ContentStats>; practice: Source<ContentStats>; className?: string }) {
  return (
    <Panel
      title="Độ phủ ngân hàng câu hỏi"
      description="Số câu mỗi Part quy ra số đề Full Test (1 đề cần P1 6 · P2 25 · P3 39 · P4 30 · P5 30 · P6 16 · P7 54 câu)"
      href="/dashboard/content/questions"
      hrefLabel="Ngân hàng"
      className={className}
    >
      <Loaded source={all} service="content-svc" skeleton="h-64">
        {(c) => {
          const practiceBy = new Map((practice?.data?.byPart ?? []).map((p) => [p.code, p.questions]));
          const rows = [1, 2, 3, 4, 5, 6, 7].map((id) => {
            const total = c.byPart.find((p) => p.code === `P${id}`)?.questions ?? 0;
            const prac = Math.min(total, practiceBy.get(`P${id}`) ?? 0);
            return { id, total, practice: prac, exam: total - prac, tests: total / PER_TEST[id] };
          });
          // chừa chỗ cho khe 2px giữa hai đoạn để thanh dài nhất không tràn khung
          const scale = Math.max(THIN_TESTS * 1.5, ...rows.map((r) => r.tests)) * 1.03;
          const at = (tests: number) => `${(tests / scale) * 100}%`;
          return (
            <>
              <ul className="flex flex-col gap-3">
                {rows.map((r) => {
                  const thin = r.tests < THIN_TESTS;
                  return (
                    <li key={r.id} className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_5.5rem] items-center gap-3 text-sm">
                      <Link href={`/dashboard/content/questions?part=P${r.id}`} className="flex min-w-0 flex-col leading-tight hover:underline">
                        <b className="truncate">
                          Part {r.id} <span className="font-normal text-muted-foreground">· {PART_NAMES[r.id]}</span>
                        </b>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {nf(r.total)} câu{practice?.data ? ` · ${nf(r.exam)} thi / ${nf(r.practice)} luyện` : ""}
                        </span>
                      </Link>
                      <span
                        className="relative flex h-3 w-full gap-0.5 rounded-full bg-muted"
                        role="img"
                        aria-label={`Part ${r.id}: ${nf(r.tests, 1)} đề, ${r.exam} câu kho đề thi, ${r.practice} câu kho luyện tập`}
                      >
                        {practice?.data ? (
                          <>
                            {r.exam > 0 && <span className="h-full rounded-l-full bg-viz-1 last:rounded-r-full" style={{ width: at(r.exam / PER_TEST[r.id]) }} />}
                            {r.practice > 0 && <span className="h-full rounded-r-full bg-viz-2 first:rounded-l-full" style={{ width: at(r.practice / PER_TEST[r.id]) }} />}
                          </>
                        ) : (
                          <span className="h-full rounded-full bg-viz-1" style={{ width: at(r.tests) }} />
                        )}
                        <span className="absolute -top-1 -bottom-1 w-px bg-foreground/50" style={{ left: at(THIN_TESTS) }} aria-hidden />
                      </span>
                      <span className="flex items-center justify-end gap-1 font-semibold tabular-nums">
                        {thin && <TriangleAlert className="size-3.5 text-warning-foreground" aria-label="Thiếu câu" />}
                        {nf(r.tests, 1)} đề
                      </span>
                    </li>
                  );
                })}
              </ul>
              <Legend
                items={[
                  ...(practice?.data
                    ? [
                        { label: "Kho đề thi", className: "bg-viz-1" },
                        { label: "Kho luyện tập", className: "bg-viz-2" },
                      ]
                    : []),
                  { label: `Vạch: tối thiểu ${THIN_TESTS} đề để bài luyện không lặp câu`, className: "w-px h-3 bg-foreground/50 rounded-none" },
                ]}
              />
            </>
          );
        }}
      </Loaded>
    </Panel>
  );
}

// ---------- Kho nội dung ----------

export function InventoryPanel({ data }: { data: Overview | undefined }) {
  const tiles: { icon: ComponentType<{ className?: string }>; label: string; source: Source<unknown>; value?: number; hint?: string; href: string }[] = [
    {
      icon: Library,
      label: "Câu hỏi",
      source: data?.content,
      value: data?.content?.data?.total,
      hint: data?.content?.data ? `${nf(data.content.data.aiGenerated)} câu do AI sinh` : undefined,
      href: "/dashboard/content/questions",
    },
    {
      icon: ClipboardList,
      label: "Đề đã xuất bản",
      source: data?.published,
      value: data?.published?.data?.meta?.total,
      hint: data?.draftTests?.data?.meta ? `${nf(data.draftTests.data.meta.total)} đề nháp` : undefined,
      href: "/dashboard/content/tests",
    },
    {
      icon: BookOpen,
      label: "Từ vựng",
      source: data?.vocab,
      value: data?.vocab?.data?.total,
      hint: data?.vocab?.data ? `${nf(data.vocab.data.pending)} từ chờ duyệt` : undefined,
      href: "/dashboard/content/vocabulary",
    },
  ];
  return (
    <Panel title="Kho nội dung" description="Những gì học viên đang có để học">
      <ul className="flex flex-col divide-y">
        {tiles.map((t) => (
          <li key={t.label}>
            <Link href={t.href} className="group flex items-center gap-3 py-3 first:pt-0">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/6 text-primary">
                <t.icon className="size-5" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-xs text-muted-foreground">{t.label}</span>
                {t.source === undefined ? (
                  <Skeleton className="h-6 w-16" />
                ) : (
                  <b className="text-xl leading-7">{t.value == null ? "—" : nf(t.value)}</b>
                )}
              </span>
              {t.hint && <span className="text-xs text-muted-foreground">{t.hint}</span>}
              <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------- Cần xử lý ----------

type TodoItem = { title: string; detail: string; count: number; href: string; urgent?: boolean };

export function todoItems(content?: ContentStats, jobs?: JobsSummary, vocab?: VocabStats): TodoItem[] {
  const items: TodoItem[] = [];
  if (jobs && jobs.failed_7d + jobs.stuck > 0)
    items.push({
      title: "Job AI lỗi hoặc treo",
      detail: [jobs.failed_7d && `${jobs.failed_7d} lỗi trong 7 ngày`, jobs.stuck && `${jobs.stuck} treo quá 30 phút`]
        .filter(Boolean)
        .join(" · "),
      count: jobs.failed_7d + jobs.stuck,
      href: "/dashboard/content/exam-pool?lots=all",
      urgent: true,
    });
  if (content?.pending)
    items.push({
      title: "Duyệt câu hỏi",
      detail: "Câu chờ duyệt chưa được đưa vào đề và bài luyện",
      count: content.pending,
      href: "/dashboard/content/questions?status=pending",
    });
  if (vocab?.pending)
    items.push({
      title: "Duyệt từ vựng",
      detail: "Từ chờ duyệt chưa vào bộ từ của học viên",
      count: vocab.pending,
      href: "/dashboard/content/vocabulary",
    });
  if (content?.missingLabels)
    items.push({
      title: "Gắn nhãn câu hỏi",
      detail: "Thiếu chủ đề / độ khó thì bài luyện không chọn đúng mức cho học viên",
      count: content.missingLabels,
      href: "/dashboard/content/questions?missing=labels",
    });
  if (content?.missingExplanation)
    items.push({
      title: "Viết giải thích",
      detail: "Học viên xem lại câu sai sẽ không có lời giải",
      count: content.missingExplanation,
      href: "/dashboard/content/questions?missing=explanation",
    });
  const thin = (content?.byPart ?? [])
    .map((p) => {
      const id = Number(p.code.slice(1));
      return { id, n: p.questions, tests: p.questions / (PER_TEST[id] ?? 1) };
    })
    .filter((p) => p.tests < THIN_TESTS)
    .sort((a, b) => a.tests - b.tests);
  if (thin.length)
    items.push({
      title: "Bổ sung câu cho ngân hàng",
      detail: `${thin.length}/7 Part chưa đủ ${THIN_TESTS} đề câu. Mỏng nhất: Part ${thin[0].id} (${thin[0].n} câu, 1 đề cần ${PER_TEST[thin[0].id]})`,
      count: thin.length,
      href: `/dashboard/content/questions?part=P${thin[0].id}`,
    });
  return items;
}

export function TodoPanel({ data, className }: { data: Overview | undefined; className?: string }) {
  const ready = data?.content !== undefined && data?.jobs !== undefined;
  const items = todoItems(data?.content?.data, data?.jobs?.data, data?.vocab?.data);
  return (
    <Panel title="Cần xử lý" description="Việc đang chặn học viên hoặc nội dung" className={className}>
      {!ready ? (
        <Skeleton className="h-48 w-full" />
      ) : items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-success/12 text-[oklch(0.45_0.12_155)]">
            <CircleCheck className="size-6" />
          </span>
          <b>Không có việc tồn đọng</b>
          <span className="text-sm text-muted-foreground">Câu đã duyệt, đủ nhãn và giải thích; job AI chạy bình thường.</span>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((it) => (
            <li key={it.title}>
              <Link
                href={it.href}
                className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-background/60 px-3.5 py-3 text-sm transition-colors hover:bg-muted/60"
              >
                <span className={it.urgent ? "size-2 rounded-full bg-destructive" : "size-2 rounded-full bg-warning"} aria-hidden />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <b>{it.title}</b>
                  <span className="text-xs text-muted-foreground">{it.detail}</span>
                </span>
                <span className="flex items-center gap-1">
                  <b className="text-lg tabular-nums">{nf(it.count)}</b>
                  <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
