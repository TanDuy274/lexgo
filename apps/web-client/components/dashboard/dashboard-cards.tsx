"use client";

import Link from "next/link";
import { BookOpen, Map as MapIcon, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/lexgo/empty-state";
import type { Mastery, NextAction } from "@/lib/analytics-api";
import {
  dictationProgress,
  isDiagnosticPath,
  type LearningPath,
  type PathTask,
} from "@/lib/learning-path-api";
import type { StreakInfo } from "@/lib/streak";
import { dictationHref, partLabel, targetedPracticeHref } from "@/lib/toeic";
import { cn } from "@/lib/utils";

/** Trạng thái tải của một khối: undefined = đang tải, null = chưa có dữ liệu / lỗi. */
export type Loadable<T> = T | null | undefined;

/** Link mở bài luyện theo gợi ý next-actions. */
export function nextActionHref(a: NextAction) {
  return targetedPracticeHref({
    type: a.dimension_type === "grammar_topic" ? "grammar" : "part",
    id: a.dimension_id,
    name: a.name,
    n: a.suggested.n_questions,
    difficulty: a.suggested.difficulty,
  });
}

const DIFFICULTY_LABEL = { easy: "Dễ", medium: "Vừa", hard: "Khó" } as const;
const pct = (v: number) => `${Math.round(v)}%`;

// ---------- Hôm nay ----------

type Today = {
  label: string;
  title: string;
  reason?: string;
  href: string;
  action: string;
  progress?: { now: number; target: number };
};

function dimName(t: PathTask) {
  return t.dimensionType === "part" && t.dimensionId != null
    ? partLabel(t.dimensionId)
    : (t.dimensionName ?? "");
}

/** Việc hôm nay = task đang làm của lộ trình; chưa có lộ trình thì dùng gợi ý next-actions. */
function todayFrom(
  path: LearningPath | null,
  mastery: Mastery | null,
  action: NextAction | null,
): Today | null {
  const stage = path?.modules.find((m) => m.status === "in_progress");
  const task = stage?.tasks.find((t) => t.status !== "completed");
  if (path && stage && task) {
    const label = `Hôm nay · Chặng ${path.modules.indexOf(stage) + 1} của lộ trình`;
    if (task.taskType === "targeted_practice" && task.dimensionId != null) {
      const list =
        task.dimensionType === "part"
          ? mastery?.parts
          : mastery?.grammar_topics;
      const now =
        list?.find((d) => d.dimension_id === task.dimensionId)?.mastery_pct ??
        task.baselineMasteryPct;
      const n = task.nQuestions ?? 10;
      return {
        label,
        title: `Luyện ${n} câu ${dimName(task)}${task.difficulty ? `, mức ${DIFFICULTY_LABEL[task.difficulty]}` : ""}`,
        reason:
          task.targetMasteryPct != null
            ? `Đạt ${pct(task.targetMasteryPct)} là xong nhiệm vụ này.`
            : undefined,
        href: targetedPracticeHref({
          type: task.dimensionType === "grammar_topic" ? "grammar" : "part",
          id: task.dimensionId,
          name: task.dimensionName ?? "",
          n,
          difficulty: task.difficulty ?? undefined,
        }),
        action: "Bắt đầu luyện",
        progress:
          now != null && task.targetMasteryPct != null
            ? { now, target: task.targetMasteryPct }
            : undefined,
      };
    }
    if (task.taskType === "dictation" && task.referenceId && task.dimensionId != null) {
      const { done, target } = dictationProgress(task);
      return {
        label,
        title: `Nghe chép ${Math.max(0, target - done)} câu ${dimName(task)}`,
        reason: "Nghe chép trước để quen giọng đọc, rồi mới làm câu hỏi của chặng.",
        href: dictationHref(task.referenceId, task.dimensionId),
        action: "Bắt đầu nghe chép",
      };
    }
    if (
      (task.taskType === "mini_test" || task.taskType === "full_test") &&
      task.referenceId
    ) {
      return {
        label,
        title:
          task.taskType === "mini_test"
            ? "Làm một bài Mini Test"
            : "Làm một bài Full Test",
        reason: stage.description ?? undefined,
        href: `/exam/${task.referenceId}`,
        action: "Làm bài",
      };
    }
    return {
      label,
      title: stage.title,
      reason: stage.description ?? undefined,
      href: "/journey",
      action: "Mở lộ trình",
    };
  }
  if (action) {
    return {
      label: "Hôm nay · gợi ý từ kết quả của bạn",
      title: `Luyện ${action.suggested.n_questions} câu ${action.dimension_type === "part" ? partLabel(action.dimension_id) : action.name}`,
      reason: action.reasons.join(" · "),
      href: nextActionHref(action),
      action: "Bắt đầu luyện",
    };
  }
  return null;
}

export function TodayBlock({
  path,
  mastery,
  action,
  hasGoal,
}: {
  path: Loadable<LearningPath>;
  mastery: Loadable<Mastery>;
  action: Loadable<NextAction>;
  hasGoal: boolean | undefined;
}) {
  if (path === undefined || action === undefined || hasGoal === undefined) {
    return (
      <Card>
        <CardContent
          className="flex flex-col gap-4"
          aria-busy="true"
          aria-label="Đang tải"
        >
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-9 w-96 max-w-full" />
          <Skeleton className="h-11 w-40" />
        </CardContent>
      </Card>
    );
  }
  const today = todayFrom(path, mastery ?? null, action);
  // Lộ trình đã xong mọi chặng: xong bài chẩn đoán thì lộ trình thật đang được dựng,
  // xong lộ trình thường thì mời lập lộ trình tiếp theo
  const done = path?.status === "completed" ? path : null;
  const diagnostic = done != null && isDiagnosticPath(done);

  return (
    <Card>
      <CardContent className="flex flex-col gap-6">
        {today && !done ? (
          <>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-muted-foreground">
                {today.label}
              </span>
              <h2 className="font-display text-[28px] leading-9 font-bold text-balance">
                {today.title}
              </h2>
              {today.reason && (
                <p className="max-w-2xl text-sm text-muted-foreground">
                  {today.reason}
                </p>
              )}
            </div>
            {today.progress && <TaskProgress {...today.progress} />}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="lg"
                render={<Link href={today.href} />}
                nativeButton={false}
              >
                {today.action}
              </Button>
              {path && (
                <Button
                  variant="link"
                  render={<Link href="/journey" />}
                  nativeButton={false}
                >
                  Xem cả lộ trình
                </Button>
              )}
            </div>
          </>
        ) : done ? (
          <EmptyState
            icon={diagnostic ? MapIcon : Trophy}
            message={
              diagnostic
                ? "Bạn đã xong bài chẩn đoán. Hệ thống đang dựng lộ trình từ những phần bạn đang yếu nhất."
                : "Bạn đã hoàn thành lộ trình. Lập lộ trình tiếp theo để luyện tiếp từ năng lực mới nhất."
            }
            action={
              <Button
                variant={diagnostic ? "outline" : "default"}
                render={<Link href="/journey" />}
                nativeButton={false}
              >
                {diagnostic ? "Xem lộ trình" : "Lập lộ trình tiếp theo"}
              </Button>
            }
          />
        ) : !hasGoal ? (
          <EmptyState
            icon={MapIcon}
            message="Đặt mục tiêu điểm để hệ thống dựng lộ trình và chọn bài luyện hằng ngày cho bạn."
            action={
              <Button
                render={<Link href="/goal-setting" />}
                nativeButton={false}
              >
                Đặt mục tiêu
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={BookOpen}
            message="Làm vài bài luyện để hệ thống biết bạn đang yếu ở đâu và chọn bài cho hôm nay."
            action={
              <Button
                variant="outline"
                render={<Link href="/practice/reading" />}
                nativeButton={false}
              >
                Luyện Reading
              </Button>
            }
          />
        )}
      </CardContent>
    </Card>
  );
}

function TaskProgress({ now, target }: { now: number; target: number }) {
  const clamp = (v: number) => Math.min(100, Math.max(0, v));
  return (
    <div className="flex max-w-xl flex-col gap-1.5">
      <div
        className="relative h-2.5 rounded-full bg-muted"
        role="img"
        aria-label={`Hiện tại ${pct(now)}, mục tiêu ${pct(target)}`}
      >
        <div
          className={cn(
            "absolute inset-y-0 left-0 rounded-full",
            now >= target ? "bg-success" : "bg-primary",
          )}
          style={{ width: `${clamp(now)}%` }}
        />
        <span
          className="absolute -top-1.5 h-5.5 w-1 -translate-x-1/2 rounded-sm bg-foreground"
          style={{ left: `${clamp(target)}%` }}
        />
      </div>
      <div className="flex gap-4 text-xs text-muted-foreground">
        <span>
          Hiện tại <b className="text-foreground">{pct(now)}</b>
        </span>
        <span>
          Mục tiêu <b className="text-foreground">{pct(target)}</b>
        </span>
      </div>
    </div>
  );
}

// ---------- Nhịp học ----------

export type DailyGoalRow = {
  key: string;
  name: string;
  done: number;
  total: number;
  unit: string;
};

const DAY_TITLE = {
  streak: "Có học, trong chuỗi",
  done: "Có học",
  today: "Hôm nay, chưa học",
  missed: "Không học",
  future: "Sắp tới",
} as const;

/** Chuỗi ngày học + mục tiêu hôm nay, một hàng không khung. */
export function RhythmRow({
  streak,
  goals,
  onEditGoals,
}: {
  streak: Loadable<StreakInfo>;
  goals: DailyGoalRow[] | undefined;
  onEditGoals: () => void;
}) {
  return (
    <section
      aria-label="Nhịp học"
      className="grid items-start gap-10 md:grid-cols-[16rem_minmax(0,1fr)] md:gap-12"
    >
      <div className="flex flex-col gap-2.5">
        <span className="text-sm font-semibold text-muted-foreground">
          Chuỗi ngày học
        </span>
        {streak === undefined ? (
          <Skeleton className="h-16 w-48" />
        ) : !streak ? (
          <p className="text-sm text-muted-foreground">Chưa có bài làm nào.</p>
        ) : (
          <>
            <p className="flex items-baseline gap-2">
              <b className="text-[28px] leading-8">{streak.current}</b>
              <span className="text-sm">ngày liên tiếp</span>
            </p>
            <ol aria-label="Tuần này" className="flex gap-1.5">
              {streak.week.map((d) => (
                <li
                  key={d.label}
                  className="flex flex-col items-center gap-1 text-[11px] text-muted-foreground"
                >
                  <span
                    title={DAY_TITLE[d.state]}
                    aria-label={`${d.label}: ${DAY_TITLE[d.state]}`}
                    className={cn(
                      "size-5 rounded-full",
                      (d.state === "streak" || d.state === "done") &&
                        "bg-primary",
                      d.state === "today" && "border-2 border-primary",
                      (d.state === "missed" || d.state === "future") &&
                        "bg-muted",
                    )}
                  />
                  <span
                    className={cn(d.isToday && "font-bold text-foreground")}
                  >
                    {d.label}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
      <div className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-semibold text-muted-foreground">
            Mục tiêu hôm nay
          </span>
          <Button variant="link" className="h-auto px-0" onClick={onEditGoals}>
            Đổi
          </Button>
        </div>
        {goals === undefined ? (
          <Skeleton className="h-10 w-full" />
        ) : goals.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Bạn đã tắt mọi mục tiêu hằng ngày.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
            {goals.map((g) => (
              <div key={g.key} className="flex flex-col gap-1.5 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">{g.name}</span>
                  <b>
                    {g.done} / {g.total}
                  </b>
                </div>
                <div
                  className="h-1.5 overflow-hidden rounded-full bg-muted"
                  role="img"
                  aria-label={`${g.name}: ${g.done} trên ${g.total} ${g.unit}`}
                >
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{
                      width: `${Math.min(100, (g.done / Math.max(1, g.total)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
