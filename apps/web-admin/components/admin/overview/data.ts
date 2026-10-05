"use client";

import { useEffect, useState } from "react";
import { ApiError, fetchApi } from "@/lib/api";

/**
 * Dữ liệu trang Tổng quan: mọi nguồn gọi song song, mỗi nguồn hỏng riêng thì chỉ khối của nó báo lỗi.
 * Hợp đồng: analytics C10 (docs/api-contracts/admin-overview.md), user-svc `users/admin/stats`,
 * ai-svc `generate/jobs/summary` · `generate/status` · `coach/recommendations/stats` · `assist/label-feedback/stats`,
 * content-svc `questions/stats` · `tests` · `vocabulary/admin/stats`.
 */

/** undefined: đang tải lần đầu · { data } · { error: mã HTTP, 0 = không kết nối được } */
export type Source<T> = undefined | { data: T; error?: never } | { data?: never; error: number };

export type Window = {
  active: number;
  attempts: number;
  answers: number;
  accuracy_pct: number | null;
  new_learners: number;
};

type Dim = { name: string; avg_mastery_pct: number; learners: number; n_answers: number };

export type LearnerOverview = {
  learners: number;
  active_7d: number;
  attempts_total: number;
  attempts_7d: number;
  answers_total: number;
  daily: { date: string; attempts: number; learners: number; answers: number; accuracy_pct: number | null }[];
  period: Window & { days: number; previous: Window };
  by_mode: { mode: string; attempts: number }[];
  prediction: {
    avg_total: number | null;
    n_learners: number;
    avg_listening: number | null;
    avg_reading: number | null;
    distribution: { from: number; to: number; learners: number }[];
  };
  parts: (Dim & { part_id: number })[];
  grammar_topics: (Dim & { topic_id: number })[];
};

export type UserStats = {
  days: number;
  total: number;
  active: number;
  locked: number;
  newUsers: number;
  newUsersPrev: number;
  byRole: { role: string; users: number }[];
  daily: { date: string; users: number }[];
};

export type ContentStats = {
  byPart: { code: string; questions: number; groups: number }[];
  total: number;
  missingLabels: number;
  missingExplanation: number;
  pending: number;
  drafts: number;
  aiGenerated: number;
};

export type JobsSummary = {
  failed_7d: number;
  stuck: number;
  last_error: string | null;
  last_failed_at: string | null;
  period?: {
    days: number;
    total: number;
    done: number;
    failed: number;
    running: number;
    cancelled: number;
    by_type: { job_type: string; total: number; failed: number }[];
  };
};

export type AiStatus = { api: boolean; queue: boolean; worker: boolean; consumers: number; waiting: number | null };

/** FR-20: `accepted` = bấm theo thẻ gợi ý; `completed` = nộp bài mở từ gợi ý (luôn ⊂ accepted) */
export type CoachStats = {
  total: number;
  accepted: number;
  accept_rate: number;
  completed: number;
  complete_rate: number;
  by_source: {
    source: string;
    total: number;
    accepted: number;
    accept_rate: number;
    completed: number;
    complete_rate: number;
  }[];
};

export type LabelStats = { total: number; keptDifficulty?: number; keptTopics?: number; keptFormats?: number };

export type VocabStats = { total: number; pending: number; missingAudio: number; missingExample: number };

type Paged = { meta?: { total: number } };

export type Overview = {
  learners: Source<LearnerOverview>;
  users: Source<UserStats>;
  content: Source<ContentStats>;
  practicePool: Source<ContentStats>;
  published: Source<Paged>;
  draftTests: Source<Paged>;
  vocab: Source<VocabStats>;
  jobs: Source<JobsSummary>;
  aiStatus: Source<AiStatus>;
  coach: Source<CoachStats>;
  labels: Source<LabelStats>;
};

async function load<T>(path: string): Promise<Source<T>> {
  try {
    return { data: (await fetchApi(path, { silent: true })) as T };
  } catch (e) {
    return { error: e instanceof ApiError ? e.status : 0 };
  }
}

const REFRESH_MS = 60_000;

/**
 * Tải lại khi đổi `days`, khi bấm làm mới và mỗi phút. Khi đang tải lại vẫn giữ số cũ
 * (`refreshing`) để trang không nháy skeleton.
 */
export function useOverview(days: number) {
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<{ key: string; data: Overview; at: Date } | null>(null);
  const key = `${days}:${tick}`;

  useEffect(() => {
    let alive = true;
    const q = `days=${days}`;
    Promise.all([
      load<LearnerOverview>(`/analytics-svc/admin/overview?${q}`),
      load<UserStats>(`/user-svc/users/admin/stats?${q}`),
      load<ContentStats>("/content-svc/questions/stats"),
      load<ContentStats>("/content-svc/questions/stats?pool=practice"),
      load<Paged>("/content-svc/tests?status=published&limit=1"),
      load<Paged>("/content-svc/tests?status=draft&limit=1"),
      load<VocabStats>("/content-svc/vocabulary/admin/stats"),
      load<JobsSummary>(`/ai-svc/generate/jobs/summary?${q}`),
      load<AiStatus>("/ai-svc/generate/status"),
      load<CoachStats>("/ai-svc/coach/recommendations/stats"),
      load<LabelStats>("/ai-svc/assist/label-feedback/stats"),
    ]).then(([learners, users, content, practicePool, published, draftTests, vocab, jobs, aiStatus, coach, labels]) => {
      if (!alive) return;
      setResult({
        key: `${days}:${tick}`,
        at: new Date(),
        data: { learners, users, content, practicePool, published, draftTests, vocab, jobs, aiStatus, coach, labels },
      });
    });
    const timer = setTimeout(() => setTick((t) => t + 1), REFRESH_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [days, tick]);

  return {
    data: result?.data,
    updatedAt: result?.at,
    refreshing: !!result && result.key !== key,
    refresh: () => setTick((t) => t + 1),
  };
}

/** 403: vai trò hiện tại không được xem (content_manager không xem số học viên) → ẩn khối, không báo lỗi */
export const forbidden = (s: Source<unknown>) => s?.error === 403;

// ---------- Hằng số TOEIC ----------

/** Số câu mỗi Part trong một đề Full Test (chuẩn đề TOEIC LR) */
export const PER_TEST: Record<number, number> = { 1: 6, 2: 25, 3: 39, 4: 30, 5: 30, 6: 16, 7: 54 };
/** Ngân hàng ít hơn 2 đề câu ở một Part thì bài luyện sẽ lặp lại câu học viên đã làm */
export const THIN_TESTS = 2;
export const PART_NAMES: Record<number, string> = {
  1: "Mô tả tranh",
  2: "Hỏi – đáp",
  3: "Hội thoại",
  4: "Bài nói",
  5: "Hoàn thành câu",
  6: "Hoàn thành đoạn văn",
  7: "Đọc hiểu",
};
export const LISTENING_PARTS = [1, 2, 3, 4];
/** Mức thành thạo dưới ngưỡng này coi là yếu */
export const WEAK = 50;
/** Trang sinh câu bằng AI chỉ làm câu đơn; các Part theo nhóm mở trình soạn */
export const AI_PARTS = [1, 2, 5];

export const nf = (n: number, digits = 0) =>
  n.toLocaleString("vi-VN", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
export const dayLabel = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
