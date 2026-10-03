import { apiFetch } from "@/lib/api";

/** Một câu nghe chép: mốc thời gian trong audio + lời + bản dịch */
export type DictationSegment = {
  start: number;
  end: number;
  text: string;
  translation: string | null;
  /** Người nói Part 3/4 ("W", "Man"…) */
  speaker?: string | null;
  /** Nhãn phương án Part 1/2 ("A"…"D"), "Q" là câu hỏi Part 2 */
  label?: string | null;
};

/** Kết quả một câu: tự điền đúng (Nghe chép), lật hết từ (Nghe check), xem đáp án */
export type DictationResult = "correct" | "checked" | "revealed";
const RANK: Record<DictationResult, number> = { revealed: 1, checked: 2, correct: 3 };
/** Kết quả tốt hơn trong hai (server cũng chỉ nâng, không hạ) */
export const betterResult = (a: DictationResult | undefined, b: DictationResult) =>
  a && RANK[a] >= RANK[b] ? a : b;

/** Một bài nghe chép: audio của một câu lẻ (Part 1/2) hoặc một đoạn (Part 3/4) */
export type DictationItem = {
  id: string;
  audioUrl: string;
  duration: number;
  segments: DictationSegment[];
  /** Biên độ 0–1, mỗi giá trị 100ms */
  peaks: number[];
  /** Số thứ tự các câu hỏi trong đề dùng audio này */
  orderNos: number[];
  imageUrl: string | null;
  imageCredit: { name?: string; profileUrl?: string; sourceUrl?: string } | null;
  /** Tiến độ của học viên: { thứ tự câu: kết quả } */
  progress: Record<string, DictationResult>;
};

export type DictationSession = {
  test: { id: string; title: string };
  partId: number;
  items: DictationItem[];
};

export type DictationCatalogTest = {
  id: string;
  title: string;
  type: string;
  createdAt: string;
  parts: DictationCatalogPart[];
};

export type DictationCatalogPart = {
  partId: number;
  tracks: number;
  sentences: number;
  /** null khi chưa đăng nhập */
  progress: { done: number; correct: number; lastAt: string | null } | null;
};

export async function fetchDictationCatalog(): Promise<DictationCatalogTest[]> {
  const res = await apiFetch("/api/content-svc/dictation/catalog");
  if (!res.ok) throw new Error(`catalog ${res.status}`);
  return res.json();
}

export async function fetchDictationSession(testId: string, partId: number): Promise<DictationSession> {
  const res = await apiFetch(`/api/content-svc/dictation/tests/${testId}/parts/${partId}`);
  if (!res.ok) throw new Error(`session ${res.status}`);
  return res.json();
}

export async function recordDictationProgress(trackId: string, segmentIndex: number, result: DictationResult) {
  const res = await apiFetch("/api/content-svc/dictation/progress", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ trackId, segmentIndex, result }),
  });
  if (!res.ok) throw new Error(`progress ${res.status}`);
  return res.json() as Promise<{ trackId: string; segmentIndex: number; result: DictationResult }>;
}

export async function resetDictationProgress(testId: string, partId: number) {
  const res = await apiFetch(`/api/content-svc/dictation/tests/${testId}/parts/${partId}/progress`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`reset ${res.status}`);
}

export function dictationHref(testId: string, partId: number) {
  return `/practice/dictation/${testId}?part=${partId}`;
}
