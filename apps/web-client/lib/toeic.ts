/** Tên đầy đủ các Part TOEIC LR, dùng khi API chỉ trả "Part 5". */
export const PART_NAMES: Record<number, string> = {
  1: "Mô tả tranh",
  2: "Hỏi – đáp",
  3: "Hội thoại",
  4: "Bài nói",
  5: "Hoàn thành câu",
  6: "Hoàn thành đoạn văn",
  7: "Đọc hiểu",
};

export function partLabel(partId: number) {
  const name = PART_NAMES[partId];
  return name ? `Part ${partId} · ${name}` : `Part ${partId}`;
}

/** Chiều năng lực của analytics: Part, chủ đề ngữ pháp, dạng câu Listening (Part 1–4; Part 3 + 4 dùng chung dạng câu) */
export type DimensionType = "part" | "grammar_topic" | "listening_format";

/** Loại chiều → topicType của bài luyện (content-svc generate-targeted) */
export function targetType(dim: DimensionType | string | null | undefined): "grammar" | "part" | "format" {
  if (dim === "grammar_topic") return "grammar";
  if (dim === "listening_format") return "format";
  return "part";
}

/** Link mở bài luyện theo chủ đề (trang /practice/targeted tự gọi generate-targeted). */
export function targetedPracticeHref(opts: {
  type: "grammar" | "part" | "format";
  id: number;
  name: string;
  n?: number;
  difficulty?: "easy" | "medium" | "hard";
}) {
  const q = new URLSearchParams({ type: opts.type, id: String(opts.id), name: opts.name });
  if (opts.n) q.set("n", String(opts.n));
  if (opts.difficulty) q.set("difficulty", opts.difficulty);
  return `/practice/targeted?${q}`;
}

/** Link mở nghe chép một Part của đề (task `dictation` của lộ trình) */
export function dictationHref(testId: string, partId: number) {
  return `/practice/dictation/${testId}?part=${partId}`;
}

/** Số câu thật của một đề theo Part ("P1".."P7"), content-svc GET /tests trả về `partCounts` */
export type PartCounts = Record<string, number>;

const sumParts = (pc: PartCounts, parts: number[]) => parts.reduce((n, p) => n + (pc[`P${p}`] ?? 0), 0);

/** Số câu Nghe (Part 1–4), Đọc (Part 5–7) và tổng của một đề */
export function skillCounts(pc: PartCounts) {
  const listening = sumParts(pc, [1, 2, 3, 4]);
  const reading = sumParts(pc, [5, 6, 7]);
  return { listening, reading, total: listening + reading };
}

/**
 * Thời gian (phút) khi làm riêng phần Nghe / Đọc. Full test theo chuẩn 45 / 75 phút; Mini và đề khác chia
 * theo tỉ lệ số câu trên thời lượng của đề (Mini 58 câu · 36 phút → phần Nghe 31 câu ≈ 19 phút).
 */
export function skillMinutes(
  skill: "listening" | "reading",
  test: { type?: string | null; durationMinutes?: number | null },
  counts: { listening: number; reading: number },
) {
  if (test.type === "full_test") return skill === "listening" ? 45 : 75;
  const total = counts.listening + counts.reading;
  const duration = test.durationMinutes ?? 0;
  if (!total || !duration) return skill === "listening" ? 45 : 75;
  return Math.max(1, Math.round((duration * counts[skill]) / total));
}
