import type { LastAttempt } from "@/lib/attempt-stats";

export type Test = {
  id: string;
  title: string;
  year: number;
  totalQuestions?: number;
  durationMinutes?: number;
  difficulty?: "easy" | "medium" | "hard" | "Dễ" | "Trung bình" | "Khó" | string;
  /** Các Part đề phủ (1–7), lấy từ blueprint hoặc tên đề */
  parts?: number[];
  /** Số lần chính người dùng đã làm đề này (từ practice-svc /attempts) */
  myAttempts?: number;
  /** Kết quả tốt nhất của người dùng, đã định dạng sẵn (vd "620 điểm", "8/10 câu") */
  bestResult?: string;
  /** Lượt nộp gần nhất của người dùng */
  lastAttempt?: LastAttempt | null;
  isNew?: boolean;
  isHot?: boolean;
  type?: string;
  /** Số câu thật theo Part ("P1"…"P7") */
  partCounts?: Record<string, number>;
};
