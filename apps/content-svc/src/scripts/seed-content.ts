/**
 * Nạp các đề mẫu từ file JSON nguồn (dauenglish, gắn nguồn `mock`) làm Full test kho đề (`pool = exam`).
 *
 *   npm run seed:content -- [--reset] [<json> [<mediaDir>] …]
 *
 * - Mặc định nạp mọi `data/final_<id>.json` (media ở `data/media/<id>/`); truyền đường dẫn để chỉ
 *   nạp một số file. Mỗi file = một Full test 200 câu, kho đề (đề đo).
 * - Nạp thêm, không xóa: file đã nạp (câu đầu tiên đã có trong DB theo source_ref) thì bỏ qua, nên
 *   chạy lại an toàn và giữ nguyên câu AI, dữ liệu người học. `--reset` mới xóa sạch ngân hàng + đề
 *   (giữ taxonomy, từ vựng, kho tri thức); khi đó chạy scripts/dev/reset-learner-data.sql trước.
 * - KHÔNG tạo đề luyện Part / Mini từ câu đề mẫu: câu đề đo không được lộ sang phần luyện
 *   (tests/question-pool.ts). Đề luyện và Mini dùng câu AI (kho luyện / kho đề) do admin sinh.
 * - Chuẩn hóa về quy ước nội dung (docs/chuan_de_toeic_lr.md §4b) ngay khi nạp: HTML → Markdown
 *   giới hạn, chỗ trống Part 6 → {{1}}…{{4}}, vị trí chèn câu Part 7 → [1]…[4], transcript Part 3
 *   theo dòng W:/M:/W2:/M2:, Part 7 tách thành documents[] theo loại văn bản, không lưu số câu.
 * - Tự gắn các dạng câu nhận ra chắc chắn từ câu chữ chuẩn của đề (graphic, hàm ý, chèn câu, NOT).
 *   Độ khó, chủ đề, dạng câu còn lại, giải thích và bản dịch thiếu: áp từ
 *   src/database/seeds/mock-labels.json (xem mock-labels.ts) để mọi máy có cùng dữ liệu mà không gọi
 *   lại LLM. Câu chưa có trong file nhãn: chạy ai-svc scripts/fill_bank_labels.py và
 *   scripts/fill_translations.py rồi npm run seed:export-labels.
 */
import { Client } from 'minio';
import * as fs from 'fs';
import * as path from 'path';
import { EntityManager } from 'typeorm';
import AppDataSource from '../../data-source';
import { Part } from '../modules/taxonomy/entities/part.entity';
import { QuestionType } from '../modules/taxonomy/entities/question-type.entity';
import { PassageType } from '../modules/taxonomy/entities/passage-type.entity';
import { QuestionFormat } from '../modules/taxonomy/entities/question-format.entity';
import { Exam } from '../modules/taxonomy/entities/exam.entity';
import { Test } from '../modules/tests/entities/test.entity';
import { Passage } from '../modules/questions/entities/passage.entity';
import { Question } from '../modules/questions/entities/question.entity';
import { Choice } from '../modules/questions/entities/choice.entity';
import { nextItemCode } from '../modules/questions/item-code';
import { applyMockLabels, explanationOf } from './mock-labels';
import {
  detectFormats,
  listSources,
  loadSource,
  sourceProblems,
  type MockSource,
  type SrcPassage,
  type SrcQuestion,
} from './mock-sources';

// ─── Cấu hình ────────────────────────────────────────────────
const args = process.argv.slice(2);
const RESET = args.includes('--reset');

/** `<json> [<mediaDir>] …` → danh sách nguồn; không truyền gì thì lấy mọi data/final_*.json */
function sourcesFromArgs(): MockSource[] {
  const paths = args
    .filter((a) => !a.startsWith('--'))
    .map((a) => path.resolve(a));
  if (!paths.length) return listSources();
  const out: MockSource[] = [];
  for (let i = 0; i < paths.length; i++) {
    const next = paths[i + 1];
    const media =
      next && fs.existsSync(next) && fs.statSync(next).isDirectory()
        ? next
        : undefined;
    out.push(loadSource(paths[i], media));
    if (media) i++;
  }
  return out;
}

const minioRaw = process.env.MINIO_ENDPOINT || 'localhost';
const minioUrl = minioRaw.startsWith('http') ? new URL(minioRaw) : null;
const MINIO_PORT = Number(minioUrl?.port || process.env.MINIO_PORT || 9000);
const BUCKET = 'toeic-media';
const minio = new Client({
  endPoint: minioUrl ? minioUrl.hostname : minioRaw,
  port: MINIO_PORT,
  useSSL: minioRaw.startsWith('https'),
  accessKey: process.env.MINIO_ACCESS_KEY || 'toeic',
  secretKey: process.env.MINIO_SECRET_KEY || 'toeic_pass',
});

/** Media đề `sourceId`: lưu theo thư mục riêng từng đề (tên file nguồn có thể trùng giữa các đề, vd "1.mp3") */
async function upload(
  sourceId: string,
  mediaDir: string,
  localPath?: string | null,
): Promise<string | null> {
  if (!localPath) return null;
  const file = path.join(mediaDir, path.basename(localPath));
  if (!fs.existsSync(file)) {
    console.warn(`  [cảnh báo] thiếu file media: ${file}`);
    return null;
  }
  const object = `tests/toeic_lr/${sourceId}/${path.basename(localPath)}`;
  await minio.fPutObject(BUCKET, object, file, {});
  return `http://localhost:${MINIO_PORT}/${BUCKET}/${object}`;
}

// ─── HTML → Markdown giới hạn ────────────────────────────────
const ENTITIES: Record<string, string> = {
  '&ndash;': '–',
  '&mdash;': '—',
  '&nbsp;': ' ',
  '&lt;': '<',
  '&gt;': '>',
  '&rsquo;': '’',
  '&lsquo;': '‘',
  '&ldquo;': '“',
  '&rdquo;': '”',
  '&pound;': '£',
  '&amp;': '&',
};
const decode = (s: string) => s.replace(/&[a-z]+;/g, (e) => ENTITIES[e] ?? e);

/** In đậm: dời khoảng trắng ra ngoài dấu ** để Markdown nhận đúng */
const bold = (inner: string) => {
  const m = inner.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
  return m[2] ? `${m[1]}**${m[2]}**${m[3]}` : inner;
};

function inline(html: string): string {
  return html
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, x) => bold(x))
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, x) => `*${x}*`)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '');
}

function tableToMd(html: string): string {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
    [...r[1].matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]>/gi)].map((c) => {
      const text = decode(inline(c[2])).replace(/\s+/g, ' ').trim();
      return /font-weight:\s*bold/i.test(c[1]) ? bold(text) : text;
    }),
  );
  if (!rows.length) return '';
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [
    line(rows[0]),
    line(rows[0].map(() => '---')),
    ...rows.slice(1).map(line),
  ].join('\n');
}

function htmlToMd(html: string): string {
  let s = html.replace(/\r/g, '');
  // Vị trí chèn câu Part 7: "– [1] –" → "[1]"
  s = s.replace(/(?:&ndash;|–)\s*\[(\d)\]\s*(?:&ndash;|–)/g, '[$1]');
  s = s.replace(
    /<table\b[\s\S]*?<\/table>/gi,
    (t) => `\n\n${tableToMd(t)}\n\n`,
  );
  s = s.replace(
    /<ul\b[^>]*>([\s\S]*?)<\/ul>/gi,
    (_, body: string) =>
      '\n\n' +
      [...body.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
        .map((li) => `- ${inline(li[1]).trim()}`)
        .join('\n') +
      '\n\n',
  );
  // Tiêu đề bài (một số đề dùng <h2>) → dòng in đậm riêng
  s = s.replace(
    /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi,
    (_, x: string) => `\n\n${bold(inline(x).replace(/\*\*/g, ''))}\n\n`,
  );
  s = s.replace(/<\/p>/gi, '\n\n').replace(/<p\b[^>]*>/gi, '');
  s = decode(inline(s));
  return s
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, '').replace(/^[ \t]+/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Bài nghe nguồn: phần tiếng Anh + <br> + bản dịch tiếng Việt. Chỉ lấy phần tiếng Anh. */
const englishPart = (html: string) =>
  html.split(/<\/p>\s*<br\s*\/?>\s*<p/i)[0] + '</p>';

/** Transcript Part 3: mỗi lượt nói một dòng "W: …"; M1/W1 → M/W. Trả kèm số người nói. */
function conversationTranscript(html: string) {
  const turns = [
    ...englishPart(html).matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi),
  ].map((m) => decode(inline(m[1])).replace(/\s+/g, ' ').trim());
  const speakers = new Set<string>();
  const lines = turns.filter(Boolean).map((t) => {
    const m = t.match(/^\*{0,2}([WM]\d?)\s*:\s*\*{0,2}\s*(.*)$/);
    if (!m) return t;
    const who = m[1].replace(/^([WM])1$/, '$1');
    speakers.add(who);
    return `${who}: ${m[2].replace(/^\*\*\s*/, '')}`;
  });
  return { transcript: lines.join('\n'), speakers: speakers.size };
}

const talkTranscript = (html: string) =>
  htmlToMd(englishPart(html)).replace(/\*\*/g, '');

/** "Questions 176-180 refer to the following pamphlet and e-mail." → ['pamphlet','email'] (đủ số văn bản) */
function documentTypes(
  title: string,
  count: number,
  types: PassageType[],
): string[] {
  const phrase = title.match(/refer to the following (.+?)\.?$/i)?.[1] ?? '';
  const byLabel = new Map(
    types
      .filter((t) => t.labelEn)
      .map((t) => [t.labelEn!.toLowerCase(), t.code]),
  );
  const items = phrase
    .split(/,\s*(?:and\s+)?|\s+and\s+/i)
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean)
    .map((w) => {
      if (byLabel.has(w)) return { code: byLabel.get(w)!, plural: false };
      const single = w.replace(/s$/, '');
      if (byLabel.has(single))
        return { code: byLabel.get(single)!, plural: true };
      throw new Error(`Chưa có loại văn bản cho "${w}" (${title})`);
    });
  // "e-mails" = nhiều văn bản cùng loại → nhân lên cho đủ số văn bản
  const out = items.map((i) => i.code);
  let k = items.findIndex((i) => i.plural);
  while (out.length < count && k >= 0) {
    out.splice(k, 0, items[k].code);
    k = items.findIndex((i, j) => i.plural && j > k);
    if (k < 0) k = items.findIndex((i) => i.plural);
  }
  return out.slice(0, count);
}

/**
 * Các văn bản của bài đọc Part 6/7. Nguồn ngăn văn bản bằng `<hr>`, hoặc (một số đề) bọc mỗi văn
 * bản trong một khung `<div style="border:…">` không có `<hr>`.
 */
function splitBlocks(html: string): string[] {
  const hasText = (b: string) => b.replace(/<[^>]+>/g, '').trim();
  const byRule = html.split(/<hr\s*\/?>/i).filter(hasText);
  if (byRule.length > 1) return byRule;
  const frames = html
    .split(/(?=<div\s+style="border:\s*1px solid)/i)
    .filter(hasText);
  // Phần trước khung đầu tiên chỉ là thẻ mở bao ngoài → không phải văn bản riêng
  return frames.length > 1 ? frames : byRule;
}

function readingDocuments(
  sp: SrcPassage,
  qs: SrcQuestion[],
  types: PassageType[],
) {
  const blocks = splitBlocks(sp.content);
  const docTypes = documentTypes(sp.title, blocks.length, types);
  // Chỗ trống Part 6 "____131____" → {{1}} theo thứ tự câu trong nhóm
  const blankIndex = new Map(qs.map((q, i) => [q.questionNo, i + 1]));
  return blocks.map((b, i) => ({
    type: docTypes[i] ?? docTypes[0],
    content: htmlToMd(
      b.replace(/_{2,}\s*(\d{3})\s*_{2,}/g, (m, no) =>
        blankIndex.has(Number(no)) ? `{{${blankIndex.get(Number(no))}}}` : m,
      ),
    ),
    // Nguồn chỉ có một bản dịch chung, không tách được theo văn bản → gán cho văn bản đầu
    translation: i === 0 ? sp.translation?.trim() || undefined : undefined,
  }));
}

const documentsFormat = (n: number) =>
  n >= 3 ? 'triple' : n === 2 ? 'double' : 'single';

// ─── Nạp ngân hàng ───────────────────────────────────────────
type Item = { partCode: string; questionIds: string[] };

async function importBank(em: EntityManager, source: MockSource) {
  const parts = source.data.parts;
  const up = (p?: string | null) => upload(source.id, source.mediaDir, p);
  const partMap = new Map(
    (await em.find(Part)).map((p) => [p.code, p] as const),
  );
  const types = await em.find(PassageType);
  const typeByCode = new Map(types.map((t) => [t.code, t]));
  const formats = new Map(
    (await em.find(QuestionFormat)).map((f) => [f.code, f]),
  );
  const single = await em.findOneByOrFail(QuestionType, { code: 'single' });
  const group = await em.findOneByOrFail(QuestionType, { code: 'group' });
  const sourceRef = `dauenglish:${source.id}`;
  // Theo số câu gốc để mã và thứ tự trong Full test đúng như đề nguồn
  const items: (Item & { no: number })[] = [];

  const saveQuestion = async (
    part: Part,
    q: SrcQuestion,
    opts: {
      passage?: Passage;
      order?: number;
      insertion?: boolean;
      keepAudio: boolean;
    },
  ) => {
    const question = em.create(Question, {
      part,
      passage: opts.passage ?? null,
      groupOrder: opts.order ?? null,
      questionType: opts.passage ? group : single,
      // Số câu không nằm trong nội dung: Part 1 "Câu 1" và Part 6 "Questions 131-134…" bỏ đi
      content:
        part.code === 'P1' || part.code === 'P6' ? '' : htmlToMd(q.content),
      translation: q.translation?.trim() || (null as any),
      audioUrl: opts.keepAudio
        ? ((await up(q.audioUrl)) ?? (null as any))
        : (null as any),
      imageUrl:
        part.code === 'P1'
          ? ((await up(q.imageUrl)) ?? (null as any))
          : (null as any),
      explanation: explanationOf(q) as any,
      reviewStatus: 'approved',
      source: 'mock',
      sourceRef: q.id,
      code: opts.passage ? null : await nextItemCode(em, part.code),
      questionFormats: detectFormats(part.code, q, !!opts.insertion)
        .map((f) => formats.get(f))
        .filter(Boolean) as QuestionFormat[],
    });
    await em.save(question);
    await em.save(
      q.choices.map((c) =>
        em.create(Choice, {
          question,
          label: c.label,
          content: htmlToMd(c.content),
          isCorrect: c.isCorrect,
        }),
      ),
    );
    return question.id;
  };

  for (const src of parts) {
    const part = partMap.get(src.partCode.replace('part_', 'P'))!;
    const listening = part.code === 'P3' || part.code === 'P4';
    let questionCount = 0;

    for (const q of [...(src.questions ?? [])].sort(
      (a, b) => a.questionNo - b.questionNo,
    )) {
      const id = await saveQuestion(part, q, { keepAudio: true });
      items.push({ partCode: part.code, questionIds: [id], no: q.questionNo });
      questionCount++;
    }

    const firstNo = (p: SrcPassage) =>
      Math.min(...p.questions.map((q) => q.questionNo));
    for (const sp of [...(src.passages ?? [])].sort(
      (a, b) => firstNo(a) - firstNo(b),
    )) {
      const qs = [...sp.questions].sort((a, b) => a.questionNo - b.questionNo);
      const passage = em.create(Passage, {
        part,
        source: 'mock',
        sourceRef,
        code: await nextItemCode(em, part.code),
        audioUrl: (await up(sp.audioUrl)) ?? (null as any),
        // Graphic Part 3/4: nguồn có khi chỉ gắn ảnh ở câu hỏi
        imageUrl:
          (await up(sp.imageUrl ?? qs.find((q) => q.imageUrl)?.imageUrl)) ??
          (null as any),
      });

      if (listening) {
        const { transcript, speakers } =
          part.code === 'P3'
            ? conversationTranscript(sp.content)
            : { transcript: talkTranscript(sp.content), speakers: 1 };
        passage.type =
          typeByCode.get(part.code === 'P3' ? 'conversation' : 'talk') ?? null;
        passage.transcript = transcript;
        passage.content = transcript;
        passage.speakerCount = speakers;
        passage.translation = sp.translation?.trim() || (null as any);
        passage.documents = null;
        passage.format = null;
      } else {
        const docs = readingDocuments(sp, qs, types);
        passage.documents = docs;
        passage.type =
          docs.length === 1 ? (typeByCode.get(docs[0].type) ?? null) : null;
        passage.content = docs.map((d) => d.content).join('\n\n---\n\n');
        passage.translation = sp.translation?.trim() || (null as any);
        passage.format = documentsFormat(docs.length);
      }
      await em.save(passage);

      // Part 6: câu chèn câu = câu có các phương án dài nhất (cả câu)
      const avgLen = (q: SrcQuestion) =>
        q.choices.reduce((s, c) => s + c.content.length, 0) / q.choices.length;
      const insertionNo =
        part.code === 'P6'
          ? [...qs].sort((a, b) => avgLen(b) - avgLen(a))[0].questionNo
          : -1;
      const ids: string[] = [];
      for (const [i, q] of qs.entries())
        ids.push(
          await saveQuestion(part, q, {
            passage,
            order: i + 1,
            insertion: q.questionNo === insertionNo,
            keepAudio: false,
          }),
        );
      items.push({
        partCode: part.code,
        questionIds: ids,
        no: qs[0].questionNo,
      });
      questionCount += ids.length;
    }
    console.log(`    ${part.code}: ${questionCount} câu`);
  }
  return items.sort((a, b) => a.no - b.no);
}

/**
 * File đã nạp bằng bản seed cũ: bộ đôi/ba nguồn đóng khung bị dồn thành 1 văn bản, tiêu đề <h2> dính
 * vào câu sau. Dựng lại văn bản từ nguồn và ghi đè khi chữ giống hệt bản đang lưu (chỉ khác định
 * dạng / cách tách), nên bài admin đã sửa nội dung không bị đụng tới. Giữ bản dịch đã có.
 */
async function repairDocuments(em: EntityManager, source: MockSource) {
  const types = await em.find(PassageType);
  const typeByCode = new Map(types.map((t) => [t.code, t]));
  const text = (s: string) => s.replace(/[\s*\-|]/g, '');
  let fixed = 0;
  for (const src of source.data.parts) {
    if (src.partCode !== 'part_6' && src.partCode !== 'part_7') continue;
    // Nguồn chưa đủ (seed:partial) có thể thiếu nội dung bài đọc
    for (const sp of (src.passages ?? []).filter((p) => p.content)) {
      const qs = [...sp.questions].sort((a, b) => a.questionNo - b.questionNo);
      const [row]: { id: string; documents: Passage['documents'] }[] =
        await em.query(
          `SELECT p.id, p.documents
           FROM content_svc.questions q JOIN content_svc.passages p ON p.id = q.passage_id
           WHERE q.source = 'mock' AND q.source_ref = $1 AND p.source = 'mock'`,
          [qs[0].id],
        );
      if (!row?.documents?.length) continue;
      const old = row.documents;
      const docs = readingDocuments(sp, qs, types).map((d, i) => ({
        ...d,
        translation: old[i]?.translation ?? d.translation,
      }));
      const joined = (ds: { content: string }[]) =>
        ds.map((d) => d.content).join('\n\n---\n\n');
      if (joined(docs) === joined(old) && docs.length === old.length) continue;
      if (text(joined(docs)) !== text(joined(old))) continue;
      await em.update(Passage, row.id, {
        documents: docs,
        type: docs.length === 1 ? (typeByCode.get(docs[0].type) ?? null) : null,
        content: joined(docs),
        format: documentsFormat(docs.length),
      });
      fixed++;
    }
  }
  if (fixed)
    console.log(
      `  🔧 Dựng lại văn bản cho ${fixed} bài đọc (tách bộ đôi/ba, tiêu đề)`,
    );
}

// ─── Full test ───────────────────────────────────────────────
/** Mỗi file nguồn = một Full test kho đề (đề đo), câu theo đúng thứ tự đề gốc */
async function createFullTest(em: EntityManager, title: string, items: Item[]) {
  const exam = await em.findOneByOrFail(Exam, { code: 'TOEIC' });
  const questionIds = items.flatMap((i) => i.questionIds);
  const test = await em.save(
    em.create(Test, {
      examId: exam.id,
      title,
      type: 'full_test',
      skill: 'mixed',
      status: 'published',
      totalQuestions: questionIds.length,
      durationMinutes: 120,
      blueprint: null,
    }),
  );
  await em.query(
    `INSERT INTO content_svc.test_questions (test_id, question_id, order_no)
     SELECT $1, id, ord FROM unnest($2::uuid[]) WITH ORDINALITY AS x(id, ord)`,
    [test.id, questionIds],
  );
  console.log(`  📝 ${title}: Full test ${questionIds.length} câu`);
  return questionIds;
}

// ─── Chạy ────────────────────────────────────────────────────
const BANK_TABLES = [
  'test_questions',
  'test_passages',
  'tests',
  'question_grammar_topics',
  'question_vocab_topics',
  'question_question_formats',
  'question_vocabulary',
  'question_revisions',
  'choices',
  'questions',
  'passages',
  'code_counters',
];

async function run() {
  const sources = sourcesFromArgs();
  if (!sources.length)
    throw new Error(
      'Không có file nguồn (data/final_*.json hoặc đường dẫn truyền vào)',
    );
  if (!(await minio.bucketExists(BUCKET))) {
    await minio.makeBucket(BUCKET, 'us-east-1');
    await minio.setBucketPolicy(
      BUCKET,
      JSON.stringify({
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: { AWS: ['*'] },
            Action: ['s3:GetObject'],
            Resource: [`arn:aws:s3:::${BUCKET}/*`],
          },
        ],
      }),
    );
  }

  await AppDataSource.initialize();
  try {
    await AppDataSource.transaction(async (em) => {
      if (RESET) {
        console.log('🧹 Xóa ngân hàng câu hỏi và đề thi cũ…');
        await em.query(
          `TRUNCATE ${BANK_TABLES.map((t) => `content_svc.${t}`).join(', ')} CASCADE`,
        );
      }
      const added: string[] = [];
      for (const source of sources) {
        const firstId = source.data.parts.flatMap((p) => [
          ...(p.questions ?? []),
          ...(p.passages ?? []).flatMap((x) => x.questions),
        ])[0]?.id;
        const [{ n }]: { n: number }[] = await em.query(
          `SELECT count(*)::int AS n FROM content_svc.questions
           WHERE source = 'mock' AND source_ref = $1`,
          [firstId],
        );
        if (n > 0) {
          console.log(`⏭️  ${source.title} (${source.id}): đã nạp, bỏ qua`);
          await repairDocuments(em, source);
          continue;
        }
        const problems = sourceProblems(source);
        if (problems.length) {
          console.warn(
            `⚠️  ${source.title} (${source.id}): file nguồn chưa đủ để làm Full test, bỏ qua — ${problems.join('; ')}`,
          );
          continue;
        }
        console.log(`📥 ${source.title} (${source.id})`);
        const items = await importBank(em, source);
        added.push(...(await createFullTest(em, source.title, items)));
      }
      if (!added.length) return;
      const labeled = await applyMockLabels(em, added);
      console.log(
        `🏷️  Áp nhãn / giải thích / bản dịch từ mock-labels.json cho ${labeled}/${added.length} câu mới` +
          (labeled < added.length
            ? ' → câu còn thiếu: chạy ai-svc scripts/fill_bank_labels.py, scripts/fill_translations.py rồi npm run seed:export-labels'
            : ''),
      );
    });
    console.log('✅ Xong.');
  } finally {
    await AppDataSource.destroy();
  }
}

run().catch((e) => {
  console.error('❌', e.message ?? e);
  process.exit(1);
});
