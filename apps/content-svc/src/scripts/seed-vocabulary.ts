/**
 * Nạp kho từ vựng TOEIC từ src/database/seeds/vocabulary-toeic.json:
 * - Từ công khai (kho chung, đã duyệt) + mỗi chủ đề một bộ từ của hệ thống.
 * - `--user <uuid>`: thêm dữ liệu riêng cho một học viên demo: từ cá nhân, "Sổ tay lưu trữ"
 *   và bộ từ cá nhân (mục `demoLearner` trong file).
 *
 *   npm run seed:vocab
 *   npm run seed:vocab -- --user a07b72c7-791b-48eb-9b72-5a38468c36ff
 *
 * Chạy lại an toàn: từ đã có (cùng từ + từ loại) thì giữ nguyên bản trong DB (admin có thể đã sửa),
 * chỉ bổ sung từ / bộ / liên kết còn thiếu. Cần chạy seed:taxonomy trước (chủ đề từ vựng).
 * Audio phát âm: tạo sau ở admin, hoặc để trống (trình duyệt tự đọc).
 */
import * as fs from 'fs';
import * as path from 'path';
import type { EntityManager } from 'typeorm';
import AppDataSource from '../../data-source';

const FILE = path.join(__dirname, '../database/seeds/vocabulary-toeic.json');
const NOTEBOOK = 'Sổ tay lưu trữ';
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SeedWord = {
  word: string;
  pos: string;
  ipa: string;
  vi: string;
  en: string;
  example: string;
  level: string;
};
type PersonalWord = { word: string; pos: string; vi: string; example: string };
type SeedFile = {
  sets: {
    name: string;
    description: string;
    topic: string;
    words: SeedWord[];
  }[];
  demoLearner: {
    personalWords: PersonalWord[];
    notebookBankWords: string[];
    decks: {
      name: string;
      description: string;
      bankWords: string[];
      personalWords: string[];
    }[];
  };
};

const argUser = (() => {
  const i = process.argv.indexOf('--user');
  return i >= 0 ? process.argv[i + 1] : undefined;
})();

async function findOrCreateSet(
  em: EntityManager,
  name: string,
  description: string,
  createdBy: string | null,
) {
  const [found] = await em.query(
    `SELECT id FROM content_svc.vocabulary_sets
     WHERE name = $1 AND created_by IS NOT DISTINCT FROM $2::uuid`,
    [name, createdBy],
  );
  if (found) return { id: found.id as string, created: false };
  const [row] = await em.query(
    `INSERT INTO content_svc.vocabulary_sets (name, description, created_by)
     VALUES ($1, $2, $3) RETURNING id`,
    [name, description, createdBy],
  );
  return { id: row.id as string, created: true };
}

async function linkWords(em: EntityManager, setId: string, wordIds: string[]) {
  if (wordIds.length === 0) return 0;
  const res = await em.query(
    `INSERT INTO content_svc.vocabulary_set_items (set_id, vocabulary_id)
     SELECT $1, unnest($2::uuid[])
     ON CONFLICT DO NOTHING
     RETURNING vocabulary_id`,
    [setId, wordIds],
  );
  return res.length as number;
}

/** Từ kho chung (đã có hoặc vừa tạo) */
async function upsertBankWord(em: EntityManager, w: SeedWord, topicId: number) {
  const [found] = await em.query(
    `SELECT id FROM content_svc.vocabulary
     WHERE owner_id IS NULL AND deleted_at IS NULL
       AND LOWER(word) = LOWER($1) AND COALESCE(LOWER(part_of_speech), '') = LOWER($2)`,
    [w.word, w.pos],
  );
  if (found) return { id: found.id as string, created: false };
  const [row] = await em.query(
    `INSERT INTO content_svc.vocabulary
       (word, language, part_of_speech, pronunciation, meaning_vi, meaning_en, example_sentence,
        topic_id, difficulty, is_ai_generated, review_status)
     VALUES ($1, 'en', $2, $3, $4, $5, $6, $7, $8, false, 'approved') RETURNING id`,
    [w.word, w.pos, w.ipa, w.vi, w.en, w.example, topicId, w.level],
  );
  return { id: row.id as string, created: true };
}

async function seedPublic(em: EntityManager, data: SeedFile) {
  const topics: { id: number; code: string }[] = await em.query(
    `SELECT id, code FROM content_svc.vocab_topics`,
  );
  const topicId = new Map(topics.map((t) => [t.code, t.id]));

  let created = 0;
  let existing = 0;
  for (const set of data.sets) {
    const tid = topicId.get(set.topic);
    if (!tid) {
      console.warn(
        `⚠️  Bỏ qua bộ "${set.name}": chưa có chủ đề "${set.topic}" (chạy seed:taxonomy)`,
      );
      continue;
    }
    const ids: string[] = [];
    for (const w of set.words) {
      const r = await upsertBankWord(em, w, tid);
      ids.push(r.id);
      if (r.created) created++;
      else existing++;
    }
    const s = await findOrCreateSet(em, set.name, set.description, null);
    const linked = await linkWords(em, s.id, ids);
    console.log(
      `  ${s.created ? '＋' : '·'} ${set.name.padEnd(32)} ${set.words.length} từ (thêm ${linked} vào bộ)`,
    );
  }
  console.log(
    `✅ Kho chung: tạo mới ${created} từ, giữ nguyên ${existing} từ đã có.`,
  );
}

async function seedLearner(em: EntityManager, data: SeedFile, userId: string) {
  const d = data.demoLearner;

  // Từ cá nhân: chỉ học viên này thấy
  const personalId = new Map<string, string>();
  for (const w of d.personalWords) {
    const [found] = await em.query(
      `SELECT id FROM content_svc.vocabulary
       WHERE owner_id = $1 AND deleted_at IS NULL AND LOWER(word) = LOWER($2)`,
      [userId, w.word],
    );
    const id =
      found?.id ??
      (
        await em.query(
          `INSERT INTO content_svc.vocabulary
             (word, language, part_of_speech, meaning_vi, example_sentence, difficulty,
              is_ai_generated, review_status, owner_id)
           VALUES ($1, 'en', $2, $3, $4, 'B1', false, 'approved', $5) RETURNING id`,
          [w.word, w.pos || null, w.vi || null, w.example || null, userId],
        )
      )[0].id;
    personalId.set(w.word.toLowerCase(), id);
  }

  const bankIds = async (words: string[]) => {
    const rows: { id: string; word: string }[] = await em.query(
      `SELECT DISTINCT ON (LOWER(word)) id, word FROM content_svc.vocabulary
       WHERE owner_id IS NULL AND deleted_at IS NULL AND review_status = 'approved'
         AND LOWER(word) = ANY($1)
       ORDER BY LOWER(word), created_at`,
      [words.map((w) => w.toLowerCase())],
    );
    const missing = words.filter(
      (w) => !rows.some((r) => r.word.toLowerCase() === w.toLowerCase()),
    );
    if (missing.length)
      console.warn(`⚠️  Không có trong kho chung: ${missing.join(', ')}`);
    return rows.map((r) => r.id);
  };
  const personal = (words: string[]) =>
    words
      .map((w) => personalId.get(w.toLowerCase()))
      .filter((x): x is string => !!x);

  const nb = await findOrCreateSet(
    em,
    NOTEBOOK,
    'Từ bạn lưu khi xem lại bài làm',
    userId,
  );
  const nbLinked = await linkWords(em, nb.id, [
    ...personal(d.personalWords.map((w) => w.word)),
    ...(await bankIds(d.notebookBankWords)),
  ]);
  console.log(
    `  ${nb.created ? '＋' : '·'} ${NOTEBOOK.padEnd(32)} thêm ${nbLinked} từ`,
  );

  for (const deck of d.decks) {
    const s = await findOrCreateSet(em, deck.name, deck.description, userId);
    const linked = await linkWords(em, s.id, [
      ...(await bankIds(deck.bankWords)),
      ...personal(deck.personalWords),
    ]);
    console.log(
      `  ${s.created ? '＋' : '·'} ${deck.name.padEnd(32)} thêm ${linked} từ`,
    );
  }
  console.log(
    `✅ Dữ liệu riêng của học viên ${userId}: ${personalId.size} từ cá nhân.`,
  );
}

async function run() {
  if (argUser !== undefined && !UUID_RE.test(argUser)) {
    throw new Error(
      `--user phải là UUID của học viên (user_svc.users.id), nhận được "${argUser}"`,
    );
  }
  const data = JSON.parse(fs.readFileSync(FILE, 'utf-8')) as SeedFile;
  await AppDataSource.initialize();
  try {
    await AppDataSource.transaction(async (em) => {
      console.log('📚 Kho từ vựng công khai');
      await seedPublic(em, data);
      if (argUser) {
        console.log('🔒 Từ riêng của học viên');
        await seedLearner(em, data, argUser);
      }
    });
  } finally {
    await AppDataSource.destroy();
  }
}

run().catch((e) => {
  console.error('❌ Seed thất bại:', e);
  process.exit(1);
});
