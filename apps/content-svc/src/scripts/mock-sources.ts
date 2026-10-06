/**
 * Các file đề mẫu (dauenglish) trong thư mục `data/` ở gốc repo (gitignore): mỗi file
 * `final_<id>.json` + thư mục media `media/<id>/` là một Full test 200 câu.
 */
import * as fs from 'fs';
import * as path from 'path';
import { explanationOf, type SourceTexts } from './mock-labels';
import { part2Format } from '../modules/questions/listening-formats';

export const DATA_DIR = path.join(__dirname, '../../../../data');

/** Tên đề hiển thị cho học viên: file nguồn không mang tên Lexgo thì đặt lại (không dùng tên bên thứ ba) */
const TITLE_OVERRIDES: Record<string, string> = {
  test_1: 'Lexgo Test 4',
};

export type SrcChoice = { label: string; content: string; isCorrect: boolean };
export type SrcQuestion = {
  id: string;
  questionNo: number;
  content: string;
  translation?: string;
  audioUrl?: string | null;
  imageUrl?: string | null;
  explanation?: string;
  aiExplanation?: string | null;
  preferAiExplanation?: boolean;
  choices: SrcChoice[];
};
export type SrcPassage = {
  title: string;
  content: string;
  translation?: string;
  audioUrl?: string | null;
  imageUrl?: string | null;
  questions: SrcQuestion[];
};
export type SrcPart = {
  partCode: string;
  questions?: SrcQuestion[];
  passages?: SrcPassage[];
};
export type SrcFile = { testTitle: string; testType: string; parts: SrcPart[] };

export type MockSource = {
  /** id nguồn, vd "b7f26702-…" hoặc "test_1" */
  id: string;
  jsonPath: string;
  mediaDir: string;
  title: string;
  data: SrcFile;
};

export function loadSource(jsonPath: string, mediaDir?: string): MockSource {
  const id = path
    .basename(jsonPath)
    .replace(/^final_/, '')
    .replace(/\.json$/, '');
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as SrcFile;
  // Nguồn không có id câu: dùng "<id nguồn>:<số câu>" làm khóa ổn định (source_ref, file nhãn)
  for (const q of allQuestions(data)) q.id ||= `${id}:${q.questionNo}`;
  return {
    id,
    jsonPath,
    mediaDir: mediaDir ?? path.join(path.dirname(jsonPath), 'media', id),
    title: TITLE_OVERRIDES[id] ?? data.testTitle,
    data,
  };
}

/** Mọi file `data/final_*.json`, xếp theo tên đề (Lexgo Test 1, 2, …) */
export function listSources(dir = DATA_DIR): MockSource[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^final_.+\.json$/.test(f))
    .map((f) => loadSource(path.join(dir, f)))
    .sort((a, b) => a.title.localeCompare(b.title, 'vi', { numeric: true }));
}

/**
 * Lý do file nguồn chưa nạp được làm Full test (rỗng = dùng được): thiếu văn bản / transcript tiếng
 * Anh của đoạn, không đủ 200 câu. Nguồn thiếu thì dùng seed-partial.ts (chỉ các Part đủ dữ liệu).
 */
export function sourceProblems(src: MockSource): string[] {
  const out: string[] = [];
  const qs = allQuestions(src.data);
  for (const p of src.data.parts) {
    const empty = (p.passages ?? []).filter((x) => !x.content?.trim()).length;
    if (empty)
      out.push(
        `${p.partCode}: ${empty} đoạn không có văn bản / transcript tiếng Anh`,
      );
  }
  if (qs.length !== 200) out.push(`có ${qs.length} câu (Full test cần 200)`);
  return out;
}

export const allQuestions = (src: SrcFile) =>
  src.parts.flatMap((p) => [
    ...(p.questions ?? []),
    ...(p.passages ?? []).flatMap((x) => x.questions),
  ]);

/** Giải thích / bản dịch đã có trong các file nguồn (để không xuất lại vào repo) */
export function sourceTexts(sources: MockSource[]): SourceTexts {
  const out: SourceTexts = {
    explanations: new Map(),
    translations: new Map(),
    passageTranslations: new Map(),
    passageHasText: new Map(),
    choicesFromSource: new Set(),
  };
  for (const s of sources)
    for (const p of s.data.parts) {
      for (const q of allQuestions({ ...s.data, parts: [p] })) {
        // Nguồn kiểu đề Đậu để bản dịch / giải thích trong phần giải thích ("DỊCH NGHĨA:",
        // "GIẢI THÍCH:", seed-partial.ts tách ra) → cũng là nội dung nguồn, không xuất lại
        const ex = q.explanation ?? '';
        const dich = /^DỊCH NGHĨA:\s*$/m.test(ex);
        // Nguồn có DỊCH NGHĨA nhưng không có GIẢI THÍCH (Part 1/2 đề Đậu): không có giải thích gốc
        out.explanations.set(
          q.id,
          /^GIẢI THÍCH:\s*$/m.test(ex) ? ex : dich ? null : explanationOf(q),
        );
        // DỊCH NGHĨA là bản dịch câu hỏi chỉ ở Part 2/5; Part 3/4 là bản dịch hội thoại của cả nhóm
        const ownTr =
          dich && (p.partCode === 'part_2' || p.partCode === 'part_5');
        out.translations.set(
          q.id,
          q.translation?.trim() || (ownTr ? ex : null),
        );
        if (dich && /^\([A-D]\)\s/m.test(ex)) out.choicesFromSource.add(q.id);
      }
      for (const ps of p.passages ?? []) {
        const first = [...ps.questions].sort(
          (a, b) => a.questionNo - b.questionNo,
        )[0];
        if (first) {
          const dich = /^DỊCH NGHĨA:\s*$/m.test(first.explanation ?? '');
          out.passageTranslations.set(
            first.id,
            ps.translation?.trim() || (dich ? first.explanation! : null),
          );
          out.passageHasText.set(first.id, !!ps.content?.trim());
        }
      }
    }
  return out;
}

/** Dạng câu nhận ra chắc chắn từ câu chữ chuẩn của đề TOEIC */
export function detectFormats(
  part: string,
  q: SrcQuestion,
  isInsertion: boolean,
): string[] {
  const c = q.content;
  if (part === 'P2') return [part2Format(c)];
  const out: string[] = [];
  if (/^Look at the graphic/i.test(c)) out.push('graphic');
  // Câu hàm ý luôn trích nguyên lời nói: …mean / imply when she says, "…" · Why does he say, "…"
  if (/\b(?:says?|writes?),\s*["“]/i.test(c)) out.push('implied-meaning');
  if (/\bNOT\b/.test(c)) out.push('not-true');
  // Part 6: câu chèn câu nhận theo phương án (cả câu); Part 7: theo câu hỏi "positions marked"
  if (isInsertion || (part === 'P7' && /positions marked \[1\]/i.test(c)))
    out.push('sentence-insertion');
  return out;
}
