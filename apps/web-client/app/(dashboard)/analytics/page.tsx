"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import {
  getErrorProfile,
  getMastery,
  getPrediction,
  getPredictionHistory,
  getStrengths,
  type ErrorProfile,
  type Mastery,
  type Prediction,
  type PredictionHistory,
  type Strengths,
} from "@/lib/analytics-api";
import { getCurrentPath, type LearningPath } from "@/lib/learning-path-api";
import { PageHeader } from "@/components/lexgo/page-header";
import type { Loadable } from "@/components/dashboard/dashboard-cards";
import {
  CurrentStage,
  LossSummary,
  ScoreHero,
  scorePoints,
  SkillsSection,
  StrengthsSummary,
} from "@/components/analytics/analytics-cards";

/** Khoảng lịch sử điểm dự đoán, thử lần lượt tới khi đủ điểm để biểu đồ đọc được xu hướng. */
const HISTORY_WINDOWS = [30, 90, 365];
const MIN_TREND_POINTS = 4;

/** Người học nghỉ lâu thì 30 ngày gần nhất có thể chỉ còn vài bài (2 điểm chỉ ra một đoạn thẳng)
 *  → nới khoảng. Khoảng rộng nhất chứa nhiều điểm nhất nên là phương án cuối. */
async function loadScoreHistory(): Promise<{
  history: PredictionHistory;
  days: number;
}> {
  let history: PredictionHistory = { points: [] };
  for (const days of HISTORY_WINDOWS) {
    history = await getPredictionHistory(days);
    if (scorePoints(history).length >= MIN_TREND_POINTS)
      return { history, days };
  }
  return { history, days: HISTORY_WINDOWS[HISTORY_WINDOWS.length - 1] };
}

/**
 * Năng lực của tôi: trả lời "tôi đang ở đâu, mạnh / yếu gì". Việc nên làm tiếp nằm ở Lộ trình,
 * nên trang này chỉ trỏ sang chặng đang học. Bố cục theo artboard InsightsV2 trên canvas.
 */
export default function AnalyticsPage() {
  const [prediction, setPrediction] = useState<Loadable<Prediction>>(undefined);
  const [history, setHistory] =
    useState<Loadable<PredictionHistory>>(undefined);
  const [mastery, setMastery] = useState<Loadable<Mastery>>(undefined);
  const [errors, setErrors] = useState<Loadable<ErrorProfile>>(undefined);
  const [strengths, setStrengths] = useState<Loadable<Strengths>>(undefined);
  const [path, setPath] = useState<Loadable<LearningPath>>(undefined);
  const [target, setTarget] = useState<number | null>(null);
  const [historyDays, setHistoryDays] = useState(HISTORY_WINDOWS[0]);

  useEffect(() => {
    getMastery()
      .then((m) => setMastery(m.overall ? m : null))
      .catch(() => setMastery(null));
    loadScoreHistory()
      .then(({ history, days }) => {
        setHistory(history);
        setHistoryDays(days);
      })
      .catch(() => setHistory(null));
    getErrorProfile(30)
      .then(setErrors)
      .catch(() => setErrors(null));
    getStrengths()
      .then(setStrengths)
      .catch(() => setStrengths(null));
    getCurrentPath()
      .then(setPath)
      .catch(() => setPath(null));
    // Khoảng cách tới mục tiêu cần điểm mục tiêu trước
    apiFetch("/api/user-svc/exam-goals/1")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((g: { targetScore?: string | null } | null) => {
        const t = parseInt(g?.targetScore ?? "", 10) || null;
        setTarget(t);
        return getPrediction(t);
      })
      .then((p) => setPrediction(p.n_answers > 0 ? p : null))
      .catch(() => setPrediction(null));
  }, []);

  const n = mastery?.overall?.n_answers;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 p-4 sm:p-10">
      <PageHeader
        title="Năng lực của tôi"
        description={
          n
            ? `Từ ${n.toLocaleString("vi-VN")} câu bạn đã làm · cập nhật sau mỗi bài`
            : "Cập nhật sau mỗi bài bạn làm"
        }
      />

      <ScoreHero
        prediction={prediction}
        history={history}
        historyDays={historyDays}
        target={target}
      />

      <SkillsSection mastery={mastery} />

      <div className="grid gap-12 md:grid-cols-2">
        <StrengthsSummary strengths={strengths} />
        <LossSummary errors={errors} />
      </div>

      <CurrentStage path={path} />
    </div>
  );
}
