/**
 * Nhãn của ngân hàng mẫu (mock) lưu thành file trong repo để mọi máy nạp ra dữ liệu giống nhau
 * mà không phải gọi lại LLM (key free giới hạn lượt/ngày, và mỗi lần gọi ra nhãn khác nhau).
 *
 * - Khóa theo id câu trong file nguồn (`questions.source_ref`), nhãn ghi bằng **mã** (không dùng id DB).
 * - Chỉ lưu nhãn và giải thích do Lexgo tạo (AI + duyệt); giải thích có sẵn trong file nguồn không lưu
 *   lại (không đưa nội dung nguồn vào repo).
 *
 * Xuất: npm run seed:export-labels   (sau khi chạy ai-svc scripts/fill_bank_labels.py hoặc sửa tay)
 * Áp:   seed-content.ts tự gọi applyMockLabels sau khi nạp ngân hàng.
 */
import * as fs from 'fs';
import * as path from 'path';
import { EntityManager } from 'typeorm';

export const LABELS_PATH = path.join(
  __dirname,
  '../database/seeds/mock-labels.json',
);

type SrcQuestion = {
  explanation?: string;
  aiExplanation?: string | null;
  preferAiExplanation?: boolean;
};

/** Giải thích lấy từ file nguồn: ưu tiên giải thích gốc, thiếu thì lấy giải thích AI của nguồn */
export const explanationOf = (q: SrcQuestion) =>
  (q.preferAiExplanation && q.aiExplanation
    ? q.aiExplanation
    : q.explanation?.trim() || q.aiExplanation || ''
  ).trim() || null;

type LabelEntry = {
  difficulty: string | null;
  grammar: string[];
  vocab: string[];
  formats: string[];
  /** Chỉ có khi nguồn không có giải thích (giải thích do Lexgo tạo) */
  explanation?: string;
};
export type LabelsFile = {
  source: string;
  note: string;
  items: Record<string, LabelEntry>;
};

type Row = {
  source_ref: string;
  difficulty: string | null;
  explanation: string | null;
  grammar: string[] | null;
  vocab: string[] | null;
  formats: string[] | null;
};

/** Đọc nhãn hiện tại của các câu mock trong DB (theo mã). */
export async function readMockLabels(
  em: EntityManager,
  sourceExplanations: Map<string, string | null>,
): Promise<Record<string, LabelEntry>> {
  const rows: Row[] = await em.query(`
    SELECT q.source_ref, q.difficulty, q.explanation,
      (SELECT array_agg(g.code ORDER BY g.code) FROM content_svc.question_grammar_topics x
         JOIN content_svc.grammar_topics g ON g.id = x.topic_id WHERE x.question_id = q.id) AS grammar,
      (SELECT array_agg(v.code ORDER BY v.code) FROM content_svc.question_vocab_topics x
         JOIN content_svc.vocab_topics v ON v.id = x.topic_id WHERE x.question_id = q.id) AS vocab,
      (SELECT array_agg(f.code ORDER BY f.code) FROM content_svc.question_question_formats x
         JOIN content_svc.question_formats f ON f.id = x.format_id WHERE x.question_id = q.id) AS formats
    FROM content_svc.questions q
    WHERE q.source = 'mock' AND q.deleted_at IS NULL AND q.source_ref IS NOT NULL
    ORDER BY q.source_ref`);
  const items: Record<string, LabelEntry> = {};
  for (const r of rows) {
    const entry: LabelEntry = {
      difficulty: r.difficulty,
      grammar: r.grammar ?? [],
      vocab: r.vocab ?? [],
      formats: r.formats ?? [],
    };
    const fromSource = sourceExplanations.get(r.source_ref);
    if (r.explanation?.trim() && !fromSource) entry.explanation = r.explanation;
    items[r.source_ref] = entry;
  }
  return items;
}

/** Áp nhãn từ file vào các câu mock vừa nạp (khớp theo source_ref). Trả số câu đã áp. */
export async function applyMockLabels(em: EntityManager): Promise<number> {
  if (!fs.existsSync(LABELS_PATH)) return 0;
  const file = JSON.parse(fs.readFileSync(LABELS_PATH, 'utf-8')) as LabelsFile;
  const ids = async (table: string) =>
    new Map<string, number>(
      (
        (await em.query(
          `SELECT id, code FROM content_svc.${table}`,
        )) as { id: number; code: string }[]
      ).map((r) => [r.code, r.id]),
    );
  const grammar = await ids('grammar_topics');
  const vocab = await ids('vocab_topics');
  const formats = await ids('question_formats');
  const questions: { id: string; source_ref: string }[] = await em.query(
    `SELECT id, source_ref FROM content_svc.questions WHERE source = 'mock' AND source_ref IS NOT NULL`,
  );

  let applied = 0;
  for (const q of questions) {
    const l = file.items[q.source_ref];
    if (!l) continue;
    await em.query(
      `UPDATE content_svc.questions
       SET difficulty = $2, explanation = COALESCE(NULLIF(explanation, ''), $3)
       WHERE id = $1`,
      [q.id, l.difficulty, l.explanation ?? null],
    );
    const link = async (table: string, col: string, codes: string[], map: Map<string, number>) => {
      await em.query(`DELETE FROM content_svc.${table} WHERE question_id = $1`, [q.id]);
      const values = codes.map((c) => map.get(c)).filter((v): v is number => v !== undefined);
      if (values.length)
        await em.query(
          `INSERT INTO content_svc.${table} (question_id, ${col})
           SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING`,
          [q.id, values],
        );
    };
    await link('question_grammar_topics', 'topic_id', l.grammar, grammar);
    await link('question_vocab_topics', 'topic_id', l.vocab, vocab);
    await link('question_question_formats', 'format_id', l.formats, formats);
    applied++;
  }
  return applied;
}
