/** Ngôn ngữ của kho từ và thang cấp độ theo từng ngôn ngữ (TOEIC/IELTS: CEFR, HSK: 1–6, JLPT: N5–N1). */
export const VOCAB_LANGUAGES: { code: string; label: string; levels: string[]; levelName: string }[] = [
  { code: 'en', label: 'Tiếng Anh', levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], levelName: 'CEFR' },
  { code: 'zh', label: 'Tiếng Trung', levels: ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'], levelName: 'HSK' },
  { code: 'ja', label: 'Tiếng Nhật', levels: ['N5', 'N4', 'N3', 'N2', 'N1'], levelName: 'JLPT' },
];

export const languageOf = (code?: string | null) =>
  VOCAB_LANGUAGES.find((l) => l.code === code) ?? VOCAB_LANGUAGES[0];

export const languageLabel = (code?: string | null) =>
  VOCAB_LANGUAGES.find((l) => l.code === code)?.label ?? code ?? '';
