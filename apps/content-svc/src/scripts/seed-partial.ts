/**
 * Nạp đề mẫu KHÔNG đủ để làm Full test (vd data/final_test_1.json: Part 6/7 không có văn bản tiếng
 * Anh, Part 3/4 không có transcript, câu không có id): chỉ lấy các Part dùng được rồi chia hai kho,
 * không câu nào nằm ở cả hai nơi.
 *
 *   npm run seed:partial -- [<json> [<mediaDir>]]      (mặc định data/final_test_1.json)
 *
 * - Part 1, 2, 5 (câu lẻ) và Part 3, 4 (đoạn nghe có audio); Part 6/7 bỏ (không bịa văn bản).
 * - Kho đề: "Lexgo Mini 2" (Mini đề đo, NHÁP) gồm P1 3 · P2 10 · P3 3 đoạn · P4 3 đoạn · P5 10, khung
 *   đề có cả P6 2 nhóm + P7 3 nhóm → trình dựng đề báo thiếu, admin dùng "AI lấp phần thiếu" (câu AI
 *   kho đề) rồi xuất bản. Đề Mini mixed xuất bản mới nhất là bài chẩn đoán của lộ trình.
 * - Kho luyện: phần còn lại thành các đề "Luyện Part …" (P1/P2/P5 xuất bản ngay; P3/P4 nháp tới khi
 *   có transcript) — dùng cho luyện Part và nghe chép (audio thật).
 * - Phần giải thích nguồn tách ra: DỊCH NGHĨA → bản dịch câu / phương án / đoạn, GIẢI THÍCH (theo
 *   số câu) + TỪ VỰNG → giải thích. Part 1/2 nguồn không có giải thích → ai-svc fill_bank_labels.py.
 * - Transcript Part 3/4: ai-svc `scripts/fill_transcripts.py` nghe audio rồi chép lại (đối chiếu với
 *   bản dịch); xong thì xuất bản các đề luyện P3/P4. Máy khác lấy từ mock-labels.json.
 * - Nạp thêm, không xóa; nguồn đã nạp thì bỏ qua.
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
import { applyMockLabels } from './mock-labels';
import {
  DATA_DIR,
  detectFormats,
  loadSource,
  type MockSource,
  type SrcQuestion,
} from './mock-sources';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const SOURCE = loadSource(
  path.resolve(args[0] ?? path.join(DATA_DIR, 'final_test_1.json')),
  args[1] ? path.resolve(args[1]) : undefined,
);
const MINI_TITLE = 'Lexgo Mini 2';
/** Khung Mini đề đo (giống Lexgo Mini 1); P6/P7 để admin lấp bằng câu AI kho đề */
const MINI_PLAN: Record<string, { questions?: number; groups?: number }> = {
  P1: { questions: 3 },
  P2: { questions: 10 },
  P3: { groups: 3 },
  P4: { groups: 3 },
  P5: { questions: 10 },
  P6: { groups: 2 },
  P7: { groups: 3 },
};
const PRACTICE_TITLES: Record<string, string> = {
  P1: 'Luyện Part 1 · Mô tả tranh',
  P2: 'Luyện Part 2 · Hỏi – đáp · Bộ 2',
  P3: 'Luyện Part 3 · Hội thoại · Bộ 2',
  P4: 'Luyện Part 4 · Bài nói ngắn · Bộ 2',
  P5: 'Luyện Part 5 · Hoàn thành câu · Bộ 6',
};
const USABLE = ['P1', 'P2', 'P3', 'P4', 'P5'];
const LISTENING = ['P1', 'P2', 'P3', 'P4'];

// ─── MinIO ───────────────────────────────────────────────────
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
  const file = path.join(SOURCE.mediaDir, path.basename(localPath));
  if (!fs.existsSync(file)) {
    console.warn(`  [cảnh báo] thiếu file media: ${file}`);
    return null;
  }
  const object = `tests/toeic_lr/${SOURCE.id}/${path.basename(localPath)}`;
  await minio.fPutObject(BUCKET, object, file, {});
  return `http://localhost:${MINIO_PORT}/${BUCKET}/${object}`;
}

// ─── Tách phần giải thích nguồn ──────────────────────────────
type Sections = { dich: string; tuVung: string; giaiThich: string };

/** "DỊCH NGHĨA:\n…\n\nTỪ VỰNG:\n…\n\nGIẢI THÍCH:\n…" → từng phần */
function sections(text: string): Sections {
  const out: Sections = { dich: '', tuVung: '', giaiThich: '' };
  const key: Record<string, keyof Sections> = {
    'DỊCH NGHĨA': 'dich',
    'TỪ VỰNG': 'tuVung',
    'GIẢI THÍCH': 'giaiThich',
  };
  let cur: keyof Sections | null = null;
  for (const line of (text ?? '').replace(/\r/g, '').split('\n')) {
    const h = line.match(/^(DỊCH NGHĨA|TỪ VỰNG|GIẢI THÍCH):\s*$/);
    if (h) cur = key[h[1]];
    else if (cur) out[cur] += line + '\n';
  }
  for (const k of Object.keys(out) as (keyof Sections)[]) out[k] = tidy(out[k]);
  return out;
}

/** Bỏ dòng trống thừa; ký hiệu LaTeX của nguồn ($\approx$) → ký tự thường */
const tidy = (s: string) =>
  s
    .replace(/\$\\approx\$/g, '≈')
    .replace(/\$\\rightarrow\$/g, '→')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Dòng "(A) …" trong DỊCH NGHĨA → { A: … } */
function choiceTranslations(dich: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of dich.matchAll(/^\(([A-D])\)\s*(.+)$/gm))
    out[m[1]] = m[2].trim();
  return out;
}

/** Từ vựng "Word (n): nghĩa" mỗi dòng → danh sách Markdown */
function vocabMd(tuVung: string): string {
  const items = tuVung
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => `- ${l}`);
  return items.length ? `**Từ vựng**\n${items.join('\n')}` : '';
}

/** GIẢI THÍCH Part 3/4 gom cả nhóm theo số câu ("33. - Dẫn chứng …") → phần của câu `no` */
function explanationFor(giaiThich: string, no: number): string {
  const lines = giaiThich.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^${no}\\.\\s*`).test(l));
  if (start < 0) return giaiThich;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^\d{1,3}\.\s/.test(l));
  const first = lines[start].replace(new RegExp(`^${no}\\.\\s*`), '');
  return tidy([first, ...(end < 0 ? rest : rest.slice(0, end))].join('\n'));
}

/** Bản dịch hội thoại nguồn "W: …" / "M: …" → "Nữ: …" / "Nam: …" (cùng cách ghi của các đề khác) */
const viSpeakers = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) =>
      l.replace(
        /^([WM])(\d?)\s*:\s*/,
        (_, who: string, n: string) =>
          `${who === 'W' ? 'Nữ' : 'Nam'}${n ? ` ${n}` : ''}: `,
      ),
    )
    .join('\n');

/** n mục rải đều trong danh sách (lấy cả câu dễ lẫn câu khó, đề nguồn xếp theo độ khó tăng dần) */
function spreadIdx(len: number, n: number): Set<number> {
  return new Set(
    Array.from({ length: Math.min(n, len) }, (_, i) =>
      Math.floor((i * len) / n),
    ),
  );
}

// ─── Nạp ─────────────────────────────────────────────────────
type Unit = { partCode: string; questionIds: string[]; no: number };

async function importUsable(em: EntityManager, source: MockSource) {
  const partMap = new Map((await em.find(Part)).map((p) => [p.code, p]));
  const typeByCode = new Map(
    (await em.find(PassageType)).map((t) => [t.code, t]),
  );
  const formats = new Map(
    (await em.find(QuestionFormat)).map((f) => [f.code, f]),
  );
  const single = await em.findOneByOrFail(QuestionType, { code: 'single' });
  const group = await em.findOneByOrFail(QuestionType, { code: 'group' });
  const units: Unit[] = [];

  const saveQuestion = async (
    part: Part,
    q: SrcQuestion,
    opts: {
      passage?: Passage;
      order?: number;
      translation?: string | null;
      choiceTr?: Record<string, string>;
      explanation?: string | null;
    },
  ) => {
    const question = em.create(Question, {
      part,
      passage: opts.passage ?? null,
      groupOrder: opts.order ?? null,
      questionType: opts.passage ? group : single,
      // Part 1 không có lời câu hỏi (như seed-content)
      content: part.code === 'P1' ? '' : q.content.trim(),
      translation: (opts.translation || null) as any,
      audioUrl: opts.passage
        ? (null as any)
        : ((await upload(q.audioUrl)) ?? (null as any)),
      imageUrl:
        part.code === 'P1'
          ? ((await upload(q.imageUrl)) ?? (null as any))
          : (null as any),
      explanation: (opts.explanation || null) as any,
      reviewStatus: 'approved',
      source: 'mock',
      sourceRef: q.id,
      code: opts.passage ? null : await nextItemCode(em, part.code),
      questionFormats: detectFormats(part.code, q, false)
        .map((f) => formats.get(f))
        .filter(Boolean) as QuestionFormat[],
    });
    await em.save(question);
    await em.save(
      q.choices.map((c) =>
        em.create(Choice, {
          question,
          label: c.label,
          content: c.content.trim(),
          isCorrect: c.isCorrect,
          translation: (opts.choiceTr?.[c.label] || null) as any,
        }),
      ),
    );
    return question.id;
  };

  for (const src of source.data.parts) {
    const code = src.partCode.replace('part_', 'P');
    if (!USABLE.includes(code)) {
      console.log(
        `    ${code}: bỏ qua (${(src.passages ?? []).length} đoạn không có văn bản tiếng Anh)`,
      );
      continue;
    }
    const part = partMap.get(code)!;
    let n = 0;
    for (const q of [...(src.questions ?? [])].sort(
      (a, b) => a.questionNo - b.questionNo,
    )) {
      const sec = sections(q.explanation ?? '');
      const choiceTr = choiceTranslations(sec.dich);
      // P2: dòng đầu DỊCH NGHĨA là câu hỏi; P5: cả câu đã điền đáp án
      const translation =
        code === 'P2'
          ? sec.dich.split('\n')[0]?.trim()
          : code === 'P5'
            ? sec.dich
            : null;
      const explanation = [sec.giaiThich, vocabMd(sec.tuVung)]
        .filter(Boolean)
        .join('\n\n');
      const id = await saveQuestion(part, q, {
        translation,
        choiceTr,
        // P1/P2 nguồn chỉ có từ vựng, không có giải thích → để trống cho AI viết giải thích
        explanation: sec.giaiThich ? explanation : null,
      });
      units.push({ partCode: code, questionIds: [id], no: q.questionNo });
      n++;
    }
    for (const sp of [...(src.passages ?? [])].sort(
      (a, b) =>
        Math.min(...a.questions.map((q) => q.questionNo)) -
        Math.min(...b.questions.map((q) => q.questionNo)),
    )) {
      const qs = [...sp.questions].sort((a, b) => a.questionNo - b.questionNo);
      const sec = sections(qs[0].explanation ?? '');
      const passage = em.create(Passage, {
        part,
        source: 'mock',
        sourceRef: `dauenglish:${source.id}`,
        code: await nextItemCode(em, part.code),
        audioUrl: (await upload(sp.audioUrl)) ?? (null as any),
        imageUrl:
          (await upload(sp.imageUrl ?? qs.find((q) => q.imageUrl)?.imageUrl)) ??
          (null as any),
        type: typeByCode.get(code === 'P3' ? 'conversation' : 'talk') ?? null,
        // Nguồn chỉ có audio: transcript điền sau (fill_transcripts.py / mock-labels.json)
        transcript: '',
        content: '',
        speakerCount: null,
        translation: (sec.dich ? viSpeakers(sec.dich) : null) as any,
        documents: null,
        format: null,
      });
      await em.save(passage);
      const ids: string[] = [];
      for (const [i, q] of qs.entries()) {
        const s = sections(q.explanation ?? '');
        ids.push(
          await saveQuestion(part, q, {
            passage,
            order: i + 1,
            explanation:
              [explanationFor(s.giaiThich, q.questionNo), vocabMd(s.tuVung)]
                .filter(Boolean)
                .join('\n\n') || null,
          }),
        );
      }
      units.push({ partCode: code, questionIds: ids, no: qs[0].questionNo });
      n += ids.length;
    }
    console.log(`    ${code}: ${n} câu`);
  }
  return units;
}

const minutes = (units: Unit[]) =>
  Math.max(
    1,
    Math.ceil(
      units.reduce(
        (s, u) =>
          s + u.questionIds.length * (LISTENING.includes(u.partCode) ? 30 : 45),
        0,
      ) / 60,
    ),
  );

async function createTest(
  em: EntityManager,
  t: {
    title: string;
    type: string;
    skill: string;
    status: 'draft' | 'published';
    units: Unit[];
    blueprint: Test['blueprint'];
  },
) {
  const exam = await em.findOneByOrFail(Exam, { code: 'TOEIC' });
  const questionIds = t.units.flatMap((u) => u.questionIds);
  const test = await em.save(
    em.create(Test, {
      examId: exam.id,
      title: t.title,
      type: t.type,
      skill: t.skill,
      status: t.status,
      totalQuestions: questionIds.length,
      durationMinutes: minutes(t.units),
      blueprint: t.blueprint,
    }),
  );
  await em.query(
    `INSERT INTO content_svc.test_questions (test_id, question_id, order_no)
     SELECT $1, id, ord FROM unnest($2::uuid[]) WITH ORDINALITY AS x(id, ord)`,
    [test.id, questionIds],
  );
  console.log(
    `  📝 ${t.title} (${t.status === 'draft' ? 'nháp' : 'xuất bản'}): ${questionIds.length} câu`,
  );
}

async function run() {
  await AppDataSource.initialize();
  try {
    await AppDataSource.transaction(async (em) => {
      const firstRef = SOURCE.data.parts.flatMap((p) => [
        ...(p.questions ?? []),
        ...(p.passages ?? []).flatMap((x) => x.questions),
      ])[0]?.id;
      const [{ n }]: { n: number }[] = await em.query(
        `SELECT count(*)::int AS n FROM content_svc.questions WHERE source = 'mock' AND source_ref = $1`,
        [firstRef],
      );
      if (n > 0) {
        console.log(`⏭️  ${SOURCE.id}: đã nạp, bỏ qua`);
        return;
      }
      console.log(
        `📥 ${SOURCE.data.testTitle} (${SOURCE.id}) — chỉ các Part đủ dữ liệu`,
      );
      const units = await importUsable(em, SOURCE);

      // Chia kho: mỗi Part lấy đúng số câu / đoạn của khung Mini (rải đều) cho kho đề, còn lại kho luyện
      const mini: Unit[] = [];
      const practice: Record<string, Unit[]> = {};
      for (const code of USABLE) {
        const own = units.filter((u) => u.partCode === code);
        const plan = MINI_PLAN[code];
        const pick = spreadIdx(own.length, (plan.groups ?? plan.questions)!);
        own.forEach((u, i) =>
          pick.has(i) ? mini.push(u) : (practice[code] ??= []).push(u),
        );
      }
      const practiceIds = Object.values(practice).flatMap((us) =>
        us.flatMap((u) => u.questionIds),
      );
      await em.query(
        `UPDATE content_svc.questions SET pool = 'practice' WHERE id = ANY($1)`,
        [practiceIds],
      );

      await createTest(em, {
        title: MINI_TITLE,
        type: 'mini_test',
        skill: 'mixed',
        status: 'draft',
        units: mini.sort(
          (a, b) =>
            USABLE.indexOf(a.partCode) - USABLE.indexOf(b.partCode) ||
            a.no - b.no,
        ),
        blueprint: { parts: MINI_PLAN },
      });
      for (const code of USABLE) {
        const us = practice[code] ?? [];
        if (!us.length) continue;
        const grouped = code === 'P3' || code === 'P4';
        await createTest(em, {
          title: PRACTICE_TITLES[code],
          type: 'part_practice',
          skill: LISTENING.includes(code) ? 'listening' : 'reading',
          // P3/P4 chờ transcript mới xuất bản
          status: grouped ? 'draft' : 'published',
          units: us,
          blueprint: {
            parts: {
              [code]: grouped
                ? {
                    groups: us.length,
                    questions: us.reduce((s, u) => s + u.questionIds.length, 0),
                  }
                : { questions: us.length },
            },
          },
        });
      }
      const all = units.flatMap((u) => u.questionIds);
      const labeled = await applyMockLabels(em, all);
      // Máy khác: transcript lấy từ mock-labels.json → đủ thì xuất bản luôn các đề luyện P3/P4
      const [{ missing }]: { missing: number }[] = await em.query(
        `SELECT count(*)::int AS missing FROM content_svc.passages p
         WHERE p.source_ref = $1 AND p.deleted_at IS NULL AND COALESCE(p.transcript, '') = ''`,
        [`dauenglish:${SOURCE.id}`],
      );
      if (!missing) {
        await em.query(
          `UPDATE content_svc.tests SET status = 'published'
           WHERE title = ANY($1) AND type = 'part_practice' AND status = 'draft' AND deleted_at IS NULL`,
          [[PRACTICE_TITLES.P3, PRACTICE_TITLES.P4]],
        );
        console.log(
          '  📢 Đã có transcript Part 3/4 → xuất bản các đề luyện Part 3/4',
        );
      }
      console.log(
        `🏷️  Áp từ mock-labels.json cho ${labeled}/${all.length} câu` +
          (labeled < all.length
            ? ' → còn thiếu: ai-svc fill_transcripts.py, fill_bank_labels.py, fill_translations.py rồi npm run seed:export-labels'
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
