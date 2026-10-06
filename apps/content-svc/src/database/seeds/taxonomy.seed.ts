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
    // Theo docs/chuan_de_toeic_lr.md §3. label_en dùng để ghép
    // "Questions X–Y refer to the following {label_en}." theo vị trí câu trong đề.
    await q.query(`
      INSERT INTO ${DB_SCHEMA}.passage_types (code, name, label_en, applicable_parts) VALUES
        ('conversation',         'Hội thoại',                'conversation',          '{3}'),
        ('announcement',         'Thông báo',                'announcement',          '{4,6,7}'),
        ('telephone-message',    'Tin nhắn thoại',           'telephone message',     '{4}'),
        ('broadcast',            'Bản tin',                  'broadcast',             '{4}'),
        ('talk',                 'Bài nói',                  'talk',                  '{4}'),
        ('excerpt-from-meeting', 'Trích cuộc họp',           'excerpt from a meeting','{4}'),
        ('tour-information',     'Thông tin tham quan',      'tour information',      '{4}'),
        ('introduction',         'Lời giới thiệu',           'introduction',          '{4}'),
        ('instructions',         'Hướng dẫn',                'instructions',          '{4,6,7}'),
        ('advertisement',        'Quảng cáo',                'advertisement',         '{4,6,7}'),
        ('email',                'Email',                    'e-mail',                '{6,7}'),
        ('letter',               'Thư',                      'letter',                '{6,7}'),
        ('memo',                 'Bản ghi nhớ',              'memo',                  '{6,7}'),
        ('notice',               'Thông báo niêm yết',       'notice',                '{6,7}'),
        ('article',              'Bài báo',                  'article',               '{6,7}'),
        ('form',                 'Biểu mẫu',                 'form',                  '{7}'),
        ('invoice',              'Hóa đơn',                  'invoice',               '{7}'),
        ('schedule',             'Lịch trình',               'schedule',              '{7}'),
        ('web-page',             'Trang web',                'Web page',              '{7}'),
        ('review',               'Bài đánh giá',             'review',                '{7}'),
        ('text-message-chain',   'Chuỗi tin nhắn',           'text-message chain',    '{7}'),
        ('online-chat',          'Trò chuyện trực tuyến',    'online chat discussion','{7}'),
        ('information',          'Thông tin',                'information',           '{6,7}'),
        ('coupon',               'Phiếu giảm giá',           'coupon',                '{7}'),
        ('pamphlet',             'Tờ gấp giới thiệu',        'pamphlet',              '{7}'),
        ('flyer',                'Tờ rơi',                   'flyer',                 '{7}'),
        ('meeting-minutes',      'Biên bản cuộc họp',        'meeting minutes',       '{7}'),
        -- Có trong các đề mẫu Lexgo Test 2–4 (data/final_*.json)
        ('chart',                'Biểu đồ',                  'chart',                 '{7}'),
        ('press-release',        'Thông cáo báo chí',        'press release',         '{7}'),
        ('agenda',               'Chương trình nghị sự',     'agenda',                '{7}'),
        ('invitation',           'Thư mời',                  'invitation',            '{7}'),
        ('employee-handbook',    'Sổ tay nhân viên',         'employee handbook',     '{7}'),
        ('programme',            'Chương trình',             'programme',             '{7}')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, label_en = EXCLUDED.label_en,
        applicable_parts = EXCLUDED.applicable_parts
    `);
    // Seed cũ tự tạo loại 'text' cho mọi đoạn văn; bỏ khi không còn nhóm nào dùng
    await q.query(`
      DELETE FROM ${DB_SCHEMA}.passage_types pt WHERE pt.code = 'text'
        AND NOT EXISTS (SELECT 1 FROM ${DB_SCHEMA}.passages p WHERE p.type_id = pt.id)
    `);

    // ─── QuestionFormats (dạng câu) ───────────────────────────
    // Dạng đặc biệt của định dạng mới (graphic, hàm ý, chèn câu, nối văn bản) để kiểm tra
    // khung đề (vd. mỗi nhóm Part 6 có đúng 1 câu sentence-insertion) và để thống kê.
    await q.query(`
      INSERT INTO ${DB_SCHEMA}.question_formats (code, name) VALUES
        ('graphic',                'Câu có graphic'),
        ('implied-meaning',        'Câu hàm ý (trích lời nói)'),
        ('sentence-insertion',     'Chèn câu'),
        ('cross-reference',        'Nối thông tin nhiều văn bản'),
        ('not-true',               'Câu NOT / điều không đúng'),
        ('grammar',                'Ngữ pháp'),
        ('vocabulary',             'Từ vựng'),
        ('main-idea',              'Ý chính / mục đích'),
        ('detail',                 'Chi tiết'),
        ('inference',              'Suy luận'),
        ('vocabulary-in-context',  'Từ đồng nghĩa trong ngữ cảnh')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
    `);
    // Dạng câu riêng của Part 1 (theo tranh) và Part 2 (theo câu hỏi), cho năng lực Listening theo dạng câu.
    // Part 2 tự gắn khi lưu câu (modules/questions/listening-formats.ts), Part 1 do AI gắn (fill_bank_labels.py).
    await q.query(`
      INSERT INTO ${DB_SCHEMA}.question_formats (code, name, part_id)
      SELECT v.code, v.name, p.id
        FROM (VALUES
          ('photo-one-person',      'Tranh một người',            'P1'),
          ('photo-people',          'Tranh nhiều người',          'P1'),
          ('photo-scene',           'Tranh cảnh vật, đồ vật',     'P1'),
          ('wh-question',           'Câu hỏi Wh-',                'P2'),
          ('yes-no-question',       'Câu hỏi Yes/No',             'P2'),
          ('tag-negative-question', 'Câu hỏi đuôi / phủ định',    'P2'),
          ('choice-question',       'Câu hỏi lựa chọn (A or B)',  'P2'),
          ('request-suggestion',    'Đề nghị / yêu cầu / gợi ý',  'P2'),
          ('statement',             'Câu trần thuật',             'P2')
        ) AS v(code, name, part)
        JOIN ${DB_SCHEMA}.parts p ON p.code = v.part
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, part_id = EXCLUDED.part_id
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
