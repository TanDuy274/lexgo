// Sinh nội dung bằng AI theo lô (docs/api-contracts/ai-generation.md): dùng chung cho Kho đề thi, Kho luyện tập.
import { fetchApi } from "@/lib/api";
import type { PartCode, QuestionPool } from "@/lib/content";

/** Dạng câu Part 2 (question_formats, docs/chuan_de_toeic_lr.md §3): sinh đúng 1 dạng cho cả lô */
export const P2_FORMATS = [
  ["wh-question", "Câu hỏi Wh-"],
  ["yes-no-question", "Câu hỏi Yes/No"],
  ["tag-negative-question", "Câu hỏi đuôi / phủ định"],
  ["choice-question", "Câu hỏi lựa chọn (A or B)"],
  ["request-suggestion", "Đề nghị / yêu cầu / gợi ý"],
  ["statement", "Câu trần thuật"],
] as const;
export type P2Format = (typeof P2_FORMATS)[number][0];

export type JobStatus = "queued" | "processing" | "done" | "failed" | "cancelled";
export type SourcePage = "practice_pool" | "exam_pool" | "test_builder" | "bank" | "overview";

export type LotRequest = {
  part_code: PartCode;
  part_id: number;
  count: number;
  difficulty: "easy" | "medium" | "hard";
  grammar_topic_ids: number[];
  vocab_topic_ids: number[];
  question_format: "grammar" | "vocabulary" | P2Format | null;
  questions_per_passage: number;
  passage_format: "single" | "double" | "triple";
  passage_type_id: number | null;
};

export type LotResult = {
  requested: number;
  created: number;
  requested_units: number;
  created_units: number;
  rejected: number;
  llm_calls: number;
  models: string[];
  /** Lô sinh bù đã đặt cho lô này (không sinh bù lần hai) */
  refilled_by?: string | null;
};

export type Lot = {
  job_id: string;
  status: JobStatus;
  created_at: string | null;
  finished_at: string | null;
  requested_by: string | null;
  pool: QuestionPool | null;
  source_page: SourcePage | null;
  test_id: string | null;
  request: LotRequest | null;
  result: LotResult | null;
  error: string | null;
  refilled_by?: string | null;
};

export type Rejection = { stage: "check" | "duplicate" | "save"; reasons: string[]; preview?: string };
export type LotDetail = Omit<Lot, "error"> & {
  error_message: string | null;
  created_question_ids: string[];
  rejected: Rejection[];
  duplicates: { question_id: string; similar_code?: string | null; similarity: number }[];
};

/** Ghi công ảnh kho ảnh (điều khoản Unsplash API), lưu cùng câu Part 1 */
export type ImageCredit = { provider: "unsplash"; name: string; profileUrl: string; sourceUrl: string };
/** Ảnh Unsplash từ ai-svc GET /generate/photos */
export type StockPhoto = {
  id: string;
  url: string;
  thumb: string;
  alt: string;
  download_location: string;
  credit: ImageCredit;
};
/** Ảnh Part 1 đã chọn: tự tải lên (không có credit) hoặc từ Unsplash */
export type PickedImage = { url: string; thumb?: string; credit?: ImageCredit; downloadLocation?: string };

export const GROUP_PARTS: PartCode[] = ["P3", "P4", "P6", "P7"];
export const DIFFICULTY_LABEL = { easy: "Dễ", medium: "Vừa", hard: "Khó" } as const;
export const STAGE_LABEL: Record<Rejection["stage"], string> = {
  check: "Sai quy tắc",
  duplicate: "Trùng câu đã có",
  save: "Không qua bộ kiểm tra chuẩn đề",
};

export const isRunning = (s: JobStatus) => s === "queued" || s === "processing";

/**
 * Ước tính lượt AI cho một lô: câu lẻ 5 câu / lượt sinh (P1: 1 ảnh / lượt) + 1 lượt giải thích mỗi câu;
 * nhóm câu 1 lượt sinh + 1 lượt giải thích mỗi nhóm
 */
export function estimateCalls(part: PartCode, count: number, rag: boolean): number {
  if (GROUP_PARTS.includes(part)) return count * (rag ? 2 : 1);
  const gen = part === "P1" ? count : Math.ceil(count / 5);
  return gen + (rag ? count : 0);
}

export const listLots = (pool?: QuestionPool, limit = 20, testId?: string) =>
  fetchApi(
    `/ai-svc/generate/jobs?limit=${limit}${pool ? `&pool=${pool}` : ""}${testId ? `&test_id=${testId}` : ""}`,
    { silent: true },
  ) as Promise<Lot[]>;

/** Một đợt nhiều lô cho đề đang ráp (ai-svc POST /generate/batch) */
export const createBatch = (testId: string, lots: Record<string, unknown>[]) =>
  fetchApi("/ai-svc/generate/batch", {
    method: "POST",
    body: JSON.stringify({ test_id: testId, lots }),
  }) as Promise<{ batch_id: string; job_ids: string[] }>;

type Difficulty = keyof typeof DIFFICULTY_LABEL;

/** Tỉ lệ độ khó khi sinh cho đề đo: đề trải đủ Dễ / Vừa / Khó (khớp cảnh báo lệch độ khó của trình dựng đề) */
const DIFFICULTY_MIX: [Difficulty, number][] = [
  ["easy", 0.3],
  ["medium", 0.5],
  ["hard", 0.2],
];

/** Chia n đơn vị theo tỉ lệ độ khó; ít hơn 3 thì để Vừa */
export function splitByDifficulty(n: number): [Difficulty, number][] {
  if (n < 3) return [["medium", n]];
  const easy = Math.round(n * DIFFICULTY_MIX[0][1]);
  const hard = Math.max(1, Math.round(n * DIFFICULTY_MIX[2][1]));
  return (
    [
      ["easy", easy],
      ["medium", n - easy - hard],
      ["hard", hard],
    ] as [Difficulty, number][]
  ).filter(([, k]) => k > 0);
}

export const getLot = (id: string) => fetchApi(`/ai-svc/generate/job/${id}`, { silent: true }) as Promise<LotDetail>;

export const createLot = (body: Record<string, unknown>) =>
  fetchApi("/ai-svc/generate/question", { method: "POST", body: JSON.stringify(body) }) as Promise<{ job_id: string }>;

export const refillLot = (id: string) =>
  fetchApi(`/ai-svc/generate/job/${id}/refill`, { method: "POST" }) as Promise<{ job_id: string }>;

export const cancelLot = (id: string) => fetchApi(`/ai-svc/generate/job/${id}/cancel`, { method: "POST" });

/** Ngân hàng lọc đúng các câu của lô (Part đầu tiên của lô, chờ duyệt) */
export function reviewHref(lot: Pick<Lot, "job_id" | "request">): string {
  const part = lot.request?.part_code ?? "P5";
  return `/dashboard/content/questions?part=${part}&sourceRef=${lot.job_id}`;
}
