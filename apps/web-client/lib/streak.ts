import { apiFetch } from "@/lib/api";

/**
 * Chuỗi ngày học, tính từ các bài đã nộp (practice-svc `GET /attempts`).
 * Cùng quy tắc với practice-svc: một ngày tính là "đã học" khi có ít nhất một bài nộp;
 * chuỗi vẫn giữ nếu hôm nay chưa học nhưng hôm qua có học.
 */

/**
 * streak = thuộc chuỗi hiện tại · done = có học nhưng ngoài chuỗi hiện tại
 * today = hôm nay chưa học · missed = ngày đã qua không học · future = sắp tới
 */
export type DayState = "streak" | "done" | "today" | "missed" | "future";

export type StreakInfo = {
  /** Số ngày liên tục tới hôm nay (hoặc hôm qua nếu hôm nay chưa học). */
  current: number;
  /** Chuỗi dài nhất từng có. */
  best: number;
  todayDone: boolean;
  /** 7 ngày tuần này, thứ Hai → Chủ nhật. */
  week: { label: string; state: DayState; isToday: boolean }[];
};

const WEEK_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

/** Khóa ngày theo giờ máy người dùng: "2026-09-26". */
function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function computeStreak(submittedAt: (string | Date)[], now = new Date()): StreakInfo {
  const days = new Set(submittedAt.map((t) => dayKey(new Date(t))));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayDone = days.has(dayKey(today));

  // Chuỗi hiện tại: lùi từ hôm nay (hoặc hôm qua nếu hôm nay chưa học)
  const inStreak = new Set<string>();
  for (let d = todayDone ? today : addDays(today, -1); days.has(dayKey(d)); d = addDays(d, -1)) {
    inStreak.add(dayKey(d));
  }
  const current = inStreak.size;

  // Chuỗi dài nhất: duyệt các ngày đã học theo thứ tự
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const key of [...days].sort()) {
    const [y, m, dd] = key.split("-").map(Number);
    const d = new Date(y, m - 1, dd);
    run = prev && dayKey(addDays(prev, 1)) === key ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }

  const monday = addDays(today, -((today.getDay() + 6) % 7));
  const week = WEEK_LABELS.map((label, i) => {
    const d = addDays(monday, i);
    const key = dayKey(d);
    const isToday = key === dayKey(today);
    let state: DayState;
    if (inStreak.has(key)) state = "streak";
    else if (days.has(key)) state = "done";
    else if (isToday) state = "today";
    else state = d > today ? "future" : "missed";
    return { label, state, isToday };
  });

  return { current, best: Math.max(best, current), todayDone, week };
}

/** null khi không tải được (chưa đăng nhập, lỗi mạng). */
export async function fetchStreak(): Promise<StreakInfo | null> {
  try {
    const res = await apiFetch("/api/practice-svc/attempts", { method: "GET" });
    if (!res.ok) return null;
    const attempts: { status?: string; submittedAt?: string | null }[] = await res.json();
    const times = attempts
      .filter((a) => a.status === "submitted" && a.submittedAt)
      .map((a) => a.submittedAt as string);
    return computeStreak(times);
  } catch {
    return null;
  }
}
