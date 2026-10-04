/**
 * Ngôn ngữ của kho từ (cùng danh sách với content-svc LEVELS_BY_LANGUAGE): thang cấp độ, kiểu phiên âm.
 * TOEIC / IELTS: CEFR + IPA; HSK: HSK 1–6 + pinyin; JLPT: N5–N1 + kana.
 */
export type VocabLanguage = {
  code: string;
  label: string;
  levels: string[];
  levelName: string;
  pronName: string;
  pronPlaceholder: string;
  wordPlaceholder: string;
};

export const VOCAB_LANGUAGES: VocabLanguage[] = [
  {
    code: 'en',
    label: 'Tiếng Anh',
    levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
    levelName: 'CEFR',
    pronName: 'IPA',
    pronPlaceholder: 'VD: /əˈkʌm.plɪʃ/',
    wordPlaceholder: 'VD: accomplish',
  },
  {
    code: 'zh',
    label: 'Tiếng Trung',
    levels: ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'],
    levelName: 'HSK',
    pronName: 'Pinyin',
    pronPlaceholder: 'VD: wánchéng',
    wordPlaceholder: 'VD: 完成',
  },
  {
    code: 'ja',
    label: 'Tiếng Nhật',
    levels: ['N5', 'N4', 'N3', 'N2', 'N1'],
    levelName: 'JLPT',
    pronName: 'Kana',
    pronPlaceholder: 'VD: かんせい',
    wordPlaceholder: 'VD: 完成',
  },
];

export const languageOf = (code?: string | null) =>
  VOCAB_LANGUAGES.find((l) => l.code === code) ?? VOCAB_LANGUAGES[0];

export const languageLabel = (code?: string | null) =>
  VOCAB_LANGUAGES.find((l) => l.code === code)?.label ?? code ?? '';

/** Mức giữa của thang (giống content-svc defaultLevel) */
export const defaultLevel = (code?: string | null) => {
  const levels = languageOf(code).levels;
  return levels[Math.floor((levels.length - 1) / 2)];
};

export const ALL_LEVELS = VOCAB_LANGUAGES.flatMap((l) => l.levels);
