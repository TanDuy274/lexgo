export type MasteryLevel = "new" | "learning" | "reviewing" | "mastered";
/** known = "Tôi đã biết từ này" (chỉ thẻ mới; xem content-svc srs.ts) */
export type SrsQuality = "again" | "hard" | "good" | "easy" | "known";
export type StudyMode = "flashcard" | "quiz" | "typing";

export interface WordProgress {
  masteryLevel: MasteryLevel;
  intervalDays: number;
  nextReviewAt: string | null;
  correctCount: number;
  wrongCount: number;
}

/** Từ liên quan trên thẻ từ (họ từ / đồng nghĩa / trái nghĩa) */
export interface RelatedWord {
  word: string;
  partOfSpeech?: string | null;
  meaningVi?: string;
}

export interface VocabWord {
  id: string;
  word: string;
  pos: string;
  phonetic: string;
  /** Phiên âm IPA theo giọng: { us, uk }; rỗng thì chỉ có `phonetic` chung */
  phoneticVariants: Record<string, string>;
  meaning: string;
  meaningEn: string;
  example: string;
  /** Bản dịch câu ví dụ */
  exampleVi: string;
  family: RelatedWord[];
  synonyms: RelatedWord[];
  antonyms: RelatedWord[];
  collocations: { phrase: string; meaningVi?: string }[];
  audioUrl: string | null;
  /** Giọng đọc theo accent: { us, uk } (tiếng Anh) … ; audioUrl = giọng chính */
  audioVariants: Record<string, string>;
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
  /** Bộ từ của đề đo mà học viên chưa làm đề: khoá, chỉ hiện tên đề cần làm */
  locked: boolean;
  sourceTestId: string | null;
  sourceTestTitle: string | null;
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
