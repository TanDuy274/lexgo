/**
 * Bài làm dang dở lưu trên máy (localStorage), để F5 / mất mạng / thoát giữa chừng không làm mất bài.
 * Trang làm bài ghi nháp; các card đề đọc lại để hiện tiến độ và nút "Làm tiếp".
 */
export type ExamDraft = {
  answers: Record<number, string>;
  flagged: number[];
  timeLeft: number;
  questionTime: Record<string, number>;
  savedAt: number;
  /** Số câu của phạm vi đang làm (toàn đề / các Part đã chọn) để card hiện "x/tổng" */
  total?: number;
};

export const DRAFT_TTL_MS = 3 * 24 * 60 * 60 * 1000;

const PREFIX = "lexgo.examDraft.";

/** Khoá theo tài khoản để máy dùng chung không lẫn bài */
export function draftKeyOf(
  userId: string,
  examId: string,
  mode: string,
  scope: string,
  filter?: string | null,
) {
  return `${PREFIX}${userId}.${examId}.${mode}.${scope}${filter ? `.${filter}` : ""}`;
}

export type DraftSummary = {
  key: string;
  mode: string;
  scope: string;
  answered: number;
  total: number | null;
  savedAt: number;
};

/**
 * Nháp mới nhất còn hạn của một đề (mọi chế độ / phạm vi). Nháp hết hạn hoặc hỏng thì xoá luôn.
 * Bỏ qua bài làm lại câu sai (có `filter`): cần bài làm gốc nên không "làm tiếp" từ card được.
 */
export function findDraft(userId: string, examId: string): DraftSummary | null {
  try {
    const prefix = `${PREFIX}${userId}.${examId}.`;
    let best: DraftSummary | null = null;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const [mode, scope, filter] = key.slice(prefix.length).split(".");
      let d: ExamDraft | null = null;
      try {
        d = JSON.parse(localStorage.getItem(key) ?? "null");
      } catch {
        // nháp hỏng: xoá bên dưới
      }
      const answered = Object.keys(d?.answers ?? {}).length;
      if (!d || !answered || Date.now() - d.savedAt > DRAFT_TTL_MS) {
        localStorage.removeItem(key);
        continue;
      }
      if (filter || !mode || !scope) continue;
      if (!best || d.savedAt > best.savedAt)
        best = { key, mode, scope, answered, total: d.total ?? null, savedAt: d.savedAt };
    }
    return best;
  } catch {
    return null; // trình duyệt chặn bộ nhớ
  }
}

export const DRAFT_EVENT = "lexgo:draft-changed";

export function clearDraft(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // bỏ qua
  }
  window.dispatchEvent(new Event(DRAFT_EVENT));
}
