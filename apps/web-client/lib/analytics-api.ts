/**
 * Client cho analytics-svc v2 (`/me/*`), theo docs/api-contracts/analytics-v2.md.
 *
 * Dữ liệu mẫu CHỈ bật khi NEXT_PUBLIC_ANALYTICS_MOCK=1 (dùng khi A chưa xong endpoint).
 * Mặc định gọi API thật; lỗi thì ném ApiError để UI hiện trạng thái trống/lỗi,
 * không bao giờ tự rơi về số mẫu.
 */
import { ApiError, apiFetch } from "@/lib/api";
import * as mocks from "@/lib/analytics-mocks";

export const isAnalyticsMock = process.env.NEXT_PUBLIC_ANALYTICS_MOCK === "1";

const BASE = "/api/analytics-svc/me";

// ---------- Kiểu dữ liệu ----------

export type MasteryDim = {
  dimension_id: number;
  name: string;
  theta: number;
  se: number;
  mastery_pct: number;
  n_answers: number;
  trend_7d: number | null;
};

export type Mastery = {
  overall: { theta: number; se: number; mastery_pct: number; n_answers: number } | null;
  parts: MasteryDim[];
  grammar_topics: MasteryDim[];
  /** Listening theo dạng câu (Part 1–4, tên kèm Part), yếu trước; API cũ không có */
  listening_formats?: MasteryDim[];
  updated_at: string | null;
};

export type MasteryHistory = {
  dimension: "part" | "grammar_topic";
  series: {
    dimension_id: number;
    name: string;
    points: { t: string; mastery_pct: number; n_answers: number; attempt_id: string }[];
  }[];
};

/** `n_answers` chỉ có ở `listening`/`reading` (số câu của kỹ năng đó), không có ở `total`. */
export type ScoreRange = { point: number; low: number; high: number; n_answers?: number };

/**
 * Kỹ năng chưa có câu trả lời nào thì `listening`/`reading` là null; `total` chỉ có khi đủ cả hai.
 * Chưa trả lời câu nào: cả ba null, `confidence` = "none".
 */
export type Prediction = {
  method: string;
  confidence: "none" | "low" | "medium" | "high";
  listening: ScoreRange | null;
  reading: ScoreRange | null;
  total: ScoreRange | null;
  wma_total: number | null;
  target_score: number | null;
  gap_to_target: number | null;
  n_answers: number;
  predicted_at: string;
};

/** C9: dự đoán điểm tại mỗi bài làm, cùng quy tắc `null` với `Prediction`. Sắp tăng dần theo `t`. */
export type PredictionHistory = {
  points: {
    t: string;
    attempt_id: string;
    listening: ScoreRange | null;
    reading: ScoreRange | null;
    total: ScoreRange | null;
  }[];
};

export type ErrorType ="knowledge_gap" | "guess_careless" | "slip" | "slow_correct";

export const ERROR_TYPE_LABEL: Record<ErrorType, string> = {
  knowledge_gap: "Hổng kiến thức",
  guess_careless: "Đoán / ẩu",
  slip: "Sơ suất",
  slow_correct: "Đúng nhưng chậm",
};

export type Recurring = { dimension_id: number; name: string; wrong_in_last_10: number };

export type AttemptReport = {
  status: "ready";
  attempt_id: string;
  submitted_at: string;
  summary: { total: number; correct: number; accuracy: number; avg_time_seconds: number };
  by_part: { dimension_id: number; name: string; total: number; correct: number }[];
  by_grammar_topic: { dimension_id: number; name: string; total: number; correct: number }[];
  mastery_changes: {
    dimension_type: "part" | "grammar_topic";
    dimension_id: number;
    name: string;
    before_pct: number;
    after_pct: number;
    delta: number;
  }[];
  errors: {
    question_id: string;
    part_id: number;
    grammar_topic_ids: number[];
    is_correct: boolean;
    time_spent_seconds: number;
    error_type: ErrorType;
    reason: string;
  }[];
  error_distribution: Record<ErrorType, number>;
  recurring: Recurring[];
  /** Làm lại đề đo: câu đã gặp ở lượt trước không tính vào năng lực (analytics-v2 §9); null nếu không phải */
  retake?: { repeated_questions: number; correct_first: number; correct_now: number; delta: number } | null;
};

export type ErrorProfile = {
  days: number;
  total_errors: number;
  distribution: Record<ErrorType, number>;
  by_part: ({ dimension_id: number; name: string } & Record<ErrorType, number>)[];
  recurring: Recurring[];
};

export type NextAction = {
  rank: number;
  type: "targeted_practice";
  dimension_type: "part" | "grammar_topic" | "listening_format";
  dimension_id: number;
  name: string;
  part_id: number | null;
  skill?: "listening" | "reading";
  mastery_pct: number;
  priority: number;
  reasons: string[];
  suggested: { n_questions: number; difficulty: "easy" | "medium" | "hard"; target_b: number };
};

export type NextActions = { actions: NextAction[]; generated_at: string };

/** Điểm mạnh theo rule của server (docs/api-contracts/adaptive-path.md C2); client không tự tính lại. */
export type Strengths = {
  strengths: {
    dimension_type: "part" | "grammar_topic";
    dimension_id: number;
    name: string;
    mastery_pct: number;
    n_answers: number;
    se: number;
    trend_7d: number | null;
  }[];
  rule: { min_mastery_pct: number; min_answers: number; max_se: number };
  generated_at: string;
};

// ---------- Gọi API ----------

async function getJson<T>(path: string, mock: () => T): Promise<T> {
  if (isAnalyticsMock) return structuredClone(mock());
  const res = await apiFetch(`${BASE}${path}`, { method: "GET" });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data, `analytics ${path}: ${res.status}`);
  return data as T;
}

export const getMastery = () => getJson<Mastery>("/mastery", () => mocks.mastery);

export function getMasteryHistory(
  dimension: "part" | "grammar_topic",
  opts: { ids?: number[]; days?: number } = {},
) {
  const q = new URLSearchParams({ dimension });
  if (opts.ids?.length) q.set("ids", opts.ids.join(","));
  if (opts.days) q.set("days", String(opts.days));
  return getJson<MasteryHistory>(`/mastery/history?${q}`, () => mocks.history(dimension));
}

export function getPrediction(target?: number | null) {
  const q = target ? `?target=${target}` : "";
  return getJson<Prediction>(`/prediction${q}`, () => mocks.prediction(target ?? null));
}

export const getPredictionHistory = (days = 30) =>
  getJson<PredictionHistory>(`/prediction/history?days=${days}`, () => mocks.predictionHistory);

export const getErrorProfile = (days = 30) =>
  getJson<ErrorProfile>(`/error-profile?days=${days}`, () => mocks.errorProfile);

export const getNextActions = () =>
  getJson<NextActions>("/next-actions", () => mocks.nextActions);

export const getStrengths = () => getJson<Strengths>("/strengths", () => mocks.strengths);

/**
 * Báo cáo sau bài. Event chưa xử lý xong thì server trả 202:
 * poll mỗi 1 giây, tối đa 10 lần, hết lượt thì trả null.
 */
export async function getAttemptReport(
  attemptId: string,
  { tries = 10, intervalMs = 1000, signal }: { tries?: number; intervalMs?: number; signal?: AbortSignal } = {},
): Promise<AttemptReport | null> {
  if (isAnalyticsMock) return structuredClone({ ...mocks.report, attempt_id: attemptId });
  for (let i = 0; i < tries; i++) {
    const res = await apiFetch(`${BASE}/attempts/${attemptId}/report`, { method: "GET", signal });
    if (res.status === 202) {
      await new Promise((r) => setTimeout(r, intervalMs));
      continue;
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, data, `analytics report: ${res.status}`);
    return data as AttemptReport;
  }
  return null;
}
