/**
 * Nhãn của ngân hàng mẫu (mock) lưu thành file trong repo để mọi máy nạp ra dữ liệu giống nhau
 * mà không phải gọi lại LLM (key free giới hạn lượt/ngày, và mỗi lần gọi ra nhãn khác nhau).
 *
 * - Khóa theo id câu trong file nguồn (`questions.source_ref`), nhãn ghi bằng **mã** (không dùng id DB).
 * - Chỉ lưu nhãn, giải thích và bản dịch do Lexgo tạo (AI + duyệt); giải thích / bản dịch có sẵn trong
 *   file nguồn không lưu lại (không đưa nội dung nguồn vào repo).
 * - Bản dịch đoạn văn (passage) và transcript bài nghe chép từ audio (nguồn chỉ có audio) khóa theo id
 *   câu đầu tiên của nhóm trong file nguồn.
 *
 * Xuất: npm run seed:export-labels   (sau khi chạy ai-svc scripts/fill_bank_labels.py,
 *       scripts/fill_translations.py hoặc sửa tay)
 * Áp:   seed-content.ts tự gọi applyMockLabels sau khi nạp ngân hàng.
 */
import * as fs from 'fs';
import * as path from 'path';
import { part2FormatCodes } from '../modules/questions/listening-formats';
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
  /** Chỉ có khi nguồn không có bản dịch lời câu hỏi */
  translation?: string;
  /** Bản dịch phương án theo nhãn (nguồn không có bản dịch phương án) */
  choices?: Record<string, string>;
};
export type LabelsFile = {
  /** Các file nguồn đã gắn nhãn (`dauenglish:<id>`) */
  sources?: string[];
  /** File cũ chỉ một nguồn */
  source?: string;
  note: string;
  items: Record<string, LabelEntry>;
  /** Bản dịch đoạn văn do Lexgo tạo, khóa theo id câu đầu nhóm trong file nguồn */
  passages?: Record<string, string>;
  /** Transcript bài nghe Part 3/4 Lexgo chép từ audio (nguồn không có transcript), cùng khóa */
  transcripts?: Record<string, string>;
};

/** Phần nguồn đã có sẵn (không xuất lại vào repo) */
export type SourceTexts = {
  explanations: Map<string, string | null>;
  translations: Map<string, string | null>;
  passageTranslations: Map<string, string | null>;
  /** Đoạn trong nguồn có văn bản / transcript tiếng Anh không (khóa id câu đầu nhóm) */
  passageHasText: Map<string, boolean>;
  /** Câu mà nguồn đã có bản dịch phương án (đề Đậu: dòng "(A) …" trong DỊCH NGHĨA) */
  choicesFromSource: Set<string>;
};

type Row = {
  source_ref: string;
  difficulty: string | null;
  explanation: string | null;
  translation: string | null;
  grammar: string[] | null;
  vocab: string[] | null;
  formats: string[] | null;
  choices: Record<string, string> | null;
};

/** Đọc nhãn hiện tại của các câu mock trong DB (theo mã). */
export async function readMockLabels(
  em: EntityManager,
  src: SourceTexts,
): Promise<Pick<LabelsFile, 'items' | 'passages' | 'transcripts'>> {
  const rows: Row[] = await em.query(`
    SELECT q.source_ref, q.difficulty, q.explanation, q.translation,
      (SELECT array_agg(g.code ORDER BY g.code) FROM content_svc.question_grammar_topics x
         JOIN content_svc.grammar_topics g ON g.id = x.topic_id WHERE x.question_id = q.id) AS grammar,
      (SELECT array_agg(v.code ORDER BY v.code) FROM content_svc.question_vocab_topics x
         JOIN content_svc.vocab_topics v ON v.id = x.topic_id WHERE x.question_id = q.id) AS vocab,
      (SELECT array_agg(f.code ORDER BY f.code) FROM content_svc.question_question_formats x
         JOIN content_svc.question_formats f ON f.id = x.format_id WHERE x.question_id = q.id) AS formats,
      (SELECT jsonb_object_agg(c.label, c.translation) FROM content_svc.choices c
         WHERE c.question_id = q.id AND COALESCE(c.translation, '') <> '') AS choices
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
    if (r.explanation?.trim() && !src.explanations.get(r.source_ref))
      entry.explanation = r.explanation;
    if (r.translation?.trim() && !src.translations.get(r.source_ref))
      entry.translation = r.translation;
    // Bản dịch phương án do Lexgo tạo (nguồn không có, trừ câu đề Đậu có dòng "(A) …")
    if (
      r.choices &&
      Object.keys(r.choices).length &&
      !src.choicesFromSource.has(r.source_ref)
    )
      entry.choices = r.choices;
    items[r.source_ref] = entry;
  }

  const passageRows: {
    source_ref: string;
    translation: string | null;
    transcript: string | null;
  }[] = await em.query(`
      SELECT q.source_ref, p.translation, p.transcript
      FROM content_svc.passages p
      JOIN content_svc.questions q ON q.passage_id = p.id AND q.group_order = 1
      WHERE p.source = 'mock' AND p.deleted_at IS NULL
      ORDER BY q.source_ref`);
  const passages: Record<string, string> = {};
  const transcripts: Record<string, string> = {};
  for (const r of passageRows) {
    if (r.translation?.trim() && !src.passageTranslations.get(r.source_ref))
      passages[r.source_ref] = r.translation;
    if (r.transcript?.trim() && src.passageHasText.get(r.source_ref) === false)
      transcripts[r.source_ref] = r.transcript;
  }
  return { items, passages, transcripts };
}

/**
 * Áp nhãn, giải thích và bản dịch từ file vào các câu mock (khớp theo source_ref). `onlyIds`: chỉ áp
 * cho các câu vừa nạp (không đụng câu cũ đã có nhãn trong DB). Giải thích / bản dịch chỉ điền chỗ
 * trống. Trả số câu đã áp.
 */
export async function applyMockLabels(
  em: EntityManager,
  onlyIds?: string[],
): Promise<number> {
  if (!fs.existsSync(LABELS_PATH)) return 0;
  const file = JSON.parse(fs.readFileSync(LABELS_PATH, 'utf-8')) as LabelsFile;
  const ids = async (table: string) =>
    new Map<string, number>(
      (await em.query(`SELECT id, code FROM content_svc.${table}`)).map((r) => [
        r.code,
        r.id,
      ]),
    );
  const grammar = await ids('grammar_topics');
  const vocab = await ids('vocab_topics');
  const formats = await ids('question_formats');
  const questions: {
    id: string;
    source_ref: string;
    passage_id: string | null;
    group_order: number | null;
    part_code: string | null;
    content: string;
  }[] = await em.query(
    `SELECT q.id, q.source_ref, q.passage_id, q.group_order, p.code AS part_code, q.content
       FROM content_svc.questions q LEFT JOIN content_svc.parts p ON p.id = q.part_id
     WHERE q.source = 'mock' AND q.source_ref IS NOT NULL
       ${onlyIds ? 'AND q.id = ANY($1)' : ''}`,
    onlyIds ? [onlyIds] : [],
  );

  let applied = 0;
  for (const q of questions) {
    const transcript = file.transcripts?.[q.source_ref];
    if (transcript && q.passage_id && q.group_order === 1)
      await em.query(
        `UPDATE content_svc.passages SET transcript = $2, content = $2,
           speaker_count = COALESCE(speaker_count, $3)
         WHERE id = $1 AND COALESCE(transcript, '') = ''`,
        [
          q.passage_id,
          transcript,
          new Set(transcript.match(/^[WM]\d?(?=\s*:)/gm) ?? []).size || 1,
        ],
      );
    const passageTr = file.passages?.[q.source_ref];
    if (passageTr && q.passage_id && q.group_order === 1)
      await em.query(
        `UPDATE content_svc.passages SET translation = $2,
           documents = CASE
             WHEN jsonb_typeof(documents) = 'array' AND jsonb_array_length(documents) > 0
                  AND COALESCE(documents->0->>'translation', '') = ''
             THEN jsonb_set(documents, '{0,translation}', to_jsonb($2::text))
             ELSE documents END
         WHERE id = $1 AND COALESCE(translation, '') = ''`,
        [q.passage_id, passageTr],
      );

    const l = file.items[q.source_ref];
    if (!l) continue;
    await em.query(
      `UPDATE content_svc.questions
       SET difficulty = $2, explanation = COALESCE(NULLIF(explanation, ''), $3),
           translation = COALESCE(NULLIF(translation, ''), $4)
       WHERE id = $1`,
      [q.id, l.difficulty, l.explanation ?? null, l.translation ?? null],
    );
    for (const [label, tr] of Object.entries(l.choices ?? {}))
      await em.query(
        `UPDATE content_svc.choices SET translation = $3
         WHERE question_id = $1 AND label = $2 AND COALESCE(translation, '') = ''`,
        [q.id, label, tr],
      );
    const link = async (
      table: string,
      col: string,
      codes: string[],
      map: Map<string, number>,
    ) => {
      await em.query(
        `DELETE FROM content_svc.${table} WHERE question_id = $1`,
        [q.id],
      );
      const values = codes
        .map((c) => map.get(c))
        .filter((v): v is number => v !== undefined);
      if (values.length)
        await em.query(
          `INSERT INTO content_svc.${table} (question_id, ${col})
           SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING`,
          [q.id, values],
        );
    };
    await link('question_grammar_topics', 'topic_id', l.grammar, grammar);
    await link('question_vocab_topics', 'topic_id', l.vocab, vocab);
    await link(
      'question_question_formats',
      'format_id',
      // Part 2: file nhãn cũ chưa có dạng câu Part 2 → gắn theo câu chữ như lúc seed
      q.part_code === 'P2' ? part2FormatCodes(q.content, l.formats) : l.formats,
      formats,
    );
    applied++;
  }
  return applied;
}
