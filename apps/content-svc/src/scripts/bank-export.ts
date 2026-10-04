/**
 * Xuất phần ngân hàng KHÔNG dựng lại được từ file đề mẫu (câu AI / soạn tay, đề do admin ráp, bài
 * nghe chép) ra một thư mục để máy khác nhập vào bằng `npm run bank:import` — hai máy dùng chung nội
 * dung mà không phải chép đè cả DB.
 *
 *   npm run bank:export -- [--out <thư mục>] [--all-media]     (mặc định data/bank)
 *
 * `--all-media`: kèm MỌI file media mà DB đang trỏ tới (cả đề mẫu) — dùng khi bàn giao bằng pg_dump:
 * dump chỉ có DB, máy nhận khôi phục dump rồi chạy bank:import để upload media còn thiếu.
 *
 * Gồm:
 * - đoạn + câu nguồn khác `mock` (AI, soạn tay) kèm phương án, lịch sử chỉnh sửa, nhãn (chủ đề /
 *   dạng câu ghi bằng MÃ), giữ nguyên UUID;
 * - đề không phải đề sinh riêng cho học viên mà có câu không phải mock hoặc do người tạo (admin ráp);
 *   câu mẫu trong đề ghi bằng source_ref (máy nào seed cũng khớp);
 * - bài nghe chép (dictation_tracks), khớp nguồn theo id hoặc source_ref;
 * - từ vựng kho chung (chủ đề ghi bằng MÃ, bỏ embedding) + bộ từ hệ thống (trạng thái, nhóm, đề nguồn
 *   kèm tên đề để máy khác khớp) + từ trong bộ;
 * - media trong MinIO mà các phần trên trỏ tới (audio TTS, ảnh) → <out>/media/<bucket>/<đường dẫn>.
 *
 * Không xuất: câu mẫu (seed:content / seed:partial + mock-labels.json dựng lại), dữ liệu người học.
 * Thư mục xuất nằm trong data/ (gitignore, chia sẻ cùng cách với data/).
 */
import { Client } from 'minio';
import * as fs from 'fs';
import * as path from 'path';
import AppDataSource from '../../data-source';
import { DATA_DIR } from './mock-sources';

const args = process.argv.slice(2);
const outArg = args.indexOf('--out');
const ALL_MEDIA = args.includes('--all-media');
export const OUT_DIR = path.resolve(
  outArg >= 0 ? args[outArg + 1] : path.join(DATA_DIR, 'bank'),
);

const minioRaw = process.env.MINIO_ENDPOINT || 'localhost';
const minioUrl = minioRaw.startsWith('http') ? new URL(minioRaw) : null;
const MINIO_PORT = Number(minioUrl?.port || process.env.MINIO_PORT || 9000);
const minio = new Client({
  endPoint: minioUrl ? minioUrl.hostname : minioRaw,
  port: MINIO_PORT,
  useSSL: minioRaw.startsWith('https'),
  accessKey: process.env.MINIO_ACCESS_KEY || 'toeic',
  secretKey: process.env.MINIO_SECRET_KEY || 'toeic_pass',
});

type Row = Record<string, unknown>;

/** URL MinIO của mình → { bucket, object }; URL ngoài (Unsplash…) → null */
export function minioObject(
  url: unknown,
): { bucket: string; object: string } | null {
  if (typeof url !== 'string') return null;
  const m = url.match(
    /^https?:\/\/(?:localhost|minio|127\.0\.0\.1)(?::\d+)?\/([^/]+)\/(.+)$/,
  );
  return m ? { bucket: m[1], object: decodeURIComponent(m[2]) } : null;
}

async function run() {
  await AppDataSource.initialize();
  const q = async (sql: string, params: unknown[] = []): Promise<Row[]> => {
    const rows: Row[] = await AppDataSource.manager.query(sql, params);
    return rows;
  };
  try {
    const codes = async (table: string) =>
      new Map(
        (await q(`SELECT id, code FROM content_svc.${table}`)).map((r) => [
          r.id as number,
          r.code as string,
        ]),
      );
    const parts = await codes('parts');
    const qTypes = await codes('question_types');
    const pTypes = await codes('passage_types');

    const passages = (
      await q(
        `SELECT row_to_json(p) AS r FROM content_svc.passages p WHERE p.source <> 'mock' ORDER BY p.code`,
      )
    ).map(({ r }): Row => {
      const row = r as Row;
      return {
        ...row,
        part_id: null,
        type_id: null,
        _part: parts.get(row.part_id as number) ?? null,
        _type: pTypes.get(row.type_id as number) ?? null,
      };
    });
    const questions = (
      await q(
        `SELECT row_to_json(x) AS r FROM content_svc.questions x WHERE x.source <> 'mock'
         ORDER BY x.part_id, x.code NULLS LAST, x.passage_id, x.group_order`,
      )
    ).map(({ r }): Row => {
      const row = r as Row;
      return {
        ...row,
        part_id: null,
        question_type_id: null,
        _part: parts.get(row.part_id as number) ?? null,
        _type: qTypes.get(row.question_type_id as number) ?? null,
      };
    });
    const ids = questions.map((x) => x.id as string);
    const choices = (
      await q(
        `SELECT row_to_json(c) AS r FROM content_svc.choices c WHERE c.question_id = ANY($1)`,
        [ids],
      )
    ).map(({ r }) => r as Row);
    const revisions = (
      await q(
        `SELECT row_to_json(v) AS r FROM content_svc.question_revisions v WHERE v.question_id = ANY($1)`,
        [ids],
      )
    ).map(({ r }) => r as Row);
    const link = (table: string, col: string, ref: string) =>
      q(
        `SELECT x.question_id, t.code FROM content_svc.${table} x
         JOIN content_svc.${ref} t ON t.id = x.${col} WHERE x.question_id = ANY($1)`,
        [ids],
      );
    const links = {
      grammar: await link(
        'question_grammar_topics',
        'topic_id',
        'grammar_topics',
      ),
      vocab: await link('question_vocab_topics', 'topic_id', 'vocab_topics'),
      formats: await link(
        'question_question_formats',
        'format_id',
        'question_formats',
      ),
    };

    // Đề cần mang sang: có câu không phải mock, hoặc do người tạo (admin ráp / sinh), không phải đề riêng học viên
    const tests = (
      await q(
        `SELECT row_to_json(t) AS r FROM content_svc.tests t
         WHERE NOT t.is_ai_generated AND t.deleted_at IS NULL
           AND (t.created_by IS NOT NULL OR EXISTS (
             SELECT 1 FROM content_svc.test_questions tq JOIN content_svc.questions x ON x.id = tq.question_id
             WHERE tq.test_id = t.id AND x.source <> 'mock'))
         ORDER BY t.created_at`,
      )
    ).map(({ r }) => r as Row);
    const testIds = tests.map((t) => t.id as string);
    // Câu trong đề: câu mẫu ghi bằng source_ref (id khác nhau giữa các máy), câu khác ghi id
    const testQuestions = await q(
      `SELECT tq.test_id, tq.order_no,
              CASE WHEN x.source = 'mock' THEN NULL ELSE x.id END AS question_id,
              CASE WHEN x.source = 'mock' THEN x.source_ref END AS question_ref
       FROM content_svc.test_questions tq JOIN content_svc.questions x ON x.id = tq.question_id
       WHERE tq.test_id = ANY($1) ORDER BY tq.test_id, tq.order_no`,
      [testIds],
    );
    const testPassages = await q(
      `SELECT tp.test_id, tp.order_no, tp.intro_text, tp.audio_url,
              CASE WHEN p.source = 'mock' THEN NULL ELSE p.id END AS passage_id,
              CASE WHEN p.source = 'mock' THEN (SELECT x.source_ref FROM content_svc.questions x
                WHERE x.passage_id = p.id AND x.group_order = 1 LIMIT 1) END AS passage_ref
       FROM content_svc.test_passages tp JOIN content_svc.passages p ON p.id = tp.passage_id
       WHERE tp.test_id = ANY($1)`,
      [testIds],
    );
    // Bài nghe chép: nguồn mock khớp theo source_ref (câu lẻ) / source_ref câu đầu nhóm (đoạn)
    const dictationTracks = await q(
      `SELECT dt.audio_url, dt.duration, dt.segments, dt.peaks, dt.part_id,
              CASE WHEN x.source = 'mock' THEN NULL ELSE x.id END AS question_id,
              CASE WHEN x.source = 'mock' THEN x.source_ref END AS question_ref,
              CASE WHEN p.source = 'mock' THEN NULL ELSE p.id END AS passage_id,
              CASE WHEN p.source = 'mock' THEN (SELECT y.source_ref FROM content_svc.questions y
                WHERE y.passage_id = p.id AND y.group_order = 1 LIMIT 1) END AS passage_ref
       FROM content_svc.dictation_tracks dt
       LEFT JOIN content_svc.questions x ON x.id = dt.question_id
       LEFT JOIN content_svc.passages p ON p.id = dt.passage_id`,
    );

    // Từ vựng kho chung + bộ từ hệ thống (bộ cá nhân / sổ từ của học viên là dữ liệu người học, không xuất)
    const vocabTopics = await codes('vocab_topics');
    const vocabulary = (
      await q(
        `SELECT row_to_json(v) AS r FROM content_svc.vocabulary v
         WHERE v.owner_id IS NULL AND v.deleted_at IS NULL ORDER BY v.word`,
      )
    ).map(({ r }): Row => {
      const row = r as Row;
      return {
        ...row,
        embedding: null,
        topic_id: null,
        _topic: vocabTopics.get(row.topic_id as number) ?? null,
      };
    });
    const vocabSets = (
      await q(
        `SELECT row_to_json(s) AS r, t.title AS source_test_title
         FROM content_svc.vocabulary_sets s
         LEFT JOIN content_svc.tests t ON t.id = s.source_test_id
         WHERE s.created_by IS NULL ORDER BY s.group_name NULLS LAST, s.sort_order, s.name`,
      )
    ).map(({ r, source_test_title }) => ({
      ...(r as Row),
      _source_test_title: source_test_title,
    }));
    const vocabSetItems = await q(
      `SELECT i.set_id, i.vocabulary_id FROM content_svc.vocabulary_set_items i
       JOIN content_svc.vocabulary_sets s ON s.id = i.set_id AND s.created_by IS NULL
       JOIN content_svc.vocabulary v ON v.id = i.vocabulary_id AND v.owner_id IS NULL AND v.deleted_at IS NULL`,
    );

    // Media trong MinIO mà các phần trên trỏ tới
    fs.mkdirSync(path.join(OUT_DIR, 'media'), { recursive: true });
    const urls = new Set<string>();
    for (const r of [
      ...passages,
      ...questions,
      ...testPassages,
      ...dictationTracks,
    ])
      for (const k of ['audio_url', 'image_url'])
        if (minioObject(r[k])) urls.add(r[k] as string);
    // Audio từ vựng: giọng chính + các giọng (Mỹ / Anh…)
    for (const v of vocabulary)
      for (const url of [
        v.audio_url,
        ...Object.values((v.audio_variants as Record<string, string>) ?? {}),
      ])
        if (minioObject(url)) urls.add(url as string);
    const extra: Row[] = ALL_MEDIA
      ? await q(`
          SELECT audio_url AS url FROM content_svc.questions WHERE audio_url IS NOT NULL
          UNION SELECT image_url FROM content_svc.questions WHERE image_url IS NOT NULL
          UNION SELECT audio_url FROM content_svc.passages WHERE audio_url IS NOT NULL
          UNION SELECT image_url FROM content_svc.passages WHERE image_url IS NOT NULL
          UNION SELECT audio_url FROM content_svc.test_passages WHERE audio_url IS NOT NULL`)
      : [];
    for (const r of extra) if (minioObject(r.url)) urls.add(r.url as string);
    let copied = 0;
    for (const url of urls) {
      const { bucket, object } = minioObject(url)!;
      const file = path.join(OUT_DIR, 'media', bucket, object);
      if (fs.existsSync(file)) continue;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      try {
        await minio.fGetObject(bucket, object, file);
        copied++;
      } catch (e) {
        console.warn(
          `  [cảnh báo] không tải được ${url}: ${(e as Error).message}`,
        );
      }
    }

    const bank = {
      version: 1,
      exportedAt: new Date().toISOString(),
      note: 'Phần ngân hàng không dựng lại được từ đề mẫu (npm run bank:export). Nhập: npm run bank:import.',
      passages,
      questions,
      choices,
      revisions,
      links,
      tests,
      testQuestions,
      testPassages,
      dictationTracks,
      vocabulary,
      vocabSets,
      vocabSetItems,
    };
    fs.writeFileSync(
      path.join(OUT_DIR, 'bank.json'),
      JSON.stringify({ ...bank, media: [...urls] }),
    );
    console.log(
      `✅ Xuất ${questions.length} câu, ${passages.length} đoạn, ${tests.length} đề, ` +
        `${dictationTracks.length} bài nghe chép, ${vocabulary.length} từ vựng, ${vocabSets.length} bộ từ, ` +
        `${urls.size} file media (${copied} mới) → ${OUT_DIR}`,
    );
  } finally {
    await AppDataSource.destroy();
  }
}

if (require.main === module)
  run().catch((e) => {
    console.error('❌', (e as Error).message ?? e);
    process.exit(1);
  });
