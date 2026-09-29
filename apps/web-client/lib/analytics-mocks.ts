/**
 * Dữ liệu mẫu cho analytics v2, đúng hình JSON trong docs/api-contracts/analytics-v2.md.
 * Persona "Lan": khoảng 620 điểm, yếu Mệnh đề quan hệ và Part 5.
 * Chỉ dùng khi NEXT_PUBLIC_ANALYTICS_MOCK=1 (xem lib/analytics-api.ts).
 */
import type {
  AttemptReport,
  ErrorProfile,
  Mastery,
  MasteryHistory,
  NextActions,
  Prediction,
  PredictionHistory,
  Strengths,
} from "@/lib/analytics-api";

const NOW = "2026-09-26T10:00:00Z";

export const mastery: Mastery = {
  overall: { theta: 0.42, se: 0.21, mastery_pct: 60.3, n_answers: 214 },
  parts: [
    {
      dimension_id: 1,
      name: "Part 1",
      theta: 1.1,
      se: 0.31,
      mastery_pct: 82.0,
      n_answers: 36,
      trend_7d: 1.5,
    },
    {
      dimension_id: 2,
      name: "Part 2",
      theta: 0.1,
      se: 0.3,
      mastery_pct: 55.0,
      n_answers: 30,
      trend_7d: 3.2,
    },
    {
      dimension_id: 3,
      name: "Part 3",
      theta: 0.5,
      se: 0.28,
      mastery_pct: 64.0,
      n_answers: 36,
      trend_7d: null,
    },
    {
      dimension_id: 4,
      name: "Part 4",
      theta: 0.4,
      se: 0.32,
      mastery_pct: 61.0,
      n_answers: 24,
      trend_7d: -1.0,
    },
    {
      dimension_id: 5,
      name: "Part 5",
      theta: -0.35,
      se: 0.28,
      mastery_pct: 41.2,
      n_answers: 60,
      trend_7d: 6.5,
    },
    {
      dimension_id: 6,
      name: "Part 6",
      theta: 0.2,
      se: 0.36,
      mastery_pct: 57.0,
      n_answers: 16,
      trend_7d: null,
    },
    {
      dimension_id: 7,
      name: "Part 7",
      theta: 0.55,
      se: 0.3,
      mastery_pct: 63.0,
      n_answers: 30,
      trend_7d: 2.0,
    },
  ],
  grammar_topics: [
    {
      dimension_id: 12,
      name: "Mệnh đề quan hệ",
      theta: -0.6,
      se: 0.4,
      mastery_pct: 38.0,
      n_answers: 24,
      trend_7d: -2.1,
    },
    {
      dimension_id: 7,
      name: "Thì động từ",
      theta: -0.2,
      se: 0.35,
      mastery_pct: 45.0,
      n_answers: 20,
      trend_7d: 4.0,
    },
    {
      dimension_id: 15,
      name: "Giới từ",
      theta: 0.3,
      se: 0.33,
      mastery_pct: 58.0,
      n_answers: 22,
      trend_7d: 1.2,
    },
    {
      dimension_id: 3,
      name: "Từ loại",
      theta: 0.7,
      se: 0.3,
      mastery_pct: 68.0,
      n_answers: 26,
      trend_7d: null,
    },
  ],
  updated_at: NOW,
};

function series(id: number, name: string, values: number[]) {
  return {
    dimension_id: id,
    name,
    points: values.map((v, i) => ({
      t: new Date(Date.UTC(2026, 8, 1 + i * 4, 10)).toISOString(),
      mastery_pct: v,
      n_answers: 10 * (i + 1),
      attempt_id: `mock-${id}-${i}`,
    })),
  };
}

export function history(dimension: "part" | "grammar_topic"): MasteryHistory {
  return dimension === "part"
    ? {
        dimension,
        series: [
          series(5, "Part 5", [30, 33, 35, 36, 38, 41.2]),
          series(2, "Part 2", [48, 50, 51, 53, 54, 55]),
          series(6, "Part 6", [55, 54, 56, 55, 57, 57]),
        ],
      }
    : {
        dimension,
        series: [
          series(12, "Mệnh đề quan hệ", [42, 41, 40, 40, 39, 38]),
          series(7, "Thì động từ", [36, 38, 40, 41, 43, 45]),
        ],
      };
}

export function prediction(target: number | null): Prediction {
  const total = { point: 620, low: 560, high: 690 };
  return {
    method: "irt_expected",
    confidence: "medium",
    listening: { point: 340, low: 305, high: 375, n_answers: 96 },
    reading: { point: 280, low: 235, high: 325, n_answers: 88 },
    total,
    wma_total: 585,
    target_score: target,
    gap_to_target: target ? target - total.point : null,
    n_answers: 214,
    predicted_at: NOW,
  };
}

export const errorProfile: ErrorProfile = {
  days: 30,
  total_errors: 40,
  distribution: {
    knowledge_gap: 0.45,
    guess_careless: 0.2,
    slip: 0.2,
    slow_correct: 0.15,
  },
  by_part: [
    {
      dimension_id: 5,
      name: "Part 5",
      knowledge_gap: 8,
      guess_careless: 3,
      slip: 2,
      slow_correct: 1,
    },
    {
      dimension_id: 2,
      name: "Part 2",
      knowledge_gap: 4,
      guess_careless: 3,
      slip: 2,
      slow_correct: 2,
    },
    {
      dimension_id: 7,
      name: "Part 7",
      knowledge_gap: 6,
      guess_careless: 2,
      slip: 4,
      slow_correct: 3,
    },
  ],
  recurring: [
    { dimension_id: 12, name: "Mệnh đề quan hệ", wrong_in_last_10: 4 },
    { dimension_id: 7, name: "Thì động từ", wrong_in_last_10: 3 },
  ],
};

export const nextActions: NextActions = {
  actions: [
    {
      rank: 1,
      type: "targeted_practice",
      dimension_type: "grammar_topic",
      dimension_id: 12,
      name: "Mệnh đề quan hệ",
      part_id: 5,
      mastery_pct: 38.0,
      priority: 0.71,
      reasons: ["Đúng 38% (24 câu)", "Sai lặp lại 4 lần trong 10 câu gần nhất"],
      suggested: { n_questions: 10, difficulty: "easy", target_b: -0.4 },
    },
    {
      rank: 2,
      type: "targeted_practice",
      dimension_type: "grammar_topic",
      dimension_id: 7,
      name: "Thì động từ",
      part_id: 5,
      mastery_pct: 45.0,
      priority: 0.58,
      reasons: ["Đúng 45% (20 câu)"],
      suggested: { n_questions: 10, difficulty: "medium", target_b: -0.1 },
    },
    {
      rank: 3,
      type: "targeted_practice",
      dimension_type: "part",
      dimension_id: 2,
      name: "Part 2",
      part_id: 2,
      mastery_pct: 55.0,
      priority: 0.44,
      reasons: ["Đúng 55% (30 câu)", "3 câu trả lời dưới 4 giây"],
      suggested: { n_questions: 10, difficulty: "medium", target_b: 0.1 },
    },
  ],
  generated_at: NOW,
};

export const report: AttemptReport = {
  status: "ready",
  attempt_id: "mock",
  submitted_at: NOW,
  summary: { total: 10, correct: 7, accuracy: 70.0, avg_time_seconds: 24.5 },
  by_part: [{ dimension_id: 5, name: "Part 5", total: 10, correct: 7 }],
  by_grammar_topic: [
    { dimension_id: 12, name: "Mệnh đề quan hệ", total: 6, correct: 4 },
    { dimension_id: 7, name: "Thì động từ", total: 4, correct: 3 },
  ],
  mastery_changes: [
    {
      dimension_type: "grammar_topic",
      dimension_id: 12,
      name: "Mệnh đề quan hệ",
      before_pct: 41.0,
      after_pct: 53.0,
      delta: 12.0,
    },
    {
      dimension_type: "grammar_topic",
      dimension_id: 7,
      name: "Thì động từ",
      before_pct: 43.0,
      after_pct: 45.0,
      delta: 2.0,
    },
  ],
  errors: [
    {
      question_id: "mock-q1",
      part_id: 5,
      grammar_topic_ids: [12],
      is_correct: false,
      time_spent_seconds: 41,
      error_type: "knowledge_gap",
      reason:
        "Làm 41 giây, chậm gấp 1,9 lần thường lệ ở Part 5, và Mệnh đề quan hệ đang dưới 50%",
    },
    {
      question_id: "mock-q2",
      part_id: 5,
      grammar_topic_ids: [12],
      is_correct: false,
      time_spent_seconds: 4,
      error_type: "guess_careless",
      reason:
        "Trả lời trong 4s (< 50% thời gian trung vị của bạn ở Part 5: 22s)",
    },
    {
      question_id: "mock-q3",
      part_id: 5,
      grammar_topic_ids: [7],
      is_correct: false,
      time_spent_seconds: 20,
      error_type: "slip",
      reason:
        "Thì động từ đang ở 45% nhưng bạn đúng 3/4 câu cùng chủ đề trong bài này",
    },
  ],
  error_distribution: {
    knowledge_gap: 1,
    guess_careless: 1,
    slip: 1,
    slow_correct: 0,
  },
  recurring: [
    { dimension_id: 12, name: "Mệnh đề quan hệ", wrong_in_last_10: 4 },
  ],
};

/** Khớp `mastery` ở trên: chỉ Part 1 đạt rule (≥ 70%, ≥ 20 câu, SE ≤ 0.5). */
export const strengths: Strengths = {
  strengths: [
    {
      dimension_type: "part",
      dimension_id: 1,
      name: "Part 1",
      mastery_pct: 82.0,
      n_answers: 36,
      se: 0.31,
      trend_7d: 1.5,
    },
  ],
  rule: { min_mastery_pct: 70, min_answers: 20, max_se: 0.5 },
  generated_at: NOW,
};

/** Khớp `prediction` ở trên (620 lúc cuối); bài đầu chỉ có phần Nghe nên chưa có điểm tổng. */
export const predictionHistory: PredictionHistory = {
  points: [
    {
      t: "2026-08-30T20:10:00Z",
      attempt_id: "a1",
      listening: { point: 300, low: 250, high: 350 },
      reading: null,
      total: null,
    },
    ...(
      [
        ["2026-09-02T20:40:00Z", 545, 470, 620],
        ["2026-09-08T21:05:00Z", 570, 505, 635],
        ["2026-09-14T19:50:00Z", 585, 525, 645],
        ["2026-09-20T20:30:00Z", 600, 545, 655],
        ["2026-09-26T10:00:00Z", 620, 560, 690],
      ] as const
    ).map(([t, point, low, high], i) => ({
      t,
      attempt_id: `a${i + 2}`,
      listening: {
        point: Math.round(point * 0.55),
        low: Math.round(low * 0.55),
        high: Math.round(high * 0.55),
      },
      reading: {
        point: Math.round(point * 0.45),
        low: Math.round(low * 0.45),
        high: Math.round(high * 0.45),
      },
      total: { point, low, high },
    })),
  ],
};
