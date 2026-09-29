/**
 * Client cho AI Coach (ai-svc /coach/*), theo docs/api-contracts/coach-and-explain.md.
 * Server không lưu phiên: mỗi lần gửi toàn bộ hội thoại.
 */
import { ApiError, apiFetch } from "@/lib/api";

export type CoachMessage = { role: "user" | "assistant"; content: string };

export type CoachAction = {
  type: "open_practice" | "open_link";
  label: string;
  href: string;
  test_id?: string | null;
  recommendation_id?: string | null;
};

export type CoachReply = {
  reply: string;
  tool_trace: { tool: string; args: Record<string, unknown>; ok: boolean; duration_ms: number }[];
  actions: CoachAction[];
  /** true = AI tạm bận, câu trả lời sinh từ template số liệu */
  fallback: boolean;
  model_used?: string | null;
};

/** Tên dễ hiểu của các nguồn số liệu Coach đã xem */
export const TOOL_LABEL: Record<string, string> = {
  get_learning_path: "Lộ trình",
  update_learning_path: "Cập nhật lộ trình",
  get_skill_mastery: "Mức thành thạo",
  get_error_profile: "Kiểu lỗi",
  get_next_actions: "Gợi ý học tiếp",
  get_score_prediction: "Dự đoán điểm",
  get_recent_attempts: "Bài đã làm",
  get_recent_mistakes: "Câu sai gần đây",
  search_study_tips: "Kho tri thức",
  create_targeted_practice: "Tạo bài luyện",
};

export async function askCoach(
  messages: CoachMessage[],
  context: { target_score?: number | null; target_date?: string | null },
  /** true = bỏ qua câu trả lời đã lưu tạm (nút "Hỏi lại") */
  fresh = false,
): Promise<CoachReply> {
  const res = await apiFetch("/api/ai-svc/coach/chat", {
    method: "POST",
    body: JSON.stringify({ messages, context, fresh }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data, `coach: ${res.status}`);
  return data as CoachReply;
}

/** Người học bấm mở bài luyện Coach đề xuất (đo tỉ lệ chấp nhận gợi ý). Lỗi thì bỏ qua. */
export function acceptRecommendation(id: string) {
  apiFetch(`/api/ai-svc/coach/recommendations/${id}/accept`, { method: "POST" }).catch(() => {});
}
