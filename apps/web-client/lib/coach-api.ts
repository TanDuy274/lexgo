/**
 * Client cho AI Coach (ai-svc /coach/*), theo docs/api-contracts/coach-and-explain.md.
 * Hội thoại lưu phía server (ai-svc, bảng coach_conversations / coach_messages): gửi `conversation_id` + câu hỏi,
 * server tự lấy lịch sử và ghi lại câu hỏi / câu trả lời. Bản tin hôm nay cũng lưu server (mọi thiết bị dùng chung).
 * Mỗi lượt chạy dạng "run": POST /coach/runs rồi thăm dò GET /coach/runs/{id} để hiện từng bước Coach
 * đang làm (gateway đệm cả response nên không stream được).
 */
import { ApiError, apiFetch } from "@/lib/api";

export type CoachMessage = { role: "user" | "assistant"; content: string };

export type CoachContext = {
  target_score?: number | null;
  target_date?: string | null;
  /** Hỏi về một bài làm cụ thể (nút "Hỏi Coach về bài này" ở trang kết quả) */
  attempt_id?: string | null;
  /** Lần mở trang Coach trước (ISO), cho bản tin "kể từ lần trước" */
  last_seen?: string | null;
};

export type CoachAction = {
  type: "open_practice" | "open_link" | "path_updated";
  label: string;
  href: string;
  test_id?: string | null;
  recommendation_id?: string | null;
  meta?: {
    topic?: string;
    n?: number;
    difficulty?: string | null;
    minutes?: number;
    /** Nhiệm vụ đang làm của lộ trình */
    from_path?: boolean;
    note?: string;
  };
};

export type CoachStep = {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  duration_ms: number;
  /** Kết quả tóm một dòng, vd. "nhiệm vụ: Từ loại, đang 37%" */
  summary?: string;
  running?: boolean;
};

export type CoachReply = {
  reply: string;
  tool_trace: CoachStep[];
  actions: CoachAction[];
  /** true = AI tạm bận, câu trả lời sinh từ template số liệu */
  fallback: boolean;
  model_used?: string | null;
};

/** Tên nguồn số liệu Coach đã xem (dòng "Đã tra cứu") */
export const TOOL_LABEL: Record<string, string> = {
  get_learning_path: "Lộ trình",
  update_learning_path: "Cập nhật lộ trình",
  get_skill_mastery: "Mức thành thạo",
  get_error_profile: "Kiểu lỗi",
  get_next_actions: "Gợi ý học tiếp",
  get_score_prediction: "Dự đoán điểm",
  get_recent_attempts: "Bài đã làm",
  get_recent_mistakes: "Câu sai gần đây",
  get_attempt_report: "Báo cáo bài làm",
  search_study_tips: "Kho tri thức",
  create_targeted_practice: "Tạo bài luyện",
  get_vocabulary_status: "Từ vựng",
};

/** Việc Coach đang làm ở từng bước (danh sách bước khi đang chạy) */
export const STEP_LABEL: Record<string, string> = {
  get_learning_path: "Xem lộ trình",
  update_learning_path: "Lập lại lộ trình",
  get_skill_mastery: "Xem mức thành thạo",
  get_error_profile: "Phân loại lỗi",
  get_next_actions: "Xem gợi ý học tiếp",
  get_score_prediction: "Ước lượng điểm",
  get_recent_attempts: "Xem bài đã làm",
  get_recent_mistakes: "Xem câu sai gần đây",
  get_attempt_report: "Đọc báo cáo bài làm",
  search_study_tips: "Tra kho tri thức",
  create_targeted_practice: "Tạo bài luyện",
  get_vocabulary_status: "Xem tình trạng học từ",
};

type RunState = {
  id: string;
  status: "running" | "done";
  steps: CoachStep[];
  result: CoachReply | null;
  /** Cuộc trò chuyện chứa lượt này (server tạo khi gửi câu đầu) */
  conversation_id?: string | null;
};

const POLL_MS = 800;
/** Coach có thể thử nhiều model và tối đa 4 bước tool; quá thời gian này thì báo lỗi */
const MAX_WAIT_MS = 180_000;

/**
 * Chạy một lượt Coach. `onSteps` nhận danh sách bước mỗi lần thăm dò (bước đang chạy có `running`).
 * `brief` = bản tin hôm nay (không cần câu hỏi).
 */
export async function runCoach(
  body: {
    messages?: CoachMessage[];
    context: CoachContext;
    /** true = bỏ qua câu trả lời đã lưu tạm (nút "Hỏi lại"); trong cuộc trò chuyện: thay câu trả lời cuối */
    fresh?: boolean;
    brief?: boolean;
    /** Cuộc trò chuyện đang mở; bỏ trống = server tạo cuộc mới */
    conversation_id?: string | null;
  },
  onSteps?: (steps: CoachStep[]) => void,
  /** Biết id cuộc trò chuyện ngay khi bắt đầu (cuộc mới hiện lên danh sách trong lúc Coach đang chạy) */
  onConversation?: (id: string) => void,
): Promise<CoachReply> {
  const res = await apiFetch("/api/ai-svc/coach/runs", {
    method: "POST",
    body: JSON.stringify(body),
  });
  let run = (await res.json().catch(() => null)) as RunState | null;
  if (!res.ok || !run) throw new ApiError(res.status, run, `coach: ${res.status}`);
  if (run.conversation_id) onConversation?.(run.conversation_id);
  const deadline = Date.now() + MAX_WAIT_MS;
  while (run.status !== "done") {
    if (Date.now() > deadline) throw new Error("coach: quá thời gian chờ");
    await new Promise((r) => setTimeout(r, POLL_MS));
    const poll = await apiFetch(`/api/ai-svc/coach/runs/${run.id}`);
    const data = (await poll.json().catch(() => null)) as RunState | null;
    if (!poll.ok || !data) throw new ApiError(poll.status, data, `coach run: ${poll.status}`);
    run = data;
    onSteps?.(run.steps);
  }
  if (!run.result) throw new Error("coach: run không có kết quả");
  return run.result;
}

/** Người học bấm theo gợi ý của Coach (đo tỉ lệ chấp nhận gợi ý, FR-20). Lỗi thì bỏ qua. */
export function acceptRecommendation(id: string) {
  apiFetch(`/api/ai-svc/coach/recommendations/${id}/accept`, { method: "POST" }).catch(() => {});
}

// ─── Cuộc trò chuyện (lưu phía server) ─────────────────────────

export type ConversationSummary = {
  id: string;
  title: string;
  updated_at: string;
  n_messages: number;
  /** Câu cuối rút gọn */
  last_message?: string | null;
};

export type StoredMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Câu trả lời đầy đủ (các bước, thẻ hành động); null với tin của người học */
  reply?: CoachReply | null;
  created_at: string;
};

export type Conversation = {
  id: string;
  title: string;
  attempt_id?: string | null;
  messages: StoredMessage[];
};

async function json<T>(res: Response, what: string): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data, `${what}: ${res.status}`);
  return data as T;
}

export async function listConversations(): Promise<ConversationSummary[]> {
  return json(await apiFetch("/api/ai-svc/coach/conversations"), "coach conversations");
}

export async function getConversation(id: string): Promise<Conversation> {
  return json(await apiFetch(`/api/ai-svc/coach/conversations/${id}`), "coach conversation");
}

export async function renameConversation(id: string, title: string): Promise<void> {
  await json(
    await apiFetch(`/api/ai-svc/coach/conversations/${id}`, { method: "PATCH", body: JSON.stringify({ title }) }),
    "rename conversation",
  );
}

export async function deleteConversation(id: string): Promise<void> {
  const res = await apiFetch(`/api/ai-svc/coach/conversations/${id}`, { method: "DELETE" });
  if (!res.ok) throw new ApiError(res.status, null, `delete conversation: ${res.status}`);
}

/** Chuyển hội thoại cũ (localStorage, trước khi lưu server) lên server; server từ chối nếu đã có cuộc nào. */
export async function importConversation(
  turns: { role: "user" | "assistant"; content: string; reply?: CoachReply | null }[],
): Promise<{ id: string }> {
  return json(
    await apiFetch("/api/ai-svc/coach/conversations/import", { method: "POST", body: JSON.stringify({ turns }) }),
    "import conversation",
  );
}

/** Bản tin hôm nay đã có (không gọi LLM); null = chưa có, cần chạy runCoach({ brief: true }) */
export async function getTodayBrief(): Promise<CoachReply | null> {
  const res = await apiFetch("/api/ai-svc/coach/brief/today");
  if (res.status === 204 || res.status === 404) return null;
  const data = await json<{ reply: CoachReply | null }>(res, "coach brief");
  return data?.reply ?? null;
}
