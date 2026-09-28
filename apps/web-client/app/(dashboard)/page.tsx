"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { apiFetch } from "@/lib/api";
import {
  getMastery,
  getNextActions,
  getPrediction,
  getStrengths,
  type Mastery,
  type NextAction,
  type Prediction,
  type Strengths,
} from "@/lib/analytics-api";
import { CalendarDays } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ScoreTrack } from "@/components/lexgo/score-track";
import { Button } from "@/components/ui/button";
import {
  DailyGoalModal,
  defaultDailyGoalConfig,
  type DailyGoalConfig,
} from "@/components/dashboard/DailyGoalModal";
import { StreakCard } from "@/components/dashboard/streak-card";
import { fetchStreak, type StreakInfo } from "@/lib/streak";
import {
  nextActionHref,
  NextActionBlock,
  PredictionCard,
  StrengthsCard,
  TodayCard,
  WeakSkillsCard,
  type DailyGoalRow,
  type Loadable,
} from "@/components/dashboard/dashboard-cards";

type ExamGoal = {
  targetScore?: string | null;
  targetDate?: string | null;
  dailyGoalConfig?: DailyGoalConfig | null;
  dailyMinutes?: number | string | null;
  [k: string]: unknown;
};

type TodayStats = {
  dailyProgress?: Partial<Record<keyof DailyGoalConfig, number>>;
};

const GOAL_ROWS: { key: keyof DailyGoalConfig; name: string; unit: string }[] =
  [
    { key: "reading", name: "Đọc", unit: "câu" },
    { key: "listening", name: "Nghe", unit: "câu" },
    { key: "vocab", name: "Từ vựng", unit: "từ" },
    { key: "practice", name: "Luyện đề", unit: "câu" },
  ];

async function getJsonOrNull<T>(url: string): Promise<T | null> {
  try {
    const res = await apiFetch(url, { method: "GET" });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** "Nguyễn Thị Lan" → "Lan". */
function firstName(fullName?: string | null) {
  return fullName?.trim().split(/\s+/).pop() || null;
}

function daysUntil(date?: string | null) {
  if (!date) return null;
  const d = Math.ceil((new Date(date).getTime() - Date.now()) / 86_400_000);
  return Number.isFinite(d) ? d : null;
}

export default function Dashboard() {
  const { user } = useAuth();
  const [goal, setGoal] = useState<Loadable<ExamGoal>>(undefined);
  const [today, setToday] = useState<Loadable<TodayStats>>(undefined);
  const [prediction, setPrediction] = useState<Loadable<Prediction>>(undefined);
  const [nextAction, setNextAction] = useState<Loadable<NextAction>>(undefined);
  const [mastery, setMastery] = useState<Loadable<Mastery>>(undefined);
  const [strengths, setStrengths] = useState<Loadable<Strengths>>(undefined);
  const [streak, setStreak] = useState<Loadable<StreakInfo>>(undefined);
  const [goalModalOpen, setGoalModalOpen] = useState(false);

  useEffect(() => {
    getJsonOrNull<TodayStats>(
      "/api/practice-svc/attempts/analytics/dashboard?timeframe=today",
    ).then(setToday);
    fetchStreak().then(setStreak);
    getNextActions()
      .then((r) => setNextAction(r.actions[0] ?? null))
      .catch(() => setNextAction(null));
    getMastery()
      .then(setMastery)
      .catch(() => setMastery(null));
    getStrengths()
      .then(setStrengths)
      .catch(() => setStrengths(null));
    // Dự đoán cần điểm mục tiêu nên chờ exam goal
    getJsonOrNull<ExamGoal>("/api/user-svc/exam-goals/1").then((g) => {
      setGoal(g);
      const target = parseInt(g?.targetScore ?? "", 10) || null;
      getPrediction(target)
        .then((p) => setPrediction(p.n_answers > 0 ? p : null))
        .catch(() => setPrediction(null));
    });
  }, []);

  const saveDailyGoals = async (config: DailyGoalConfig) => {
    const res = await apiFetch("/api/user-svc/exam-goals", {
      method: "POST",
      body: JSON.stringify({ ...goal, examId: 1, dailyGoalConfig: config }),
    }).catch(() => null);
    if (res?.ok) setGoal((g) => ({ ...(g ?? {}), dailyGoalConfig: config }));
  };

  const config = goal?.dailyGoalConfig ?? defaultDailyGoalConfig;
  const goals: DailyGoalRow[] | undefined =
    today === undefined || goal === undefined
      ? undefined
      : GOAL_ROWS.filter((r) => config[r.key]?.enabled ?? true).map((r) => ({
          ...r,
          done: today?.dailyProgress?.[r.key] ?? 0,
          total: config[r.key]?.value ?? defaultDailyGoalConfig[r.key].value,
        }));

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-8">
      <Hero
        name={firstName(user?.fullName) ?? user?.username ?? null}
        goal={goal}
        prediction={prediction}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <PredictionCard data={prediction} />
        <NextActionBlock data={nextAction} />
      </div>

      <div className="grid items-start gap-6 md:grid-cols-2">
        <StreakCard
          data={streak}
          practiceHref={
            nextAction ? nextActionHref(nextAction) : "/practice/reading"
          }
        />
        <TodayCard goals={goals} onEditGoals={() => setGoalModalOpen(true)} />
      </div>

      <div className="grid items-start gap-6 md:grid-cols-2">
        <WeakSkillsCard data={mastery} />
        <StrengthsCard data={strengths} />
      </div>

      <DailyGoalModal
        isOpen={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        initialConfig={config}
        onSave={saveDailyGoals}
      />
    </div>
  );
}

function Hero({
  name,
  goal,
  prediction,
}: {
  name: string | null;
  goal: Loadable<ExamGoal>;
  prediction: Loadable<Prediction>;
}) {
  const target = parseInt(goal?.targetScore ?? "", 10) || null;
  const days = daysUntil(goal?.targetDate);
  const dateLabel = goal?.targetDate
    ? new Date(goal.targetDate).toLocaleDateString("vi-VN")
    : null;
  const minutes = Number(goal?.dailyMinutes) || null;
  const hello = name ? `Chào ${name}` : "Chào bạn";

  let title = `${hello}, hôm nay luyện tiếp nhé`;
  let line: string | null = minutes
    ? `Nhịp học bạn đã đặt: ${minutes} phút mỗi ngày.`
    : null;
  if (days != null) {
    if (days > 1) title = `${hello}, còn ${days} ngày đến kỳ thi`;
    else if (days === 1) title = `${hello}, mai là ngày thi`;
    else if (days === 0) {
      title = `${hello}, hôm nay là ngày thi`;
      line = "Chúc bạn bình tĩnh và thi thật tốt!";
    } else {
      title = `${hello}, kỳ thi đã qua`;
      line = "Đặt mục tiêu mới để AI dựng lộ trình tiếp theo.";
    }
  }

  return (
    <section className="grid items-center gap-8 rounded-xl bg-muted p-6 sm:p-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] md:gap-10">
      <div className="flex min-w-0 flex-col gap-3">
        {dateLabel && (
          <span className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
            <CalendarDays className="size-4" />
            Thi ngày {dateLabel}
          </span>
        )}
        <h1 className="font-display text-[32px] leading-10 font-bold text-balance">
          {title}
        </h1>
        {line && <p className="text-base text-muted-foreground">{line}</p>}
      </div>
      <GoalGap
        target={target}
        goalLoaded={goal !== undefined}
        prediction={prediction}
        pastExam={days != null && days < 0}
      />
    </section>
  );
}

/** Nửa phải của hero: còn bao nhiêu điểm tới mục tiêu, trên thang 10–990. */
function GoalGap({
  target,
  goalLoaded,
  prediction,
  pastExam,
}: {
  target: number | null;
  goalLoaded: boolean;
  prediction: Loadable<Prediction>;
  pastExam: boolean;
}) {
  if (!goalLoaded || (target && prediction === undefined)) {
    return (
      <div
        className="flex flex-col gap-4"
        aria-busy="true"
        aria-label="Đang tải"
      >
        <Skeleton className="h-11 w-64" />
        <Skeleton className="h-3 w-full rounded-full" />
        <Skeleton className="h-8 w-full" />
      </div>
    );
  }
  if (!target || pastExam) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-base text-muted-foreground">
          {target ? "Kỳ thi trước đã kết thúc." : "Bạn chưa đặt điểm mục tiêu."}{" "}
          Đặt mục tiêu để hệ thống đo khoảng cách và gợi ý bài luyện vừa sức.
        </p>
        <Button
          variant="outline"
          size="lg"
          render={<Link href="/goal-setting" />}
          nativeButton={false}
        >
          Đặt mục tiêu
        </Button>
      </div>
    );
  }
  if (!prediction?.total) {
    // Mới luyện một kỹ năng thì chưa dự đoán được điểm tổng
    const missing = prediction?.listening
      ? "phần Đọc"
      : prediction?.reading
        ? "phần Nghe"
        : null;
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Mục tiêu <b className="text-foreground">{target}</b>.{" "}
          {missing
            ? `Làm thêm ${missing} để hệ thống dự đoán được điểm tổng.`
            : "Làm một bài Full Test để biết bạn đang ở đâu so với mục tiêu."}
        </p>
        <ScoreTrack target={target} />
        <Button
          variant="outline"
          className="self-start"
          render={<Link href="/practice/full-test" />}
          nativeButton={false}
        >
          Làm Full Test
        </Button>
      </div>
    );
  }
  const total = prediction.total;
  const gap = target - total.point;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        {gap > 0 ? (
          <>
            <span className="font-display text-[40px] leading-11 font-bold text-primary tabular-nums">
              +{gap}
            </span>
            <span className="text-sm font-semibold text-muted-foreground">
              điểm nữa để chạm mục tiêu {target}
            </span>
          </>
        ) : (
          <>
            <span className="font-display text-2xl font-bold text-primary">
              Đã chạm mục tiêu
            </span>
            <span className="text-sm font-semibold text-muted-foreground">
              dự đoán {total.point} ≥ {target}. Giữ nhịp luyện đều
              nhé.
            </span>
          </>
        )}
      </div>
      <ScoreTrack current={total.point} target={target} />
    </div>
  );
}
