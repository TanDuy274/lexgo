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

/** Link mở bài luyện theo chủ đề (trang /practice/targeted tự gọi generate-targeted). */
export function targetedPracticeHref(opts: {
  type: "grammar" | "part";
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
