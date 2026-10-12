import { apiFetch } from "@/lib/api";

/** Lượt nộp gần nhất của một đề (để card hiện "đã làm / đúng / sai" và làm lại câu sai) */
export type LastAttempt = {
  id: string;
  mode: string;
  scope: string;
  /** Số câu đúng / số câu đã làm trong lượt đó */
  correct: number;
  answered: number;
};

export type TestAttemptStats = {
  count: number;
  /** Kết quả tốt nhất, đã định dạng để hiển thị */
  best: string | null;
  last: LastAttempt | null;
};

/**
 * Gom lịch sử làm bài của chính người dùng theo testId:
 * số lần làm + kết quả tốt nhất (điểm scaled nếu có, không thì số câu đúng).
 * Lỗi mạng / chưa đăng nhập → trả map rỗng (thẻ đề hiện "Chưa làm bao giờ").
 */
export async function fetchMyTestStats(): Promise<Record<string, TestAttemptStats>> {
  try {
    const res = await apiFetch("/api/practice-svc/attempts");
    if (!res.ok) return {};
    const attempts: any[] = await res.json();

    const acc: Record<
      string,
      { count: number; bestScore: number; bestRatio: number; bestLabel: string | null; last: LastAttempt | null; lastAt: number }
    > = {};
    for (const a of attempts) {
      if (!a.testId) continue;
      const s =
        acc[a.testId] ?? (acc[a.testId] = { count: 0, bestScore: 0, bestRatio: -1, bestLabel: null, last: null, lastAt: -1 });
      s.count += 1;

      // Lượt nộp mới nhất (không dựa vào thứ tự API trả về)
      const at = new Date(a.submittedAt ?? a.startedAt ?? 0).getTime();
      if (at > s.lastAt) {
        s.lastAt = at;
        s.last = {
          id: a.id,
          mode: a.mode,
          scope: a.scope || "full",
          correct: Number(a.scores?.partsCorrect) || 0,
          answered: Number(a.scores?.partsTotal) || 0,
        };
      }

      const total = Number(a.scores?.total) || 0;
      const correct = Number(a.scores?.partsCorrect) || 0;
      const answered = Number(a.scores?.partsTotal) || 0;
      if (total > s.bestScore) {
        s.bestScore = total;
        s.bestLabel = `${total} điểm`;
      } else if (s.bestScore === 0 && answered > 0 && correct / answered > s.bestRatio) {
        s.bestRatio = correct / answered;
        s.bestLabel = `${correct}/${answered} câu`;
      }
    }

    return Object.fromEntries(
      Object.entries(acc).map(([testId, s]) => [testId, { count: s.count, best: s.bestLabel, last: s.last }]),
    );
  } catch {
    return {};
  }
}

/** Đề được tạo trong vòng N ngày gần đây thì gắn nhãn "Mới" */
export function isRecentlyCreated(createdAt: string | undefined, days = 14): boolean {
  if (!createdAt) return false;
  return Date.now() - new Date(createdAt).getTime() < days * 24 * 60 * 60 * 1000;
}
