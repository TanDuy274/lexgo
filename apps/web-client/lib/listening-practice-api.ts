import { apiFetch } from "@/lib/api";

/** Một cách luyện Listening theo Part (content-svc GET /tests/listening-practice-options) */
export type ListeningPracticeOption = {
  kind: "format" | "speakers";
  /** Mã dạng câu (question_formats.code), "multi-speaker" cho hội thoại nhiều người nói */
  code: string;
  name: string;
  /** Gửi nguyên cho POST /tests/generate-targeted */
  topicType: "format" | "speakers";
  topicId: number;
  partCode: "P1" | "P2" | "P3" | "P4";
  /** Số câu có sẵn trong kho luyện (Part 3/4: số câu của các bài chứa dạng này) */
  questions: number;
  /** Số bài (nhóm 3 câu) của Part 3/4; Part 1/2 là câu lẻ nên null */
  groups: number | null;
};

export type ListeningPracticeOptions = Record<"P1" | "P2" | "P3" | "P4", ListeningPracticeOption[]> & {
  speakers: ListeningPracticeOption;
};

export async function fetchListeningPracticeOptions(): Promise<ListeningPracticeOptions | null> {
  const res = await apiFetch("/api/content-svc/tests/listening-practice-options");
  return res.ok ? ((await res.json()) as ListeningPracticeOptions) : null;
}

/** Số câu mỗi lượt luyện: Part 1/2 là câu lẻ; Part 3/4 lấy trọn nhóm 3 câu nên 9 câu = 3 bài */
export const PRACTICE_SIZE: Record<ListeningPracticeOption["partCode"], number> = {
  P1: 10,
  P2: 10,
  P3: 9,
  P4: 9,
};

/** Đường dẫn bắt đầu bài luyện (trang /practice/targeted sinh đề rồi chuyển sang màn làm bài) */
export function practiceHref(o: ListeningPracticeOption): string {
  const q = new URLSearchParams({
    type: o.topicType,
    id: String(o.topicId),
    name: `${o.partCode.replace("P", "Part ")} · ${o.name}`,
    n: String(PRACTICE_SIZE[o.partCode]),
  });
  if (o.topicType === "format") q.set("part", o.partCode);
  return `/practice/targeted?${q}`;
}
