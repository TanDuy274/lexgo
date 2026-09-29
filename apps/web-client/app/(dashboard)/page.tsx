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
import { getCurrentPath, type LearningPath } from "@/lib/learning-path-api";
import { fetchStreak, type StreakInfo } from "@/lib/streak";
import { PageHeader } from "@/components/lexgo/page-header";
import {
  DailyGoalModal,
  defaultDailyGoalConfig,
  type DailyGoalConfig,
} from "@/components/dashboard/DailyGoalModal";
import {
  RhythmRow,
  TodayBlock,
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

/**
 * Tổng quan: trả lời "hôm nay tôi làm gì" (artboard DashboardV2 trên canvas).
 * Điểm và mạnh / yếu ở trang Năng lực; ở đây chỉ còn một dòng dự đoán / mục tiêu.
 */
export default function Dashboard() {
  const { user } = useAuth();
  const [goal, setGoal] = useState<Loadable<ExamGoal>>(undefined);
  const [today, setToday] = useState<Loadable<TodayStats>>(undefined);
  const [prediction, setPrediction] = useState<Loadable<Prediction>>(undefined);
  const [nextAction, setNextAction] = useState<Loadable<NextAction>>(undefined);
  const [mastery, setMastery] = useState<Loadable<Mastery>>(undefined);
  const [path, setPath] = useState<Loadable<LearningPath>>(undefined);
  const [streak, setStreak] = useState<Loadable<StreakInfo>>(undefined);
  const [goalModalOpen, setGoalModalOpen] = useState(false);

  useEffect(() => {
    getJsonOrNull<TodayStats>(
      "/api/practice-svc/attempts/analytics/dashboard?timeframe=today",
    ).then(setToday);
    fetchStreak().then(setStreak);
    getCurrentPath()
      .then(setPath)
      .catch(() => setPath(null));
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

  // Sửa mục tiêu hằng ngày không làm user-svc lập lại lộ trình (chỉ đổi điểm / ngày thi mới lập lại)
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

  const name = firstName(user?.fullName) ?? user?.username ?? null;
  const target = parseInt(goal?.targetScore ?? "", 10) || null;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 p-4 sm:p-10">
      <PageHeader
        title={name ? `Chào ${name}` : "Chào bạn"}
        description={
          <GoalLine
            target={target}
            date={goal?.targetDate}
            prediction={prediction}
          />
        }
      />

      <TodayBlock
        path={path}
        mastery={mastery}
        action={nextAction}
        hasGoal={goal === undefined ? undefined : !!target}
      />

      <RhythmRow
        streak={streak}
        goals={goals}
        onEditGoals={() => setGoalModalOpen(true)}
      />

      {goalModalOpen && (
        <DailyGoalModal
          isOpen
          onClose={() => setGoalModalOpen(false)}
          initialConfig={config}
          onSave={saveDailyGoals}
        />
      )}
    </div>
  );
}

/** "Còn 6 tuần đến kỳ thi · dự đoán 650 / mục tiêu 650 · Xem năng lực" */
function GoalLine({
  target,
  date,
  prediction,
}: {
  target: number | null;
  date?: string | null;
  prediction: Loadable<Prediction>;
}) {
  const days = daysUntil(date);
  const parts: React.ReactNode[] = [];
  if (days != null) {
    if (days > 14) parts.push(`Còn ${Math.round(days / 7)} tuần đến kỳ thi`);
    else if (days > 1) parts.push(`Còn ${days} ngày đến kỳ thi`);
    else if (days === 1) parts.push("Mai là ngày thi");
    else if (days === 0) parts.push("Hôm nay là ngày thi, chúc bạn thi tốt");
    else parts.push("Kỳ thi đã qua");
  }
  const point = prediction?.total?.point;
  if (point != null && target) {
    parts.push(
      <>
        dự đoán <b className="text-foreground">{point}</b> / mục tiêu {target}
      </>,
    );
  } else if (target) {
    parts.push(`mục tiêu ${target}`);
  }
  parts.push(
    target && (days == null || days >= 0) ? (
      <Link
        href="/analytics"
        className="font-semibold text-primary hover:underline"
      >
        Xem năng lực
      </Link>
    ) : (
      <Link
        href="/goal-setting"
        className="font-semibold text-primary hover:underline"
      >
        Đặt mục tiêu
      </Link>
    ),
  );
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && " · "}
          {p}
        </span>
      ))}
    </>
  );
}
