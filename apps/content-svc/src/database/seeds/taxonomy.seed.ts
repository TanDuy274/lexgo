/**
 * Seed script — Taxonomy data cho content-svc.
 * Chạy bằng: ts-node -r tsconfig-paths/register src/database/seeds/taxonomy.seed.ts
 *
 * Script này idempotent: dùng INSERT ... ON CONFLICT DO NOTHING
 * nên có thể chạy nhiều lần mà không tạo dữ liệu trùng.
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../../.env.local') });
import { DataSource } from 'typeorm';

const DB_SCHEMA = 'content_svc';

async function seed() {
  const ds = new DataSource({
    type: 'postgres',
    url: process.env.DATABASE_URL,
    schema: DB_SCHEMA,
    entities: [],
    synchronize: false,
  });
  await ds.initialize();
  const q = ds.createQueryRunner();
  await q.connect();
  await q.startTransaction();

  try {
    // ─── Exams ───────────────────────────────────────────────
    await q.query(`
      INSERT INTO ${DB_SCHEMA}.exams (code, name, language, scoring_scale) VALUES
        ('TOEIC',  'TOEIC Listening & Reading', 'en', '10-990'),
        ('TOEFL',  'TOEFL iBT',                 'en', '0-120'),
        ('IELTS',  'IELTS Academic',             'en', '0-9')
      ON CONFLICT (code) DO NOTHING
    `);

    // ─── Parts (TOEIC) ────────────────────────────────────────
    await q.query(`
      INSERT INTO ${DB_SCHEMA}.parts (exam_id, code, name, skill, standard_question_count)
      SELECT e.id, v.code, v.name, v.skill, v.standard_question_count
      FROM (VALUES
        ('P1', 'Part 1 - Photographs',           'listening', 6),
        ('P2', 'Part 2 - Question-Response',     'listening', 25),
        ('P3', 'Part 3 - Conversations',         'listening', 39),
        ('P4', 'Part 4 - Short Talks',           'listening', 30),
        ('P5', 'Part 5 - Incomplete Sentences',  'reading',   30),
        ('P6', 'Part 6 - Text Completion',       'reading',   16),
        ('P7', 'Part 7 - Reading Comprehension', 'reading',   54)
      ) AS v(code, name, skill, standard_question_count)
      JOIN ${DB_SCHEMA}.exams e ON e.code = 'TOEIC'
      ON CONFLICT (exam_id, code) DO UPDATE 
      SET name = EXCLUDED.name, 
          skill = EXCLUDED.skill, 
          standard_question_count = EXCLUDED.standard_question_count
    `);

    // ─── QuestionTypes ────────────────────────────────────────
    await q.query(`
      INSERT INTO ${DB_SCHEMA}.question_types (code, name) VALUES
        ('single',     'Câu hỏi đơn'),
        ('group',      'Câu hỏi nhóm (thuộc passage)'),
        ('fill-blank', 'Điền vào chỗ trống')
      ON CONFLICT (code) DO NOTHING
    `);

    // ─── PassageTypes ─────────────────────────────────────────
    await q.query(`
      INSERT INTO ${DB_SCHEMA}.passage_types (code, name) VALUES
        ('conversation',  'Đoạn hội thoại'),
        ('article',       'Bài đọc'),
        ('monologue',     'Bài nói độc thoại'),
        ('email',         'Email / Thư tín'),
        ('notice',        'Thông báo'),
        ('advertisement', 'Quảng cáo'),
        ('form',          'Biểu mẫu / Form')
      ON CONFLICT (code) DO NOTHING
    `);

    // ─── QuestionFormats ──────────────────────────────────────
    await q.query(`
      INSERT INTO ${DB_SCHEMA}.question_formats (code, name) VALUES
        ('main-idea',              'Ý chính'),
        ('detail',                 'Chi tiết cụ thể'),
        ('inference',              'Suy luận'),
        ('vocabulary-in-context',  'Từ vựng trong ngữ cảnh'),
        ('purpose',                'Mục đích / Ý định'),
        ('not-stated',             'Không được đề cập'),
        ('grammar-tense',          'Ngữ pháp - Thì động từ'),
        ('grammar-part-of-speech', 'Ngữ pháp - Từ loại'),
        ('grammar-conjunction',    'Ngữ pháp - Liên từ / Giới từ')
      ON CONFLICT (code) DO NOTHING
    `);

    // ─── GrammarTopics ────────────────────────────────────────
    await q.query(`
      INSERT INTO ${DB_SCHEMA}.grammar_topics (code, name, language, review_status) VALUES
        ('tense',           'Thì động từ',              'vi', 'approved'),
        ('part-of-speech',  'Từ loại',                  'vi', 'approved'),
        ('conjunction',     'Liên từ - Giới từ',        'vi', 'approved'),
        ('agreement',       'Hòa hợp chủ - động từ',   'vi', 'approved'),
        ('relative-clause', 'Mệnh đề quan hệ',          'vi', 'approved'),
        ('conditional',     'Câu điều kiện',            'vi', 'approved'),
        ('passive',         'Câu bị động',              'vi', 'approved'),
        ('comparison',      'So sánh',                  'vi', 'approved'),
        ('modal',           'Động từ khiếm khuyết',     'vi', 'approved'),
        ('inversion',       'Đảo ngữ',                  'vi', 'approved')
      ON CONFLICT (code) DO NOTHING
    `);

    // ─── VocabTopics ──────────────────────────────────────────
    await q.query(`
      INSERT INTO ${DB_SCHEMA}.vocab_topics (code, name, language, review_status) VALUES
        ('business',    'Kinh doanh',    'vi', 'approved'),
        ('office',      'Văn phòng',     'vi', 'approved'),
        ('finance',     'Tài chính',     'vi', 'approved'),
        ('travel',      'Du lịch',       'vi', 'approved'),
        ('health',      'Sức khỏe',      'vi', 'approved'),
        ('technology',  'Công nghệ',     'vi', 'approved'),
        ('marketing',   'Marketing',     'vi', 'approved'),
        ('hr',          'Nhân sự',       'vi', 'approved'),
        ('logistics',   'Vận chuyển',    'vi', 'approved'),
        ('legal',       'Pháp lý',       'vi', 'approved'),
        ('environment', 'Môi trường',    'vi', 'approved'),
        ('dining',      'Ẩm thực',       'vi', 'approved')
      ON CONFLICT (code) DO NOTHING
    `);

    await q.commitTransaction();
    console.log('✅ Taxonomy seed completed successfully.');
  } catch (err) {
    await q.rollbackTransaction();
    console.error('❌ Seed failed:', err);
    process.exit(1);
  } finally {
    await q.release();
    await ds.destroy();
  }
}

seed();
