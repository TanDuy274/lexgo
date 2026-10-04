/**
 * Nhập thư mục do `npm run bank:export` tạo (máy khác) vào DB này: chưa có thì thêm, có rồi thì bỏ qua,
 * nên chạy lại bao nhiêu lần cũng được và không ghi đè chỉnh sửa trên máy này.
 *
 *   npm run bank:import -- [<thư mục>] [--dry-run]     (mặc định data/bank)
 *
 * - Đoạn, câu, phương án, lịch sử chỉnh sửa giữ nguyên UUID; Part / loại câu / loại văn bản / chủ đề /
 *   dạng câu khớp theo MÃ. Mã hiển thị (P5-0031…) đã có ở câu khác thì cấp mã mới; cuối cùng nâng bộ
 *   đếm mã cho khỏi cấp trùng về sau.
 * - Đề khớp theo id: chưa có thì tạo; đã có thì chỉ thêm các câu còn thiếu (giữ thứ tự của máy này).
 *   Đề mới mà máy này có bản NHÁP cùng tên do seed tạo (không người tạo) thì bản nháp được gỡ.
 *   Câu mẫu trong đề khớp theo source_ref → cần seed:content / seed:partial trước.
 * - Bài nghe chép: chỉ thêm khi nguồn (câu / đoạn) chưa có bài.
 * - Media: upload lên MinIO các file chưa có (cùng bucket / đường dẫn, nên URL giữ nguyên).
 */
import { Client } from 'minio';
import * as fs from 'fs';
import * as path from 'path';
import { EntityManager } from 'typeorm';
import AppDataSource from '../../data-source';
import { DATA_DIR } from './mock-sources';
import { minioObject } from './bank-export';
import { nextItemCode } from '../modules/questions/item-code';

const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const DIR = path.resolve(
  args.filter((a) => !a.startsWith('--'))[0] ?? path.join(DATA_DIR, 'bank'),
);

const minioRaw = process.env.MINIO_ENDPOINT || 'localhost';
const minioUrl = minioRaw.startsWith('http') ? new URL(minioRaw) : null;
const minio = new Client({
  endPoint: minioUrl ? minioUrl.hostname : minioRaw,
  port: Number(minioUrl?.port || process.env.MINIO_PORT || 9000),
  useSSL: minioRaw.startsWith('https'),
  accessKey: process.env.MINIO_ACCESS_KEY || 'toeic',
  secretKey: process.env.MINIO_SECRET_KEY || 'toeic_pass',
});

type Row = Record<string, unknown>;
type Bank = {
  version: number;
  exportedAt: string;
  passages: Row[];
  questions: Row[];
  choices: Row[];
  revisions: Row[];
  links: Record<
    'grammar' | 'vocab' | 'formats',
    { question_id: string; code: string }[]
  >;
  tests: Row[];
  testQuestions: Row[];
  testPassages: Row[];
  dictationTracks: Row[];
  /** Từ vựng kho chung + bộ từ hệ thống (bản xuất cũ không có) */
  vocabulary?: Row[];
  vocabSets?: Row[];
  vocabSetItems?: { set_id: string; vocabulary_id: string }[];
  /** Mọi URL media đi kèm bản xuất (gồm cả đề mẫu khi xuất --all-media) */
  media?: string[];
};

/** Bỏ các khóa phụ (_part, _type) trước khi INSERT bằng json_populate_record */
const plain = (r: Row) =>
  Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_')));

async function insertRow(em: EntityManager, table: string, row: Row) {
  await em.query(
    `INSERT INTO content_svc.${table}
     SELECT * FROM json_populate_record(NULL::content_svc.${table}, $1::json)`,
    [JSON.stringify(plain(row))],
  );
}

async function uploadMedia(bank: Bank) {
  const urls = new Set<string>();
  for (const r of [
    ...bank.passages,
    ...bank.questions,
    ...bank.testPassages,
    ...bank.dictationTracks,
  ])
    for (const k of ['audio_url', 'image_url'])
      if (minioObject(r[k])) urls.add(r[k] as string);
  for (const v of bank.vocabulary ?? [])
    for (const url of [
      v.audio_url,
      ...Object.values((v.audio_variants as Record<string, string>) ?? {}),
    ])
      if (minioObject(url)) urls.add(url as string);
  // Bản xuất --all-media: cả media đề mẫu (bàn giao bằng pg_dump)
  for (const url of bank.media ?? []) if (minioObject(url)) urls.add(url);
  let up = 0;
  for (const url of urls) {
    const { bucket, object } = minioObject(url)!;
    const file = path.join(DIR, 'media', bucket, object);
    if (!fs.existsSync(file)) {
      console.warn(
        `  [cảnh báo] thiếu file media trong bản xuất: ${bucket}/${object}`,
      );
      continue;
    }
    if (!(await minio.bucketExists(bucket))) {
      if (DRY) continue;
      await minio.makeBucket(bucket, 'us-east-1');
      await minio.setBucketPolicy(
        bucket,
        JSON.stringify({
          Version: '2012-10-17',
          Statement: [
            {
              Effect: 'Allow',
              Principal: { AWS: ['*'] },
              Action: ['s3:GetObject'],
              Resource: [`arn:aws:s3:::${bucket}/*`],
            },
          ],
        }),
      );
    }
    try {
      await minio.statObject(bucket, object);
    } catch {
      if (!DRY) await minio.fPutObject(bucket, object, file, {});
      up++;
    }
  }
  return { total: urls.size, up };
}

async function run() {
  const file = path.join(DIR, 'bank.json');
  if (!fs.existsSync(file))
    throw new Error(`Không thấy ${file} (chạy bank:export ở máy kia)`);
  const bank = JSON.parse(fs.readFileSync(file, 'utf-8')) as Bank;
  console.log(
    `📦 Bản xuất ${bank.exportedAt}: ${bank.questions.length} câu, ${bank.tests.length} đề`,
  );

  await AppDataSource.initialize();
  const stats = {
    passages: 0,
    questions: 0,
    recoded: 0,
    tests: 0,
    testQuestionsAdded: 0,
    tracks: 0,
    missingRefs: 0,
    vocabWords: 0,
    vocabReused: 0,
    vocabSets: 0,
    vocabSetItemsAdded: 0,
  };
  try {
    const media = await uploadMedia(bank);
    await AppDataSource.transaction(async (em) => {
      const q = async (sql: string, p: unknown[] = []): Promise<Row[]> => {
        const rows: Row[] = await em.query(sql, p);
        return rows;
      };
      const idsByCode = async (table: string) =>
        new Map(
          (await q(`SELECT id, code FROM content_svc.${table}`)).map((r) => [
            r.code as string,
            r.id as number,
          ]),
        );
      const parts = await idsByCode('parts');
      const qTypes = await idsByCode('question_types');
      const pTypes = await idsByCode('passage_types');
      const grammar = await idsByCode('grammar_topics');
      const vocab = await idsByCode('vocab_topics');
      const formats = await idsByCode('question_formats');
      const exists = async (table: string, id: unknown) =>
        (await q(`SELECT 1 FROM content_svc.${table} WHERE id = $1`, [id]))
          .length > 0;
      /** Mã hiển thị đã có ở dòng khác → cấp mã mới theo Part */
      const freeCode = async (
        table: string,
        row: Row,
        partCode: string | null,
      ) => {
        if (!row.code) return row.code;
        const taken = await q(
          `SELECT 1 FROM content_svc.${table} WHERE code = $1`,
          [row.code],
        );
        if (!taken.length || !partCode) return row.code;
        stats.recoded++;
        return nextItemCode(em, partCode);
      };

      const newQuestions = new Set<string>();
      for (const p of bank.passages) {
        if (await exists('passages', p.id)) continue;
        await insertRow(em, 'passages', {
          ...p,
          part_id: parts.get(p._part as string) ?? null,
          type_id: p._type ? (pTypes.get(p._type as string) ?? null) : null,
          code: await freeCode('passages', p, p._part as string),
        });
        stats.passages++;
      }
      for (const x of bank.questions) {
        if (await exists('questions', x.id)) continue;
        await insertRow(em, 'questions', {
          ...x,
          part_id: parts.get(x._part as string) ?? null,
          question_type_id: x._type
            ? (qTypes.get(x._type as string) ?? null)
            : null,
          code: await freeCode('questions', x, x._part as string),
        });
        newQuestions.add(x.id as string);
        stats.questions++;
      }
      for (const c of bank.choices)
        if (newQuestions.has(c.question_id as string))
          await insertRow(em, 'choices', c);
      for (const v of bank.revisions)
        if (newQuestions.has(v.question_id as string))
          await insertRow(em, 'question_revisions', v);
      const linkTables = [
        ['grammar', 'question_grammar_topics', 'topic_id', grammar],
        ['vocab', 'question_vocab_topics', 'topic_id', vocab],
        ['formats', 'question_question_formats', 'format_id', formats],
      ] as const;
      for (const [key, table, col, map] of linkTables)
        for (const l of bank.links[key] ?? []) {
          const id = map.get(l.code);
          if (!newQuestions.has(l.question_id) || id === undefined) continue;
          await q(
            `INSERT INTO content_svc.${table} (question_id, ${col}) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [l.question_id, id],
          );
        }

      // Câu / đoạn mẫu trong đề: source_ref → id trên máy này
      const byRef = async (ref: unknown) =>
        (
          await q(
            `SELECT id, passage_id FROM content_svc.questions WHERE source = 'mock' AND source_ref = $1`,
            [ref],
          )
        )[0];
      const resolveQuestion = async (r: Row) => {
        if (r.question_id)
          return (await exists('questions', r.question_id))
            ? (r.question_id as string)
            : null;
        return ((await byRef(r.question_ref))?.id as string) ?? null;
      };
      const resolvePassage = async (r: Row) => {
        if (r.passage_id)
          return (await exists('passages', r.passage_id))
            ? (r.passage_id as string)
            : null;
        return ((await byRef(r.passage_ref))?.passage_id as string) ?? null;
      };

      for (const t of bank.tests) {
        const isNew = !(await exists('tests', t.id));
        if (isNew) {
          // Máy dựng bằng seed: seed:partial tạo sẵn bản NHÁP cùng tên (vd "Lexgo Mini 2", không người
          // tạo) mà bản xuất là bản đã hoàn thiện → gỡ bản nháp đó. Đề do người tạo không bao giờ khớp.
          const drafts = await q(
            `SELECT id FROM content_svc.tests
             WHERE title = $1 AND type = $2 AND status = 'draft' AND created_by IS NULL
               AND deleted_at IS NULL AND id <> $3`,
            [t.title, t.type, t.id],
          );
          if (drafts.length) {
            await q(
              `UPDATE content_svc.tests SET deleted_at = now() WHERE id = ANY($1)`,
              [drafts.map((d) => d.id)],
            );
            console.log(
              `  ↺ "${String(t.title)}": thay bản nháp do seed tạo bằng bản đã hoàn thiện`,
            );
          }
          await insertRow(em, 'tests', t);
          stats.tests++;
        }
        const have = new Set(
          (
            await q(
              `SELECT question_id FROM content_svc.test_questions WHERE test_id = $1`,
              [t.id],
            )
          ).map((r) => r.question_id as string),
        );
        let [{ max }] = await q(
          `SELECT COALESCE(max(order_no), 0)::int AS max FROM content_svc.test_questions WHERE test_id = $1`,
          [t.id],
        );
        for (const tq of bank.testQuestions.filter((r) => r.test_id === t.id)) {
          const qid = await resolveQuestion(tq);
          if (!qid) {
            stats.missingRefs++;
            continue;
          }
          if (have.has(qid)) continue;
          max = (max as number) + 1;
          await q(
            `INSERT INTO content_svc.test_questions (test_id, question_id, order_no) VALUES ($1, $2, $3)`,
            [t.id, qid, isNew ? tq.order_no : max],
          );
          have.add(qid);
          if (!isNew) stats.testQuestionsAdded++;
        }
        if (isNew)
          for (const tp of bank.testPassages.filter(
            (r) => r.test_id === t.id,
          )) {
            const pid = await resolvePassage(tp);
            if (!pid) continue;
            await q(
              `INSERT INTO content_svc.test_passages (test_id, passage_id, order_no, intro_text, audio_url)
               VALUES ($1, $2, $3, $4, $5)`,
              [t.id, pid, tp.order_no, tp.intro_text, tp.audio_url],
            );
          }
      }

      for (const d of bank.dictationTracks) {
        const qid =
          d.question_id || d.question_ref ? await resolveQuestion(d) : null;
        const pid =
          d.passage_id || d.passage_ref ? await resolvePassage(d) : null;
        if (!qid && !pid) continue;
        const dup = await q(
          `SELECT 1 FROM content_svc.dictation_tracks WHERE ${qid ? 'question_id' : 'passage_id'} = $1`,
          [qid ?? pid],
        );
        if (dup.length) continue;
        await q(
          `INSERT INTO content_svc.dictation_tracks (question_id, passage_id, part_id, audio_url, duration, segments, peaks)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)`,
          [
            qid,
            pid,
            d.part_id,
            d.audio_url,
            d.duration,
            JSON.stringify(d.segments),
            JSON.stringify(d.peaks),
          ],
        );
        stats.tracks++;
      }

      // Từ vựng: id đã có → giữ; trùng word|loại từ với từ kho chung khác id → dùng lại từ đó
      const vocabId = new Map<string, string>();
      const key = (w: unknown, pos: unknown) =>
        `${(typeof w === 'string' ? w : '').trim().toLowerCase()}|${(typeof pos === 'string' ? pos : '').trim().toLowerCase()}`;
      const bankWords = new Map(
        (
          await q(
            `SELECT id, word, part_of_speech FROM content_svc.vocabulary WHERE owner_id IS NULL AND deleted_at IS NULL`,
          )
        ).map((r) => [key(r.word, r.part_of_speech), r.id as string]),
      );
      for (const v of bank.vocabulary ?? []) {
        if (await exists('vocabulary', v.id)) {
          vocabId.set(v.id as string, v.id as string);
          continue;
        }
        const same = bankWords.get(key(v.word, v.part_of_speech));
        if (same) {
          vocabId.set(v.id as string, same);
          stats.vocabReused++;
          continue;
        }
        await insertRow(em, 'vocabulary', {
          ...v,
          topic_id: v._topic ? (vocab.get(v._topic as string) ?? null) : null,
        });
        vocabId.set(v.id as string, v.id as string);
        bankWords.set(key(v.word, v.part_of_speech), v.id as string);
        stats.vocabWords++;
      }
      // Bộ từ: bộ mới thì tạo (giữ trạng thái của máy xuất); bộ đã có chỉ bổ sung từ còn thiếu
      for (const s of bank.vocabSets ?? []) {
        if (!(await exists('vocabulary_sets', s.id))) {
          let testId = (s.source_test_id as string | null) ?? null;
          if (testId && !(await exists('tests', testId))) {
            const byTitle = s._source_test_title
              ? await q(
                  `SELECT id FROM content_svc.tests WHERE title = $1 AND deleted_at IS NULL ORDER BY created_at LIMIT 1`,
                  [s._source_test_title],
                )
              : [];
            testId = (byTitle[0]?.id as string) ?? null;
          }
          await insertRow(em, 'vocabulary_sets', {
            ...s,
            source_test_id: testId,
          });
          stats.vocabSets++;
        }
        const have = new Set(
          (
            await q(
              `SELECT vocabulary_id FROM content_svc.vocabulary_set_items WHERE set_id = $1`,
              [s.id],
            )
          ).map((r) => r.vocabulary_id as string),
        );
        for (const it of (bank.vocabSetItems ?? []).filter(
          (r) => r.set_id === s.id,
        )) {
          const vid = vocabId.get(it.vocabulary_id);
          if (!vid || have.has(vid)) continue;
          await q(
            `INSERT INTO content_svc.vocabulary_set_items (set_id, vocabulary_id) VALUES ($1, $2)`,
            [s.id, vid],
          );
          have.add(vid);
          stats.vocabSetItemsAdded++;
        }
      }

      // Bộ đếm mã: không thấp hơn mã lớn nhất đang có, tránh cấp trùng về sau
      await q(`
        INSERT INTO content_svc.code_counters (prefix, last)
        SELECT split_part(code, '-', 1), max(split_part(code, '-', 2)::int)
        FROM (SELECT code FROM content_svc.questions WHERE code ~ '^P[1-7]-[0-9]+$'
              UNION ALL SELECT code FROM content_svc.passages WHERE code ~ '^P[1-7]-[0-9]+$') c
        GROUP BY 1
        ON CONFLICT (prefix) DO UPDATE SET last = GREATEST(content_svc.code_counters.last, EXCLUDED.last)`);

      if (DRY) throw new DryRun();
    });
    console.log(`✅ ${summary(stats, media)}`);
  } catch (e) {
    if (e instanceof DryRun)
      console.log(
        `🔎 Dry-run (không ghi): ${summary(stats, { total: 0, up: 0 })}`,
      );
    else throw e;
  } finally {
    await AppDataSource.destroy();
  }
}

class DryRun extends Error {}

const summary = (s: Record<string, number>, m: { total: number; up: number }) =>
  `thêm ${s.passages} đoạn, ${s.questions} câu (${s.recoded} cấp lại mã), ${s.tests} đề mới, ` +
  `${s.testQuestionsAdded} câu bổ sung vào đề đã có, ${s.tracks} bài nghe chép, ` +
  `${s.vocabWords} từ vựng (${s.vocabReused} trùng từ đã có), ${s.vocabSets} bộ từ mới, ` +
  `${s.vocabSetItemsAdded} từ gắn vào bộ, ${m.up}/${m.total} file media` +
  (s.missingRefs
    ? ` — ⚠ ${s.missingRefs} câu mẫu trong đề không tìm thấy (chạy seed:content / seed:partial trước)`
    : '');

run().catch((e) => {
  console.error('❌', (e as Error).message ?? e);
  process.exit(1);
});
