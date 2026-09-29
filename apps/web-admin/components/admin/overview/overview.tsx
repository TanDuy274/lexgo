"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, Users } from "lucide-react";
import { fetchApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/lexgo/empty-state";
import { PageHeader } from "@/components/lexgo/page-header";
import { cn } from "@/lib/utils";

/**
 * Tổng quan admin: chỉ những gì admin cần để ra quyết định.
 * 1. Học viên có đang học không (3 số + bài nộp 14 ngày) · 2. Nội dung có gì cần xử lý (chỉ hiện khi có)
 * · 3. Nên bổ sung câu ở đâu (phần học viên yếu nhất). Số học viên: analytics-svc C10
 * (docs/api-contracts/admin-overview.md); chưa có thì báo, không dùng số mẫu.
 */

type Loadable<T> = T | null | undefined;

type ContentStats = {
  byPart: { code: string; questions: number }[];
  total: number;
  missingLabels: number;
  missingExplanation: number;
  pending: number;
};

type JobsSummary = {
  failed_7d: number;
  stuck: number;
  last_error: string | null;
};

type Dim = {
  name: string;
  avg_mastery_pct: number;
  learners: number;
  n_answers: number;
};
type LearnerOverview = {
  learners: number;
  active_7d: number;
  attempts_total: number;
  attempts_7d: number;
  daily: { date: string; attempts: number }[];
  prediction: { avg_total: number | null; n_learners: number };
  parts: (Dim & { part_id: number })[];
  grammar_topics: (Dim & { topic_id: number })[];
};

const WEAK = 50;
/** Số câu mỗi Part trong một đề Full Test (chuẩn đề TOEIC LR) */
const PER_TEST: Record<number, number> = {
  1: 6,
  2: 25,
  3: 39,
  4: 30,
  5: 30,
  6: 16,
  7: 54,
};
/** Ngân hàng ít hơn 2 đề câu ở một Part thì bài luyện sẽ lặp lại câu học viên đã làm */
const THIN_TESTS = 2;
const PART_NAMES: Record<number, string> = {
  1: "Mô tả tranh",
  2: "Hỏi – đáp",
  3: "Hội thoại",
  4: "Bài nói",
  5: "Hoàn thành câu",
  6: "Hoàn thành đoạn văn",
  7: "Đọc hiểu",
};
/** Trang sinh câu bằng AI chỉ làm câu đơn; các Part theo nhóm mở trình soạn */
const AI_PARTS = [1, 2, 5];
const MAX_WEAK = 4;

async function load<T>(path: string): Promise<T | null> {
  try {
    return (await fetchApi(path, { silent: true })) as T;
  } catch {
    return null;
  }
}

export function AdminOverview() {
  const [content, setContent] = useState<Loadable<ContentStats>>(undefined);
  const [jobs, setJobs] = useState<Loadable<JobsSummary>>(undefined);
  const [learners, setLearners] =
    useState<Loadable<LearnerOverview>>(undefined);

  useEffect(() => {
    load<ContentStats>("/content-svc/questions/stats").then(setContent);
    load<JobsSummary>("/ai-svc/generate/jobs/summary").then(setJobs);
    load<LearnerOverview>("/analytics-svc/admin/overview").then(setLearners);
  }, []);

  const description = [
    content && `Ngân hàng ${content.total.toLocaleString("vi-VN")} câu`,
    learners && `${learners.learners} học viên`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      <PageHeader
        title="Tổng quan"
        description={
          description || "Học viên đang học thế nào, việc nào cần xử lý."
        }
      />

      <LearnerRow data={learners} />

      <div className="grid items-start gap-8 lg:grid-cols-2">
        <Todo content={content} jobs={jobs} />
        <WeakAreas data={learners} />
      </div>
    </div>
  );
}

// ---------- 1. Học viên có đang học không ----------

function LearnerRow({ data }: { data: Loadable<LearnerOverview> }) {
  if (data === undefined) return <Skeleton className="h-32 w-full" />;
  if (data === null) {
    return (
      <p className="text-sm text-muted-foreground">
        Chưa có số liệu học viên: analytics-svc chưa có endpoint tổng quan
        (C10).
      </p>
    );
  }
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_1.6fr_1fr]">
      <Tile
        label="Học viên hoạt động"
        value={`${data.active_7d} / ${data.learners}`}
        hint="có làm bài trong 7 ngày"
      />
      <Card>
        <CardContent className="flex items-end justify-between gap-6">
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">
              Bài nộp 7 ngày
            </span>
            <b className="text-[28px] leading-8">{data.attempts_7d}</b>
            <span className="text-xs text-muted-foreground">
              {data.attempts_total} bài từ trước tới nay
            </span>
          </div>
          <DailyBars days={data.daily} />
        </CardContent>
      </Card>
      <Tile
        label="Điểm dự đoán trung bình"
        value={data.prediction.avg_total ?? "—"}
        hint={
          data.prediction.n_learners
            ? `trên ${data.prediction.n_learners} học viên đủ dữ liệu`
            : "chưa ai đủ dữ liệu"
        }
      />
    </div>
  );
}

function Tile({
  label,
  value,
  hint,
}: {
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">{label}</span>
        <b className="text-[28px] leading-8">{value}</b>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </CardContent>
    </Card>
  );
}

/** Cột bài nộp 14 ngày: một màu, cột hôm nay đậm, chỉ ghi ngày đầu / cuối; số từng ngày khi rê chuột. */
function DailyBars({ days }: { days: LearnerOverview["daily"] }) {
  const max = Math.max(1, ...days.map((d) => d.attempts));
  const label = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return (
    <figure
      className="flex w-full max-w-64 flex-col gap-1"
      aria-label={`Bài nộp 14 ngày: ${days.map((d) => d.attempts).join(", ")}`}
    >
      <div className="flex h-14 items-end gap-0.5">
        {days.map((d, i) => (
          <span
            key={d.date}
            title={`${label(d.date)}: ${d.attempts} bài`}
            className={cn(
              "flex-1 rounded-t-sm",
              d.attempts === 0
                ? "bg-muted"
                : i === days.length - 1
                  ? "bg-primary"
                  : "bg-primary/40",
            )}
            style={{
              height: d.attempts
                ? `${Math.max(12, (d.attempts / max) * 100)}%`
                : "4px",
            }}
          />
        ))}
      </div>
      <figcaption className="flex justify-between text-[11px] text-muted-foreground">
        <span>{days[0] && label(days[0].date)}</span>
        <span>Hôm nay</span>
      </figcaption>
    </figure>
  );
}

// ---------- 2. Cần xử lý ----------

type TodoItem = { title: string; detail: string; count: number; href: string };

function Todo({
  content,
  jobs,
}: {
  content: Loadable<ContentStats>;
  jobs: Loadable<JobsSummary>;
}) {
  const items: TodoItem[] = [];
  if (content?.pending)
    items.push({
      title: "Duyệt câu hỏi",
      detail: "Câu chờ duyệt chưa được đưa vào đề và bài luyện",
      count: content.pending,
      href: "/dashboard/content/questions?status=pending",
    });
  if (content?.missingLabels)
    items.push({
      title: "Gắn nhãn câu hỏi",
      detail:
        "Thiếu chủ đề / độ khó thì bài luyện không chọn đúng mức cho học viên",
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
  if (jobs && jobs.failed_7d + jobs.stuck > 0)
    items.push({
      title: "Job AI lỗi hoặc treo",
      detail: [
        jobs.failed_7d && `${jobs.failed_7d} lỗi trong 7 ngày`,
        jobs.stuck && `${jobs.stuck} treo quá 30 phút`,
      ]
        .filter(Boolean)
        .join(" · "),
      count: jobs.failed_7d + jobs.stuck,
      href: "/dashboard/content/questions/generate-ai",
    });
  // Ngân hàng mỏng: gộp thành một việc, chỉ ra Part mỏng nhất so với số câu một đề cần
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
      detail: `${thin.length}/7 Part chưa đủ ${THIN_TESTS} đề câu, bài luyện sẽ lặp lại câu cũ. Mỏng nhất: Part ${thin[0].id} (${thin[0].n} câu, 1 đề cần ${PER_TEST[thin[0].id]})`,
      count: thin.length,
      href: `/dashboard/content/questions?part=P${thin[0].id}`,
    });

  return (
    <section className="flex flex-col gap-3" aria-labelledby="todo-title">
      <h2 id="todo-title" className="text-xl font-bold">
        Cần xử lý
      </h2>
      {content === undefined || jobs === undefined ? (
        <Skeleton className="h-32 w-full" />
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Không có việc nào cần xử lý.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((it) => (
            <li key={it.title}>
              <Link
                href={it.href}
                className="grid min-h-16 grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-4 rounded-xl border bg-card px-4 py-3 text-sm hover:bg-muted/40"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <b>{it.title}</b>
                  <span className="text-xs text-muted-foreground">
                    {it.detail}
                  </span>
                </span>
                <b className="text-lg">{it.count.toLocaleString("vi-VN")}</b>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- 3. Nên bổ sung câu ở đâu ----------

type WeakRow = Dim & { key: string; tag: string; href: string };

function WeakAreas({ data }: { data: Loadable<LearnerOverview> }) {
  const rows: WeakRow[] = data
    ? [
        ...data.parts.map((p) => ({
          ...p,
          key: `p${p.part_id}`,
          name: `Part ${p.part_id} · ${PART_NAMES[p.part_id] ?? ""}`,
          tag: "Part",
          href: AI_PARTS.includes(p.part_id)
            ? `/dashboard/content/questions/generate-ai?part=${p.part_id}&count=10`
            : `/dashboard/content/questions/new?part=P${p.part_id}`,
        })),
        ...data.grammar_topics.map((t) => ({
          ...t,
          key: `g${t.topic_id}`,
          tag: "Chủ đề",
          // Chủ đề ngữ pháp sinh ở Part 5, điền sẵn chủ đề
          href: `/dashboard/content/questions/generate-ai?part=5&topic=${t.topic_id}&count=10`,
        })),
      ]
        .sort((a, b) => a.avg_mastery_pct - b.avg_mastery_pct)
        .slice(0, MAX_WEAK)
    : [];

  return (
    <section className="flex flex-col gap-3" aria-labelledby="weak-title">
      <h2 id="weak-title" className="text-xl font-bold">
        Học viên yếu ở đâu
      </h2>
      {data === undefined ? (
        <Skeleton className="h-32 w-full" />
      ) : rows.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={Users}
              message={
                data === null
                  ? "Chưa có số liệu học viên: analytics-svc chưa có endpoint tổng quan (C10)."
                  : "Chưa có học viên nào làm bài."
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          <ul className="flex flex-col">
            {rows.map((r) => {
              const weak = r.avg_mastery_pct < WEAK;
              return (
                <li
                  key={r.key}
                  className="grid min-h-14 grid-cols-[minmax(0,12rem)_minmax(0,1fr)_3rem_auto] items-center gap-4 border-b text-sm"
                >
                  <span className="flex min-w-0 flex-col">
                    <b className="truncate">{r.name}</b>
                    <span className="text-xs text-muted-foreground">
                      {r.tag} · {r.learners} học viên
                    </span>
                  </span>
                  <span
                    className="h-2 overflow-hidden rounded-full bg-muted"
                    role="img"
                    aria-label={`Trung bình ${Math.round(r.avg_mastery_pct)}%`}
                  >
                    <span
                      className={cn(
                        "block h-full rounded-full",
                        weak ? "bg-warning" : "bg-primary",
                      )}
                      style={{ width: `${Math.min(100, r.avg_mastery_pct)}%` }}
                    />
                  </span>
                  <b className="text-right">{Math.round(r.avg_mastery_pct)}%</b>
                  <Button
                    variant="outline"
                    size="sm"
                    render={<Link href={r.href} />}
                    nativeButton={false}
                  >
                    Thêm câu
                  </Button>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-muted-foreground">
            Mức thành thạo trung bình của học viên. Thanh cam: dưới {WEAK}%.
          </p>
        </>
      )}
    </section>
  );
}
