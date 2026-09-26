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
      INSERT INTO ${DB_SCHEMA}.exams (code, name, language, scoring_scale, intro_text, intro_audio_url) VALUES
        ('TOEIC',  'TOEIC Listening & Reading', 'en', '10-990', 'Welcome to the TOEIC Listening and Reading test. In this test, you will be asked to demonstrate how well you understand spoken and written English.', 'http://localhost:9000/media/intro/intro.mp3'),
        ('TOEFL',  'TOEFL iBT',                 'en', '0-120', NULL, NULL),
        ('IELTS',  'IELTS Academic',             'en', '0-9', NULL, NULL)
      ON CONFLICT (code) DO UPDATE SET intro_text = EXCLUDED.intro_text, intro_audio_url = EXCLUDED.intro_audio_url
    `);

    // ─── Parts (TOEIC) ────────────────────────────────────────
    await q.query(`
      INSERT INTO ${DB_SCHEMA}.parts (exam_id, code, name, skill, standard_question_count, direction_text, direction_audio_url)
      SELECT e.id, v.code, v.name, v.skill, v.standard_question_count, v.direction_text, v.direction_audio_url
      FROM (VALUES
        ('P1', 'Part 1 - Photographs',           'listening', 6, 'Directions: For each question in this part, you will hear four statements about a picture in your test book. When you hear the statements, you must select the one statement that best describes what you see in the picture.', 'http://localhost:9000/media/directions/directions_part1.mp3'),
        ('P2', 'Part 2 - Question-Response',     'listening', 25, 'Directions: You will hear a question or statement and three responses spoken in English. They will not be printed in your test book and will be spoken only one time. Select the best response to the question or statement.', 'http://localhost:9000/media/directions/directions_part2.mp3'),
        ('P3', 'Part 3 - Conversations',         'listening', 39, 'Directions: You will hear some conversations between two or more people. You will be asked to answer three questions about what the speakers say in each conversation. Select the best response to each question.', 'http://localhost:9000/media/directions/directions_part3.mp3'),
        ('P4', 'Part 4 - Short Talks',           'listening', 30, 'Directions: You will hear some talks given by a single speaker. You will be asked to answer three questions about what the speaker says in each talk. Select the best response to each question.', 'http://localhost:9000/media/directions/directions_part4.mp3'),
        ('P5', 'Part 5 - Incomplete Sentences',  'reading',   30, 'Directions: A word or phrase is missing in each of the sentences below. Four answer choices are given below each sentence. Select the best answer to complete the sentence.', NULL),
        ('P6', 'Part 6 - Text Completion',       'reading',   16, 'Directions: Read the texts that follow. A word, phrase, or sentence is missing in parts of each text. Four answer choices for each question are given below the text. Select the best answer to complete the text.', NULL),
        ('P7', 'Part 7 - Reading Comprehension', 'reading',   54, 'Directions: In this part you will read a selection of texts, such as magazine and newspaper articles, e-mails, and instant messages. Each text or set of texts is followed by several questions. Select the best answer for each question.', NULL)
      ) AS v(code, name, skill, standard_question_count, direction_text, direction_audio_url)
      JOIN ${DB_SCHEMA}.exams e ON e.code = 'TOEIC'
      ON CONFLICT (exam_id, code) DO UPDATE 
      SET name = EXCLUDED.name, 
          skill = EXCLUDED.skill, 
          standard_question_count = EXCLUDED.standard_question_count,
          direction_text = EXCLUDED.direction_text,
          direction_audio_url = EXCLUDED.direction_audio_url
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
        ('grammar-conjunction',    'Ngữ pháp - Liên từ / Giới từ'),
        -- Part 5/6: câu ngữ pháp (gắn thêm chủ đề ngữ pháp) hoặc câu từ vựng (vocabulary-in-context + chủ đề từ vựng)
        ('grammar',                'Ngữ pháp')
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
