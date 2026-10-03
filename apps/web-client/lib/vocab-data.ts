export type MasteryLevel = "new" | "learning" | "reviewing" | "mastered";
export type SrsQuality = "again" | "hard" | "good" | "easy";
export type StudyMode = "flashcard" | "quiz" | "typing";

export interface WordProgress {
  masteryLevel: MasteryLevel;
  intervalDays: number;
  nextReviewAt: string | null;
  correctCount: number;
  wrongCount: number;
}

export interface VocabWord {
  id: string;
  word: string;
  pos: string;
  phonetic: string;
  meaning: string;
  meaningEn: string;
  example: string;
  audioUrl: string | null;
  difficulty: string | null;
  topic: string | null;
  /** Từ cá nhân (lưu nhanh khi xem lại bài): chỉ mình thấy, sửa được nghĩa / ví dụ */
  isPersonal: boolean;
  progress: WordProgress | null;
  /** Nhãn thời gian lần ôn kế cho từng nút chấm (chỉ có trong phiên học) */
  previews?: Record<SrsQuality, string>;
}

export interface VocabDeck {
  id: string;
  title: string;
  description: string;
  color: string;
  /** null = bộ của hệ thống */
  createdBy: string | null;
  wordCount: number;
  learnedCount: number;
  masteredCount: number;
  dueCount: number;
}

export interface VocabDeckDetail extends VocabDeck {
  topic: string;
  canManage: boolean;
  words: VocabWord[];
}

export interface StudySession {
  totalWords: number;
  dueCount: number;
  newCount: number;
  cards: VocabWord[];
}

export interface VocabStats {
  total: number;
  mastered: number;
  reviewing: number;
  learning: number;
  dueCount: number;
  reviewedToday: number;
}

export const NOTEBOOK_DECK_NAME = "Sổ tay lưu trữ";

export const MASTERY_LABELS: Record<MasteryLevel, string> = {
  new: "Chưa học",
  learning: "Đang học",
  reviewing: "Đang ôn",
  mastered: "Đã thuộc",
};
