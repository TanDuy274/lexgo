"use client";

import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, RowsSkeleton } from "@/components/lexgo/empty-state";
import { NextActionCard } from "@/components/lexgo/next-action-card";
import { SkillList, type SkillRow } from "@/components/lexgo/skill-list";
import type { Mastery, NextAction, Prediction, Strengths } from "@/lib/analytics-api";
import { partLabel, targetedPracticeHref } from "@/lib/toeic";
import { cn } from "@/lib/utils";

/** Trạng thái tải của một card: undefined = đang tải, null = chưa có dữ liệu / lỗi. */
export type Loadable<T> = T | null | undefined;

function CardLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button variant="link" className="px-0" render={<Link href={href} />} nativeButton={false}>
      {children}
    </Button>
  );
}

// ---------- Dự đoán điểm ----------

export function PredictionCard({
  data,
  showDetailLink = true,
}: {
  data: Loadable<Prediction>;
  /** Tắt khi đang ở chính trang chi tiết (/analytics) */
  showDetailLink?: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Dự đoán điểm TOEIC</CardTitle>
        {data && showDetailLink && (
          <CardAction>
            <CardLink href="/analytics">Xem chi tiết</CardLink>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {data === undefined ? (
          <div className="flex flex-col gap-4" aria-busy="true" aria-label="Đang tải">
            <Skeleton className="h-14 w-40" />
            <Skeleton className="h-px w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
          </div>
        ) : data === null || (!data.listening && !data.reading) ? (
          <EmptyState
            icon={BarChart3}
            message="Chưa đủ dữ liệu để dự đoán điểm. Làm một bài Full Test hoặc vài bài luyện để hệ thống ước lượng trình độ của bạn."
            action={
              <Button variant="outline" render={<Link href="/practice/full-test" />} nativeButton={false}>
                Làm Full Test
              </Button>
            }
          />
        ) : (
          <>
            {data.total ? (
              <div className="flex flex-wrap items-baseline gap-3">
                {/* Ít dữ liệu: số nhạt đi để không bị đọc như điểm chắc chắn */}
                <span
                  className={cn(
                    "font-display text-5xl leading-14 font-bold tabular-nums",
                    data.confidence === "low" ? "text-muted-foreground" : "text-primary",
                  )}
                >
                  {data.total.point}
                </span>
                <span className="text-sm text-muted-foreground">
                  khoảng {data.total.low} – {data.total.high}
                </span>
                {data.confidence === "low" && (
                  <Badge variant="outline">Ước lượng sơ bộ</Badge>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Cần làm cả phần Nghe và phần Đọc để dự đoán điểm tổng.
              </p>
            )}
            <Separator />
            <dl className="flex flex-col gap-3 text-sm">
              {(
                [
                  ["Listening", data.listening],
                  ["Reading", data.reading],
                ] as const
              ).map(([label, r]) => (
                <div key={label} className="flex justify-between gap-4">
                  <dt className="font-semibold">{label}</dt>
                  <dd className="tabular-nums">
                    {r ? (
                      <>
                        <b>{r.point}</b>{" "}
                        <span className="text-muted-foreground">
                          ({r.low} – {r.high})
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">Chưa làm câu nào</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-muted-foreground">
              Ước lượng từ {data.n_answers} câu trả lời của bạn
              {data.confidence === "low" ? ", độ tin cậy còn thấp" : ""}. Không phải điểm chính thức
              của ETS.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ---------- Học gì tiếp ----------

/** Link mở bài luyện theo gợi ý của AI. */
export function nextActionHref(a: NextAction) {
  return targetedPracticeHref({
    type: a.dimension_type === "grammar_topic" ? "grammar" : "part",
    id: a.dimension_id,
    name: a.name,
    n: a.suggested.n_questions,
    difficulty: a.suggested.difficulty,
  });
}

export function NextActionBlock({ data }: { data: Loadable<NextAction> }) {
  if (data === undefined) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-3" aria-busy="true" aria-label="Đang tải">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-11 w-36" />
        </CardContent>
      </Card>
    );
  }
  if (data === null) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-bold">Học gì tiếp</CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={CraneIcon}
            message="Chưa có gợi ý. Làm vài bài luyện để AI biết bạn đang yếu ở đâu."
            action={
              <Button variant="outline" render={<Link href="/practice/reading" />} nativeButton={false}>
                Luyện Reading
              </Button>
            }
          />
        </CardContent>
      </Card>
    );
  }
  const title = data.dimension_type === "part" ? partLabel(data.dimension_id) : data.name;
  return (
    <NextActionCard
      stacked
      title={title}
      tag={data.dimension_type === "grammar_topic" && data.part_id ? `Part ${data.part_id}` : undefined}
      reason={data.reasons.join(" · ")}
      actionLabel={`Luyện ${data.suggested.n_questions} câu`}
      actionHref={nextActionHref(data)}
      whyHref={`/ai-coach?q=${encodeURIComponent(`Vì sao tôi nên luyện ${data.name}?`)}`}
    />
  );
}

// ---------- Hôm nay ----------

export type DailyGoalRow = { key: string; name: string; done: number; total: number; unit: string };

export function TodayCard({
  goals,
  onEditGoals,
}: {
  goals: DailyGoalRow[] | undefined;
  onEditGoals: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Hôm nay</CardTitle>
        <CardAction>
          <Button variant="link" className="px-0" onClick={onEditGoals}>
            Đổi mục tiêu
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {goals === undefined ? (
          <RowsSkeleton rows={4} />
        ) : goals.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Bạn đã tắt mọi mục tiêu hằng ngày. Bấm &quot;Đổi mục tiêu&quot; để bật lại.
          </p>
        ) : (
          goals.map((g) => (
            <div
              key={g.key}
              className="grid grid-cols-[64px_minmax(0,1fr)_56px] items-center gap-3 text-sm"
            >
              <span className="font-semibold">{g.name}</span>
              <Progress
                value={Math.min(100, (g.done / Math.max(1, g.total)) * 100)}
                aria-label={`${g.name}: ${g.done} trên ${g.total} ${g.unit}`}
              />
              <span className="text-right font-bold tabular-nums">
                {g.done} / {g.total}
              </span>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

// ---------- Cần cải thiện ----------

/** 3 kỹ năng yếu nhất (gộp Part và chủ đề ngữ pháp). */
export function weakestSkills(m: Mastery, limit = 3): SkillRow[] {
  const rows: SkillRow[] = [
    ...m.grammar_topics.map((g) => ({
      id: `g${g.dimension_id}`,
      name: g.name,
      value: g.mastery_pct,
      href: targetedPracticeHref({ type: "grammar", id: g.dimension_id, name: g.name }),
    })),
    ...m.parts.map((p) => ({
      id: `p${p.dimension_id}`,
      name: partLabel(p.dimension_id),
      value: p.mastery_pct,
    })),
  ];
  return rows.sort((a, b) => a.value - b.value).slice(0, limit);
}

export function WeakSkillsCard({ data }: { data: Loadable<Mastery> }) {
  const rows = data ? weakestSkills(data) : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Cần cải thiện</CardTitle>
        {rows.length > 0 && (
          <CardAction>
            <CardLink href="/analytics">Xem tất cả</CardLink>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {data === undefined ? (
          <RowsSkeleton rows={3} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            message="Chưa đủ dữ liệu. Làm vài bài luyện để hệ thống biết bạn yếu ở đâu."
            action={
              <Button variant="outline" render={<Link href="/practice/reading" />} nativeButton={false}>
                Luyện Reading
              </Button>
            }
          />
        ) : (
          <SkillList rows={rows} />
        )}
      </CardContent>
    </Card>
  );
}

// ---------- Điểm mạnh ----------

/**
 * Phần đã vững theo rule của server (C2). `null` = endpoint chưa có / lỗi → ẩn thẻ,
 * không tự suy ra điểm mạnh ở client.
 */
export function StrengthsCard({ data }: { data: Loadable<Strengths> }) {
  if (data === null) return null;
  const rule = data?.rule;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Điểm mạnh</CardTitle>
        {rule && (
          <CardDescription>
            Đạt từ {rule.min_mastery_pct}% với ít nhất {rule.min_answers} câu. Bấm vào tên để luyện mức Khó.
          </CardDescription>
        )}
      </CardHeader>
      <CardContent>
        {data === undefined ? (
          <RowsSkeleton rows={3} />
        ) : data.strengths.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Chưa có phần nào đạt {data.rule.min_mastery_pct}% với ít nhất {data.rule.min_answers} câu.
            Tiếp tục luyện để hệ thống xác định điểm mạnh của bạn.
          </p>
        ) : (
          <SkillList
            showLegend={false}
            rows={data.strengths.map((s) => ({
              id: `${s.dimension_type}${s.dimension_id}`,
              name: s.dimension_type === "part" ? partLabel(s.dimension_id) : s.name,
              value: s.mastery_pct,
              trend: s.trend_7d,
              href: targetedPracticeHref({
                type: s.dimension_type === "grammar_topic" ? "grammar" : "part",
                id: s.dimension_id,
                name: s.name,
                difficulty: "hard",
              }),
            }))}
          />
        )}
      </CardContent>
    </Card>
  );
}
