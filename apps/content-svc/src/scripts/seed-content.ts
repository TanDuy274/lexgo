/**
 * Nạp ngân hàng câu hỏi mẫu + bộ đề chuẩn từ file JSON nguồn (dauenglish, gắn nguồn `mock`).
 *
 *   npm run seed:content -- [--reset] [<json> <mediaDir>]
 *
 * - Chuẩn hóa về quy ước nội dung (docs/chuan_de_toeic_lr.md §4b) ngay khi nạp: HTML → Markdown
 *   giới hạn, chỗ trống Part 6 → {{1}}…{{4}}, vị trí chèn câu Part 7 → [1]…[4], transcript Part 3
 *   theo dòng W:/M:/W2:/M2:, Part 7 tách thành documents[] theo loại văn bản, không lưu số câu.
 * - Tự gắn các dạng câu nhận ra chắc chắn từ câu chữ chuẩn của đề (graphic, hàm ý, chèn câu, NOT).
 *   Độ khó, chủ đề, dạng câu còn lại và giải thích thiếu: áp từ src/database/seeds/mock-labels.json
 *   (xem mock-labels.ts) để mọi máy có cùng nhãn mà không gọi lại LLM.
 * - Tạo bộ đề chuẩn: 1 Full test, 7 đề luyện Part, 3 Mini test (mixed / listening / reading).
 * - `--reset` xóa sạch ngân hàng + đề (giữ taxonomy, từ vựng, kho tri thức) trước khi nạp.
 *   Dữ liệu người học trỏ tới id câu cũ → chạy scripts/dev/reset-learner-data.sql trước.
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

// ─── Cấu hình ────────────────────────────────────────────────
const args = process.argv.slice(2);
const RESET = args.includes('--reset');
const paths = args.filter((a) => !a.startsWith('--'));
const SOURCE_ID = 'b7f26702-bd44-489f-987e-e6f093b69895';
const JSON_PATH = path.resolve(
  paths[0] ?? path.join(__dirname, `../../../../data/final_${SOURCE_ID}.json`),
);
const MEDIA_DIR = path.resolve(
  paths[1] ?? path.join(__dirname, `../../../../data/media/${SOURCE_ID}`),
);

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

async function upload(localPath?: string | null): Promise<string | null> {
  if (!localPath) return null;
  const file = path.join(MEDIA_DIR, path.basename(localPath));
  if (!fs.existsSync(file)) {
    console.warn(`  [cảnh báo] thiếu file media: ${file}`);
    return null;
  }
  const object = `tests/toeic_lr/${path.basename(localPath)}`;
  await minio.fPutObject(BUCKET, object, file, {});
  return `http://localhost:${MINIO_PORT}/${BUCKET}/${object}`;
}

// ─── Kiểu dữ liệu nguồn ──────────────────────────────────────
type SrcChoice = { label: string; content: string; isCorrect: boolean };
type SrcQuestion = {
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
type SrcPassage = {
  title: string;
  content: string;
  translation?: string;
  audioUrl?: string | null;
  imageUrl?: string | null;
  questions: SrcQuestion[];
};
type SrcPart = {
  partCode: string;
  questions?: SrcQuestion[];
  passages?: SrcPassage[];
};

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
const decode = (s: string) =>
  s.replace(/&[a-z]+;/g, (e) => ENTITIES[e] ?? e);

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

/** Dạng câu nhận ra chắc chắn từ câu chữ chuẩn của đề TOEIC */
function detectFormats(
  part: string,
  q: SrcQuestion,
  isInsertion: boolean,
): string[] {
  const c = q.content;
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

// ─── Nạp ngân hàng ───────────────────────────────────────────
type Item = { partCode: string; questionIds: string[] };

async function importBank(em: EntityManager, parts: SrcPart[]) {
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
  const sourceRef = `dauenglish:${SOURCE_ID}`;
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
        ? ((await upload(q.audioUrl)) ?? (null as any))
        : (null as any),
      imageUrl:
        part.code === 'P1'
          ? ((await upload(q.imageUrl)) ?? (null as any))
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
        audioUrl: (await upload(sp.audioUrl)) ?? (null as any),
        // Graphic Part 3/4: nguồn có khi chỉ gắn ảnh ở câu hỏi
        imageUrl:
          (await upload(
            sp.imageUrl ?? qs.find((q) => q.imageUrl)?.imageUrl,
          )) ?? (null as any),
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
        const blocks = sp.content
          .split(/<hr\s*\/?>/i)
          .filter((b) => b.replace(/<[^>]+>/g, '').trim());
        const docTypes = documentTypes(sp.title, blocks.length, types);
        // Chỗ trống Part 6 "____131____" → {{1}} theo thứ tự câu trong nhóm
        const blankIndex = new Map(qs.map((q, i) => [q.questionNo, i + 1]));
        const docs = blocks.map((b, i) => ({
          type: docTypes[i] ?? docTypes[0],
          content: htmlToMd(
            b.replace(
              /_{2,}\s*(\d{3})\s*_{2,}/g,
              (m, no) =>
                blankIndex.has(Number(no))
                  ? `{{${blankIndex.get(Number(no))}}}`
                  : m,
            ),
          ),
          // Nguồn chỉ có một bản dịch chung, không tách được theo văn bản → gán cho văn bản đầu
          translation: i === 0 ? sp.translation?.trim() || undefined : undefined,
        }));
        passage.documents = docs;
        passage.type =
          docs.length === 1 ? (typeByCode.get(docs[0].type) ?? null) : null;
        passage.content = docs.map((d) => d.content).join('\n\n---\n\n');
        passage.translation = sp.translation?.trim() || (null as any);
        passage.format =
          docs.length >= 3 ? 'triple' : docs.length === 2 ? 'double' : 'single';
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
      items.push({ partCode: part.code, questionIds: ids, no: qs[0].questionNo });
      questionCount += ids.length;
    }
    console.log(`  ${part.code}: ${questionCount} câu`);
  }
  return items.sort((a, b) => a.no - b.no);
}

// ─── Bộ đề chuẩn ─────────────────────────────────────────────
const PART_TITLES: Record<string, string> = {
  P1: 'Luyện Part 1 · Mô tả tranh',
  P2: 'Luyện Part 2 · Hỏi – đáp',
  P3: 'Luyện Part 3 · Hội thoại',
  P4: 'Luyện Part 4 · Bài nói ngắn',
  P5: 'Luyện Part 5 · Hoàn thành câu',
  P6: 'Luyện Part 6 · Hoàn thành đoạn văn',
  P7: 'Luyện Part 7 · Đọc hiểu',
};
const LISTENING = ['P1', 'P2', 'P3', 'P4'];
/** Cùng quy tắc test-rules.ts: 30 giây / câu nghe, 45 giây / câu đọc */
const minutes = (items: Item[]) =>
  Math.max(
    1,
    Math.ceil(
      items.reduce(
        (s, it) =>
          s + it.questionIds.length * (LISTENING.includes(it.partCode) ? 30 : 45),
        0,
      ) / 60,
    ),
  );

/** Chọn n mục rải đều trong Part (lệch `offset`) để các Mini test không trùng hệt nhau */
function spread(items: Item[], partCode: string, n: number, offset = 0) {
  const pool = items.filter((i) => i.partCode === partCode);
  const step = pool.length / n;
  return Array.from(
    { length: Math.min(n, pool.length) },
    (_, i) => pool[Math.floor(i * step + offset * step * 0.5) % pool.length],
  );
}

async function createTest(
  em: EntityManager,
  examId: number,
  t: {
    title: string;
    type: string;
    skill: string;
    items: Item[];
    blueprint: Test['blueprint'];
  },
) {
  const questionIds = t.items.flatMap((i) => i.questionIds);
  const test = await em.save(
    em.create(Test, {
      examId,
      title: t.title,
      type: t.type,
      skill: t.skill,
      status: 'published',
      totalQuestions: questionIds.length,
      durationMinutes: t.type === 'full_test' ? 120 : minutes(t.items),
      blueprint: t.blueprint,
    }),
  );
  await em.query(
    `INSERT INTO content_svc.test_questions (test_id, question_id, order_no)
     SELECT $1, id, ord FROM unnest($2::uuid[]) WITH ORDINALITY AS x(id, ord)`,
    [test.id, questionIds],
  );
  console.log(`  ${t.title}: ${questionIds.length} câu`);
}

async function createTests(em: EntityManager, items: Item[]) {
  const exam = await em.findOneByOrFail(Exam, { code: 'TOEIC' });
  await createTest(em, exam.id, {
    title: 'Lexgo Test 1',
    type: 'full_test',
    skill: 'mixed',
    items,
    blueprint: null,
  });
  for (const code of Object.keys(PART_TITLES)) {
    const own = items.filter((i) => i.partCode === code);
    const grouped = !['P1', 'P2', 'P5'].includes(code);
    await createTest(em, exam.id, {
      title: PART_TITLES[code],
      type: 'part_practice',
      skill: LISTENING.includes(code) ? 'listening' : 'reading',
      items: own,
      blueprint: {
        parts: {
          [code]: grouped
            ? {
                groups: own.length,
                questions: own.reduce((s, i) => s + i.questionIds.length, 0),
              }
            : { questions: own.length },
        },
      },
    });
  }

  type Plan = Record<string, { questions?: number; groups?: number }>;
  const mini = async (title: string, skill: string, plan: Plan, offset: number) => {
    const chosen = Object.entries(plan).flatMap(([code, target]) =>
      spread(items, code, (target.groups ?? target.questions)!, offset),
    );
    await createTest(em, exam.id, {
      title,
      type: 'mini_test',
      skill,
      items: chosen,
      blueprint: { parts: plan },
    });
  };
  await mini(
    'Lexgo Mini 1',
    'mixed',
    {
      P1: { questions: 3 },
      P2: { questions: 10 },
      P3: { groups: 3 },
      P4: { groups: 3 },
      P5: { questions: 10 },
      P6: { groups: 2 },
      P7: { groups: 3 },
    },
    0,
  );
  await mini(
    'Mini Listening 1',
    'listening',
    {
      P1: { questions: 3 },
      P2: { questions: 10 },
      P3: { groups: 4 },
      P4: { groups: 3 },
    },
    1,
  );
  await mini(
    'Mini Reading 1',
    'reading',
    { P5: { questions: 15 }, P6: { groups: 2 }, P7: { groups: 4 } },
    1,
  );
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
  if (!fs.existsSync(JSON_PATH))
    throw new Error(`Không tìm thấy file JSON: ${JSON_PATH}`);
  const src = JSON.parse(fs.readFileSync(JSON_PATH, 'utf-8')) as {
    parts: SrcPart[];
  };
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
      } else {
        const [{ n }] = await em.query(
          `SELECT count(*)::int AS n FROM content_svc.questions`,
        );
        if (n > 0)
          throw new Error(
            `Ngân hàng đang có ${n} câu. Chạy lại với --reset để nạp từ đầu (xem ghi chú đầu file).`,
          );
      }
      console.log('📥 Nạp ngân hàng câu hỏi (nguồn mock)…');
      const items = await importBank(em, src.parts);
      const labeled = await applyMockLabels(em);
      console.log(
        labeled
          ? `🏷️  Áp nhãn cho ${labeled} câu từ src/database/seeds/mock-labels.json`
          : '🏷️  Chưa có file nhãn → chạy ai-svc scripts/fill_bank_labels.py rồi npm run seed:export-labels',
      );
      console.log('📝 Tạo bộ đề chuẩn…');
      await createTests(em, items);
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
