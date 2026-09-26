"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { apiFetch } from "@/lib/api";
import {
  getMastery,
  getNextActions,
  getPrediction,
  type Mastery,
  type NextAction,
  type Prediction,
} from "@/lib/analytics-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DailyGoalModal,
  defaultDailyGoalConfig,
  type DailyGoalConfig,
} from "@/components/dashboard/DailyGoalModal";
import {
  NextActionBlock,
  PredictionCard,
  TodayCard,
  WeakSkillsCard,
  type DailyGoalRow,
  type Loadable,
} from "@/components/dashboard/dashboard-cards";

type ExamGoal = {
  targetScore?: string | null;
  targetDate?: string | null;
  dailyGoalConfig?: DailyGoalConfig | null;
  [k: string]: unknown;
};

type TodayStats = {
  streak?: number;
  dailyProgress?: Partial<Record<keyof DailyGoalConfig, number>>;
};

const GOAL_ROWS: { key: keyof DailyGoalConfig; name: string; unit: string }[] = [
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
  const [goalModalOpen, setGoalModalOpen] = useState(false);

  useEffect(() => {
    getJsonOrNull<TodayStats>("/api/practice-svc/attempts/analytics/dashboard?timeframe=today").then(
      setToday,
    );
    getNextActions()
      .then((r) => setNextAction(r.actions[0] ?? null))
      .catch(() => setNextAction(null));
    getMastery()
      .then(setMastery)
      .catch(() => setMastery(null));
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

      <div className="grid gap-6 lg:grid-cols-2">
        <TodayCard
          goals={goals}
          streak={today === undefined ? undefined : (today?.streak ?? null)}
          onEditGoals={() => setGoalModalOpen(true)}
        />
        <WeakSkillsCard data={mastery} />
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
  const dateLabel = goal?.targetDate ? new Date(goal.targetDate).toLocaleDateString("vi-VN") : null;
  const hello = name ? `Chào ${name}` : "Chào bạn";

  const title =
    days != null && days > 0
      ? `${hello}, còn ${days} ngày đến kỳ thi`
      : `${hello}, hôm nay mình luyện gì?`;

  let line: string | null = null;
  if (prediction && target) {
    const gap = target - prediction.total.point;
    line =
      gap > 0
        ? `Bạn cần thêm khoảng ${gap} điểm để đạt mục tiêu ${target}.`
        : `Điểm dự đoán đã chạm mục tiêu ${target}. Giữ nhịp luyện đều nhé.`;
  } else if (prediction === null) {
    line = "Làm một bài Full Test để hệ thống ước lượng điểm hiện tại của bạn.";
  }

  const badge = [target && `Mục tiêu ${target}`, dateLabel && `Thi ${dateLabel}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="flex flex-wrap items-center gap-6 rounded-xl bg-muted p-6 sm:p-8">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {badge && (
          <Badge variant="outline" className="bg-card">
            {badge}
          </Badge>
        )}
        <h1 className="font-display text-[32px] leading-10 font-bold text-balance">{title}</h1>
        {line && <p className="text-base text-muted-foreground">{line}</p>}
      </div>
      {goal !== undefined && (!target || !dateLabel) && (
        <Button variant="outline" size="lg" render={<Link href="/goal-setting" />} nativeButton={false}>
          {target ? "Đặt ngày thi" : "Đặt mục tiêu"}
        </Button>
      )}
    </section>
  );
}
