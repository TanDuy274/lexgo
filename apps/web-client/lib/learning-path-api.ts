/**
 * Lộ trình thích ứng (docs/api-contracts/adaptive-path.md): C8 đọc lộ trình, C6 lập lại, C7 tự đánh dấu xong.
 * Mock bật chung cờ NEXT_PUBLIC_ANALYTICS_MOCK=1 như analytics-api (dùng khi A chưa xong endpoint).
 */
import { ApiError, apiFetch } from "@/lib/api";
import { isAnalyticsMock } from "@/lib/analytics-api";
import * as mocks from "@/lib/learning-path-mocks";

export type Difficulty = "easy" | "medium" | "hard";

export type PathTask = {
  id: string;
  orderIndex: number;
  taskType: "targeted_practice" | "dictation" | "lesson" | "mini_test" | "full_test" | "vocab_practice";
  referenceId: string | null;
  /**
   * Các field dưới có ở `targeted_practice` (C3/C8). `dictation` (nghe chép, chặng Part 1–4) dùng dimensionType/Id/Name,
   * `nQuestions` = mốc số câu nghe chép của Part trong đề (referenceId), `scoreAchieved` = số câu đã làm (C4b)
   */
  dimensionType?: "part" | "grammar_topic" | "listening_format" | null;
  dimensionId?: number | null;
  dimensionName?: string | null;
  difficulty?: Difficulty | null;
  nQuestions?: number | null;
  baselineMasteryPct?: number | null;
  targetMasteryPct?: number | null;
  attemptsCount?: number | null;
  status: "pending" | "in_progress" | "completed";
  isLocked: boolean;
  estimatedDurationMinutes: number | null;
  completedAt: string | null;
  scoreAchieved: number | null;
};

export type PathModule = {
  id: string;
  orderIndex: number;
  status: "locked" | "in_progress" | "completed";
  title: string;
  description: string | null;
  focusTags: string[] | null;
  tasks: PathTask[];
};

export type LearningPath = {
  id: string;
  userId: string;
  goalId: string;
  status: "active" | "completed" | "abandoned";
  aiModelVersion: string | null;
  planReason?: string | null;
  targetScore?: number | null;
  targetDate?: string | null;
  dailyMinutes?: number | null;
  createdAt: string;
  modules: PathModule[];
};

/** Task nghe chép: số câu đã làm / mốc cần đạt (tiến độ tính trên cả Part của đề, gồm cả câu làm trước đó) */
export function dictationProgress(t: PathTask) {
  return { done: Math.round(t.scoreAchieved ?? 0), target: t.nQuestions ?? 0 };
}

/** Số tối đa lượt luyện trước khi task tự đóng (C4) */
export const MAX_TASK_ATTEMPTS = 3;

const num = (v: unknown) => (v == null || v === "" ? null : Number(v));

/** Cột numeric của Postgres có thể về dạng chuỗi ("38.00"); chuẩn hóa để UI luôn nhận số. */
function normalize(p: LearningPath): LearningPath {
  const byOrder = <T extends { orderIndex: number }>(a: T, b: T) => a.orderIndex - b.orderIndex;
  return {
    ...p,
    modules: [...p.modules].sort(byOrder).map((m) => ({
      ...m,
      tasks: [...m.tasks].sort(byOrder).map((t) => ({
        ...t,
        baselineMasteryPct: num(t.baselineMasteryPct),
        targetMasteryPct: num(t.targetMasteryPct),
        scoreAchieved: num(t.scoreAchieved),
        attemptsCount: num(t.attemptsCount) ?? 0,
      })),
    })),
  };
}

/**
 * Lộ trình chẩn đoán (người mới): chỉ có bài kiểm tra, chưa có task luyện mục tiêu. Xong lộ trình này thì
 * server tự dựng lộ trình thật (C5); xong lộ trình thường thì người học chủ động lập tiếp (C6).
 */
export function isDiagnosticPath(p: LearningPath) {
  return !p.modules.some((m) => m.tasks.some((t) => t.taskType === "targeted_practice"));
}

/**
 * C8: lộ trình `active`; không có thì lộ trình `completed` gần nhất (`status` = "completed", mọi chặng xong).
 * Chưa có lộ trình nào thì server trả body rỗng → `null`.
 */
export async function getCurrentPath(): Promise<LearningPath | null> {
  if (isAnalyticsMock) return normalize(structuredClone(mocks.currentPath));
  const res = await apiFetch("/api/practice-svc/learning-paths/current", { method: "GET" });
  if (!res.ok) throw new ApiError(res.status, null, `learning path: ${res.status}`);
  const text = await res.text();
  return text ? normalize(JSON.parse(text) as LearningPath) : null;
}

export type ReplanGoal = {
  goal_id: string;
  target_score: number;
  target_date: string | null;
  daily_minutes: number | null;
};

/** C6. `202` = đã nhận, lộ trình mới xuất hiện sau vài giây; `429` = vừa cập nhật, chờ 60 giây. */
export async function requestReplan(goal: ReplanGoal): Promise<void> {
  if (isAnalyticsMock) return;
  const res = await apiFetch("/api/ai-svc/roadmaps/replan", {
    method: "POST",
    body: JSON.stringify(goal),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data, data?.detail ?? `replan: ${res.status}`);
  }
}

/** C7: đánh dấu xong task không đo được bằng bài làm (ôn từ vựng, bài học). */
export async function completeTask(taskId: string): Promise<void> {
  if (isAnalyticsMock) return;
  const res = await apiFetch(`/api/practice-svc/learning-paths/tasks/${taskId}/complete`, {
    method: "PATCH",
  });
  if (!res.ok) throw new ApiError(res.status, null, `complete task: ${res.status}`);
}
