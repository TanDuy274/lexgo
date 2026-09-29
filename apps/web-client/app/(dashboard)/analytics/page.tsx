"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import {
  getErrorProfile,
  getMastery,
  getNextActions,
  getPrediction,
  getStrengths,
  type ErrorProfile,
  type Mastery,
  type NextAction,
  type Prediction,
  type Strengths,
} from "@/lib/analytics-api";
import { PageHeader } from "@/components/lexgo/page-header";
import { NextActionCard } from "@/components/lexgo/next-action-card";
import {
  nextActionHref,
  PredictionCard,
  StrengthsCard,
  type Loadable,
} from "@/components/dashboard/dashboard-cards";
import {
  ErrorProfileCard,
  GrammarCard,
  OverviewCard,
  PartMasteryCard,
  TrendCard,
} from "@/components/analytics/analytics-cards";
import { partLabel } from "@/lib/toeic";

/**
 * Năng lực của tôi: dự đoán điểm, mức thành thạo theo Part / chủ đề, xu hướng, kiểu lỗi và gợi ý
 * học tiếp. Toàn bộ số liệu từ analytics-svc `/me/*` (docs/api-contracts/analytics-v2.md).
 */
export default function AnalyticsPage() {
  const [prediction, setPrediction] = useState<Loadable<Prediction>>(undefined);
  const [mastery, setMastery] = useState<Loadable<Mastery>>(undefined);
  const [errors, setErrors] = useState<Loadable<ErrorProfile>>(undefined);
  const [strengths, setStrengths] = useState<Loadable<Strengths>>(undefined);
  const [target, setTarget] = useState<number | null>(null);
  const [actions, setActions] = useState<Loadable<NextAction[]>>(undefined);

  useEffect(() => {
    getMastery()
      .then((m) => setMastery(m.overall ? m : null))
      .catch(() => setMastery(null));
    getStrengths()
      .then(setStrengths)
      .catch(() => setStrengths(null));
    getErrorProfile(30)
      .then(setErrors)
      .catch(() => setErrors(null));
    getNextActions()
      .then((r) => setActions(r.actions.slice(0, 3)))
      .catch(() => setActions(null));
    // Dự đoán kèm khoảng cách tới mục tiêu nên cần điểm mục tiêu trước
    apiFetch("/api/user-svc/exam-goals/1")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((g: { targetScore?: string | null } | null) => {
        const target = parseInt(g?.targetScore ?? "", 10) || null;
        setTarget(target);
        return getPrediction(target);
      })
      .then((p) => setPrediction(p.n_answers > 0 ? p : null))
      .catch(() => setPrediction(null));
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-8">
      <PageHeader
        title="Năng lực của tôi"
        description="Ước lượng từ mọi câu bạn đã làm, cập nhật sau mỗi bài nộp."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <PredictionCard data={prediction} showDetailLink={false} />
        <OverviewCard mastery={mastery} prediction={prediction} />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <PartMasteryCard data={mastery} />
        <div className="flex flex-col gap-6">
          <StrengthsCard data={strengths} />
          <TrendCard target={target} />
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ErrorProfileCard data={errors} />
        <GrammarCard mastery={mastery} errors={errors} />
      </div>

      {actions && actions.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl font-bold">Học gì tiếp</h2>
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {actions.map((a) => (
              <NextActionCard
                key={`${a.dimension_type}-${a.dimension_id}`}
                stacked
                title={a.dimension_type === "part" ? partLabel(a.dimension_id) : a.name}
                tag={a.dimension_type === "grammar_topic" && a.part_id ? `Part ${a.part_id}` : undefined}
                reason={a.reasons.join(" · ")}
                actionLabel={`Luyện ${a.suggested.n_questions} câu · ${DIFFICULTY_LABEL[a.suggested.difficulty]}`}
                actionHref={nextActionHref(a)}
                whyHref={`/ai-coach?q=${encodeURIComponent(`Vì sao tôi nên luyện ${a.name}?`)}`}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const DIFFICULTY_LABEL = { easy: "mức Dễ", medium: "mức Vừa", hard: "mức Khó" } as const;
