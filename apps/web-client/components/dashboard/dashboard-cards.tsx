"use client";

import Link from "next/link";
import { BarChart3, Flame, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, RowsSkeleton } from "@/components/lexgo/empty-state";
import { NextActionCard } from "@/components/lexgo/next-action-card";
import { SkillList, type SkillRow } from "@/components/lexgo/skill-list";
import type { Mastery, NextAction, Prediction } from "@/lib/analytics-api";
import { partLabel, targetedPracticeHref } from "@/lib/toeic";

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

export function PredictionCard({ data }: { data: Loadable<Prediction> }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-bold">Dự đoán điểm TOEIC</CardTitle>
        {data && (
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
        ) : data === null ? (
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
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-display text-5xl leading-14 font-bold text-primary tabular-nums">
                {data.total.point}
              </span>
              <span className="text-sm text-muted-foreground">
                khoảng {data.total.low} – {data.total.high}
              </span>
            </div>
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
                    <b>{r.point}</b>{" "}
                    <span className="text-muted-foreground">
                      ({r.low} – {r.high})
                    </span>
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
            icon={Sparkles}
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
  const type = data.dimension_type === "grammar_topic" ? "grammar" : "part";
  const title = data.dimension_type === "part" ? partLabel(data.dimension_id) : data.name;
  return (
    <NextActionCard
      stacked
      title={title}
      tag={data.dimension_type === "grammar_topic" && data.part_id ? `Part ${data.part_id}` : undefined}
      reason={data.reasons.join(" · ")}
      actionLabel={`Luyện ${data.suggested.n_questions} câu`}
      actionHref={targetedPracticeHref({
        type,
        id: data.dimension_id,
        name: data.name,
        n: data.suggested.n_questions,
        difficulty: data.suggested.difficulty,
      })}
      whyHref={`/ai-coach?q=${encodeURIComponent(`Vì sao tôi nên luyện ${data.name}?`)}`}
    />
  );
}

// ---------- Hôm nay ----------

export type DailyGoalRow = { key: string; name: string; done: number; total: number; unit: string };

export function TodayCard({
  goals,
  streak,
  onEditGoals,
}: {
  goals: DailyGoalRow[] | undefined;
  streak: number | null | undefined;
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
              className="grid grid-cols-[88px_minmax(0,1fr)_72px] items-center gap-4 text-sm"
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
        {streak != null && (
          <>
            <Separator />
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Flame className="size-4 text-primary" />
              {streak > 0 ? (
                <span>
                  Chuỗi <b className="text-foreground">{streak} ngày</b> liên tục
                </span>
              ) : (
                <span>Làm một bài hôm nay để bắt đầu chuỗi ngày học</span>
              )}
            </div>
          </>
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
            <CardLink href="/analytics">Xem toàn bộ năng lực</CardLink>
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
