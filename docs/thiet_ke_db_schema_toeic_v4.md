# Thiết kế DB Schema (bản hoàn chỉnh) — Nền tảng luyện thi TOEIC ứng dụng AI Agent & Learning Analytics

> Bản tổng hợp cuối, viết thẳng bằng `CREATE TABLE` để bắt đầu code từ đầu (không có lịch sử `ALTER TABLE`).
> Phạm vi triển khai thực tế: **TOEIC LR trước**, đã chuẩn bị sẵn chỗ neo cho **TOEIC SW** và các kỳ thi khác (IELTS, HSK, JLPT...) mà không cần thiết kế lại các domain lớn.

---

## 0. Nguyên tắc thiết kế

- PostgreSQL, bật extension `pgvector` cho các cột embedding phục vụ RAG.
- Chia theo domain, ánh xạ với kiến trúc microservices (User, Content, Practice, Analytics, AI, Admin). Có thể gộp 1 database, tách bằng Postgres schema (`user_svc.`, `content_svc.`, `practice_svc.`, `analytics_svc.`, `ai_svc.`) để sau này tách microservice thật dễ hơn.
- Mọi bảng: `id UUID PRIMARY KEY DEFAULT gen_random_uuid()` (trừ bảng lookup nhỏ dùng `SERIAL`), `created_at`, và `deleted_at` (soft-delete) ở các bảng nghiệp vụ quan trọng.
- **Đa kỳ thi được thiết kế ngay từ đầu** (không phải thêm sau): mọi thứ đặc thù theo kỳ thi quy về bảng `exams`; TOEIC LR và TOEIC SW dùng chung 1 dòng `exams` (cùng thương hiệu, cùng `grammar_topics`/`vocab_topics`), phân biệt nhau ở `parts`/`question_types`.
- **Taxonomy chuẩn hóa** (`grammar_topics`, `vocab_topics`, `passage_types`, `question_formats`, `question_types`) dùng bảng lookup có `code` (slug ổn định) + `name` (hiển thị), có `review_status` để duyệt khi AI đề xuất giá trị mới — tránh dữ liệu bẩn kiểu "Verb Tense"/"Tense"/"Verb tense".
- **Versioning câu hỏi**: nội dung/đáp án câu hỏi có thể bị sửa sau khi đã có người làm bài. Dùng `question_revisions` snapshot bất biến, `attempt_answers` neo vào đúng version đã làm — không để lịch sử làm bài bị sai lệch âm thầm khi admin sửa câu hỏi.
- **Chốt embedding model TRƯỚC khi tạo bảng có cột `VECTOR(n)`**: dimension của cột vector phải khớp chính xác với model embedding sẽ dùng (vd `text-embedding-3-small`/`ada-002` = 1536, `all-MiniLM-L6-v2` = 384, Gemini `text-embedding-004` = 768). Đổi model sau khi đã có dữ liệu = phải migrate lại toàn bộ embedding đã sinh, nên đây là quyết định cần chốt ở bước thiết kế, không phải lúc code AI service.
- **FK giữa các domain (schema) khác nhau chỉ là "soft reference" (không có `REFERENCES` vật lý)**: các cột như `user_id`, `question_id` khi tham chiếu sang bảng ở domain khác (vd `practice_svc.attempts.user_id` → `user_svc.users`) cố tình không khai báo `FOREIGN KEY` để việc tách microservice/database riêng sau này không phải gỡ constraint. Ràng buộc toàn vẹn cho các cột này do tầng ứng dụng (service) đảm nhiệm. Trong cùng 1 domain, vẫn dùng `REFERENCES` đầy đủ như bình thường.

---

## 1. Domain: Exam & Taxonomy nền tảng (`content_svc`)

Đặt trước tiên vì các domain khác đều tham chiếu tới đây.

```sql
-- Kỳ thi là entity gốc, mọi thứ đặc thù theo kỳ thi quy về đây
CREATE TABLE exams (
    id SERIAL PRIMARY KEY,
    code VARCHAR(20) UNIQUE NOT NULL,   -- TOEIC, IELTS, HSK3, JLPT_N2, MOS_EXCEL
    name VARCHAR(100) NOT NULL,
    language VARCHAR(10) NOT NULL,      -- en, zh, ja
    scoring_scale VARCHAR(50)           -- mô tả thang điểm: '10-990 step5 (LR)', '0-200 (SW)', 'band_0-9'
);

-- Part/Section của từng kỳ thi. TOEIC LR: P1..P7 (skill=listening/reading).
-- TOEIC SW: S1..S6 (speaking), W1..W3 (writing). IELTS sau này: L/R/W/S.
CREATE TABLE parts (
    id SERIAL PRIMARY KEY,
    exam_id INT REFERENCES exams(id) NOT NULL,
    code VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    skill VARCHAR(20) NOT NULL,         -- listening, reading, writing, speaking
    UNIQUE (exam_id, code)
);

-- Loại đoạn văn/hội thoại — lookup mở rộng được, không dùng ENUM cứng
CREATE TABLE passage_types (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,   -- conversation, email, notice, article, advertisement, letter, talk, memo...
    name VARCHAR(100) NOT NULL,
    applicable_parts INT[]              -- vd part 3,4 dùng conversation/talk; part 6,7 dùng email/notice/article
);

-- Loại câu hỏi (đủ rộng cho cả LR trắc nghiệm lẫn SW dạng viết/nói/dictation)
CREATE TABLE question_types (
    id SERIAL PRIMARY KEY,
    code VARCHAR(30) UNIQUE NOT NULL,   -- multiple_choice, dictation, fill_blank, matching, true_false_ng,
                                         -- read_aloud, describe_picture, respond_question, respond_with_info,
                                         -- propose_solution, write_sentence_from_picture, respond_email, opinion_essay
    name VARCHAR(100) NOT NULL          -- nhãn hiển thị cho admin UI, ví dụ "Multiple Choice", "Dictation"
);

-- "Dạng bài" (kỹ năng làm bài) — trục phân tích RIÊNG so với grammar/vocab topic.
-- Học viên có thể yếu ở 1 DẠNG cụ thể dù ngữ pháp/từ vựng ổn (vd sai Matching Headings dù hiểu hết từ vựng).
CREATE TABLE question_formats (
    id SERIAL PRIMARY KEY,
    part_id INT REFERENCES parts(id),
    code VARCHAR(50) UNIQUE NOT NULL,   -- main_idea, detail, inference, vocab_in_context,
                                         -- sentence_insertion, matching_headings, true_false_not_given...
    name VARCHAR(150) NOT NULL,
    description TEXT
);

-- Chuẩn hóa taxonomy ngữ pháp/từ vựng — gắn theo NGÔN NGỮ (không phải theo exam),
-- vì ngữ pháp tiếng Anh dùng chung được cho cả TOEIC và IELTS.
CREATE TABLE grammar_topics (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,   -- slug cố định: verb_tense, subject_verb_agreement...
    name VARCHAR(100) NOT NULL,
    language VARCHAR(10) NOT NULL DEFAULT 'en',
    parent_id INT REFERENCES grammar_topics(id),   -- phân cấp: Verb Tense > Present Perfect
    review_status VARCHAR(20) DEFAULT 'approved'   -- 'pending' nếu AI đề xuất topic mới, cần admin duyệt
        CHECK (review_status IN ('pending', 'approved', 'rejected')),
    created_at TIMESTAMP DEFAULT now()
);

CREATE TABLE vocab_topics (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,   -- business, travel, phrasal_verbs...
    name VARCHAR(100) NOT NULL,
    language VARCHAR(10) NOT NULL DEFAULT 'en',
    review_status VARCHAR(20) DEFAULT 'approved'
        CHECK (review_status IN ('pending', 'approved', 'rejected')),
    created_at TIMESTAMP DEFAULT now()
);
```

**Seed tối thiểu để chạy TOEIC LR:** 1 dòng `exams` (code='TOEIC'), 7 dòng `parts` (P1..P7, skill listening/reading), vài dòng `passage_types`/`question_types`/`question_formats` theo thực tế đề thi.

---

## 2. Domain: User & Auth (`user_svc`)

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255),
    avatar_url TEXT,
    status VARCHAR(20) DEFAULT 'active'
        CHECK (status IN ('active', 'banned', 'pending_verify')),
    created_at TIMESTAMP DEFAULT now(),
    updated_at TIMESTAMP DEFAULT now(),
    deleted_at TIMESTAMP
);

CREATE TABLE roles (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL       -- student, admin, content_manager
);

-- RBAC chi tiết: permission độc lập, role chỉ là tập hợp permission
CREATE TABLE permissions (
    id SERIAL PRIMARY KEY,
    code VARCHAR(100) UNIQUE NOT NULL,     -- question.create, question.approve, test.publish, user.ban, vocabulary.edit...
    description VARCHAR(255)
);

CREATE TABLE role_permissions (
    role_id INT REFERENCES roles(id) ON DELETE CASCADE,
    permission_id INT REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE user_roles (
    user_id UUID REFERENCES users(id),
    role_id INT REFERENCES roles(id),
    PRIMARY KEY (user_id, role_id)
);

CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT now()
);

-- Mục tiêu điểm tách khỏi users vì mỗi kỳ thi thang điểm khác nhau,
-- và 1 user có thể ôn nhiều kỳ thi cùng lúc (TOEIC LR + SW chẳng hạn)
CREATE TABLE user_exam_goals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) NOT NULL,
    exam_id INT REFERENCES exams(id) NOT NULL,
    target_score VARCHAR(20),              -- lưu dạng string vì thang điểm khác nhau: "900", "7.5", "HSK5"
    current_level VARCHAR(20),              -- ước lượng ban đầu: beginner/intermediate/advanced
    target_date DATE,
    created_at TIMESTAMP DEFAULT now(),
    UNIQUE (user_id, exam_id)
);
```

---

## 3. Domain: Content — câu hỏi, đề thi (`content_svc`)

```sql
CREATE TABLE tests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_id INT REFERENCES exams(id) NOT NULL,
    title VARCHAR(255) NOT NULL,
    type VARCHAR(20) NOT NULL,          -- full_test, mini_test, part_practice
    total_questions INT,
    duration_minutes INT,
    is_ai_generated BOOLEAN DEFAULT false,
    status VARCHAR(20) DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'archived')),
    created_by UUID,
    created_at TIMESTAMP DEFAULT now(),
    deleted_at TIMESTAMP
);

CREATE TABLE passages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    part_id INT REFERENCES parts(id),
    type_id INT REFERENCES passage_types(id),
    content TEXT,
    audio_url TEXT,
    transcript TEXT,
    image_url TEXT
);

CREATE TABLE questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    passage_id UUID REFERENCES passages(id) NULL,
    part_id INT REFERENCES parts(id) NOT NULL,
    question_type_id INT REFERENCES question_types(id) NOT NULL,
    content TEXT NOT NULL,
    audio_url TEXT,
    difficulty VARCHAR(20),             -- easy, medium, hard
    explanation TEXT,
    current_version_no INT NOT NULL DEFAULT 1,   -- xem question_revisions bên dưới
    is_ai_generated BOOLEAN DEFAULT false,
    review_status VARCHAR(20) DEFAULT 'pending'
        CHECK (review_status IN ('pending', 'approved', 'rejected')),
    reviewed_by UUID,
    embedding VECTOR(1536),             -- RAG retrieval theo nội dung câu hỏi
                                         -- 1536 = dimension của OpenAI text-embedding-3-small/ada-002.
                                         -- ĐỔI SỐ NÀY nếu chọn model khác (vd all-MiniLM-L6-v2 = 384, Gemini text-embedding-004 = 768) — xem mục 0.
    created_at TIMESTAMP DEFAULT now(),
    deleted_at TIMESTAMP
);

-- Snapshot bất biến mỗi khi nội dung/đáp án câu hỏi thay đổi.
-- Ứng dụng PHẢI insert 1 dòng mới ở đây (và tăng questions.current_version_no) mỗi lần sửa
-- content/explanation/choices — không update trực tiếp questions mà mất lịch sử.
CREATE TABLE question_revisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID REFERENCES questions(id) ON DELETE CASCADE,
    version_no INT NOT NULL,
    content TEXT NOT NULL,
    audio_url TEXT,
    explanation TEXT,
    choices_snapshot JSONB,             -- [{"label":"A","content":"...","is_correct":true}, ...]
    created_at TIMESTAMP DEFAULT now(),
    created_by UUID,
    UNIQUE (question_id, version_no)
);

-- Bảng choices vẫn giữ để phục vụ UI hiện tại (edit/hiển thị câu hỏi mới nhất).
-- Trạng thái "đã làm bài trả lời gì, đúng/sai theo version nào" luôn tra qua question_revisions, không tra qua bảng này.
CREATE TABLE choices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID REFERENCES questions(id) ON DELETE CASCADE,
    label CHAR(1) NOT NULL,             -- A, B, C, D
    content TEXT NOT NULL,
    is_correct BOOLEAN DEFAULT false
);

CREATE TABLE test_questions (
    test_id UUID REFERENCES tests(id) ON DELETE CASCADE,
    question_id UUID REFERENCES questions(id),
    order_no INT,
    PRIMARY KEY (test_id, question_id)
);

-- Many-to-many: 1 câu hỏi có thể liên quan nhiều chủ đề ngữ pháp / dạng bài cùng lúc
CREATE TABLE question_grammar_topics (
    question_id UUID REFERENCES questions(id) ON DELETE CASCADE,
    topic_id INT REFERENCES grammar_topics(id),
    PRIMARY KEY (question_id, topic_id)
);

CREATE TABLE question_vocab_topics (
    question_id UUID REFERENCES questions(id) ON DELETE CASCADE,
    topic_id INT REFERENCES vocab_topics(id),
    PRIMARY KEY (question_id, topic_id)
);

CREATE TABLE question_question_formats (
    question_id UUID REFERENCES questions(id) ON DELETE CASCADE,
    format_id INT REFERENCES question_formats(id),
    PRIMARY KEY (question_id, format_id)
);
```

**Ràng buộc toàn vẹn `tests.exam_id` ↔ `parts.exam_id` của câu hỏi trong test** — Postgres không hỗ trợ CHECK constraint xuyên bảng, nên dùng trigger để chặn việc lỡ gán câu hỏi Speaking vào 1 test khai báo TOEIC LR:

```sql
CREATE OR REPLACE FUNCTION check_test_question_exam_match() RETURNS TRIGGER AS $$
DECLARE
    v_test_exam_id INT;
    v_question_exam_id INT;
BEGIN
    SELECT exam_id INTO v_test_exam_id FROM tests WHERE id = NEW.test_id;
    SELECT p.exam_id INTO v_question_exam_id
    FROM questions q JOIN parts p ON q.part_id = p.id
    WHERE q.id = NEW.question_id;

    IF v_test_exam_id IS DISTINCT FROM v_question_exam_id THEN
        RAISE EXCEPTION 'Question % (exam_id=%) không cùng kỳ thi với Test % (exam_id=%)',
            NEW.question_id, v_question_exam_id, NEW.test_id, v_test_exam_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_test_question_exam_match
BEFORE INSERT OR UPDATE ON test_questions
FOR EACH ROW EXECUTE FUNCTION check_test_question_exam_match();
```

---

## 4. Domain: Vocabulary (`content_svc`)

```sql
CREATE TABLE vocabulary (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    word VARCHAR(100) NOT NULL,
    language VARCHAR(10) NOT NULL DEFAULT 'en',
    part_of_speech VARCHAR(20),
    pronunciation VARCHAR(100),         -- IPA (en) / pinyin (zh) / romaji (ja)
    audio_url TEXT,
    meaning_vi TEXT,
    meaning_en TEXT,
    example_sentence TEXT,
    topic_id INT REFERENCES vocab_topics(id),
    difficulty VARCHAR(20),
    is_ai_generated BOOLEAN DEFAULT false,
    review_status VARCHAR(20) DEFAULT 'approved'
        CHECK (review_status IN ('pending', 'approved', 'rejected')),
    embedding VECTOR(1536),             -- phải cùng dimension với embedding của questions (cùng model) — xem mục 0.
    created_at TIMESTAMP DEFAULT now(),
    deleted_at TIMESTAMP
);

-- Câu hỏi Part 5/6/7 thường "test" một từ vựng cụ thể — giúp AI phân tích lỗi sai đến đúng từng từ
CREATE TABLE question_vocabulary (
    question_id UUID REFERENCES questions(id) ON DELETE CASCADE,
    vocabulary_id UUID REFERENCES vocabulary(id),
    PRIMARY KEY (question_id, vocabulary_id)
);

-- Theo dõi mức độ ghi nhớ từng từ theo user — nền tảng cho flashcard/spaced-repetition
CREATE TABLE user_vocabulary_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    vocabulary_id UUID REFERENCES vocabulary(id),
    mastery_level VARCHAR(20) DEFAULT 'new',  -- new, learning, reviewing, mastered
    correct_count INT DEFAULT 0,
    wrong_count INT DEFAULT 0,
    next_review_at TIMESTAMP,                  -- spaced repetition (kiểu SM-2)
    last_reviewed_at TIMESTAMP,
    UNIQUE (user_id, vocabulary_id)
);

-- Tùy chọn: học theo bộ từ dựng sẵn (vd "600 từ vựng TOEIC")
CREATE TABLE vocabulary_sets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    created_by UUID
);

CREATE TABLE vocabulary_set_items (
    set_id UUID REFERENCES vocabulary_sets(id) ON DELETE CASCADE,
    vocabulary_id UUID REFERENCES vocabulary(id),
    order_no INT,
    PRIMARY KEY (set_id, vocabulary_id)
);
```

---

## 5. Domain: Practice / Attempt (`practice_svc`)

```sql
CREATE TABLE attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    test_id UUID NOT NULL,
    mode VARCHAR(20) NOT NULL,          -- full_test, mini_test, part_practice
    time_limit_seconds INT,             -- NULL = không giới hạn; user tự chọn thời gian làm bài
    started_at TIMESTAMP DEFAULT now(),
    submitted_at TIMESTAMP,
    status VARCHAR(20) DEFAULT 'in_progress'
        CHECK (status IN ('in_progress', 'submitted', 'abandoned'))
);

CREATE TABLE attempt_answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id UUID REFERENCES attempts(id) ON DELETE CASCADE,
    question_id UUID NOT NULL,
    question_revision_id UUID REFERENCES question_revisions(id),  -- neo đúng version đã làm, tránh sai lệch khi câu hỏi bị sửa sau
    selected_choice_id UUID,            -- dùng cho multiple_choice (LR)
    answer_text TEXT,                   -- dùng cho Writing / dictation
    answer_audio_url TEXT,              -- dùng cho Speaking
    is_correct BOOLEAN,                 -- chỉ có ý nghĩa với multiple_choice/dictation; NULL với Speaking/Writing
    time_spent_seconds INT,
    created_at TIMESTAMP DEFAULT now()
);

-- Chấm điểm theo rubric cho Speaking/Writing — khác hẳn is_correct boolean của LR
CREATE TABLE attempt_answer_gradings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_answer_id UUID REFERENCES attempt_answers(id) ON DELETE CASCADE,
    grader_type VARCHAR(20) NOT NULL CHECK (grader_type IN ('ai', 'human')),
    grader_id UUID,
    raw_score NUMERIC(4,2),             -- điểm thô theo thang câu hỏi (TOEIC SW: 0-3 / 0-4 / 0-5 tùy loại câu)
    max_raw_score NUMERIC(4,2),
    criteria_scores JSONB,              -- {"pronunciation":3,"grammar":2,"content":3}
    feedback TEXT,
    graded_at TIMESTAMP DEFAULT now()
);

-- Quy đổi tổng điểm thô -> điểm scaled (theo công bố chính thức ETS), không hardcode công thức trong code
CREATE TABLE score_conversion_tables (
    id SERIAL PRIMARY KEY,
    exam_id INT REFERENCES exams(id),
    skill VARCHAR(20) NOT NULL,         -- listening, reading, speaking, writing
    raw_score_min NUMERIC(5,2) NOT NULL,
    raw_score_max NUMERIC(5,2) NOT NULL,
    scaled_score INT NOT NULL,
    CHECK (raw_score_min <= raw_score_max)
    -- LƯU Ý: Postgres không tiện chặn các khoảng (raw_score_min, raw_score_max) bị CHỒNG LẤN
    -- nhau bằng CHECK thông thường (cần EXCLUDE constraint + extension btree_gist).
    -- Ở quy mô bảng seed nhỏ, đơn giản nhất là validate chồng lấn ở tầng admin/seed script
    -- trước khi insert, thay vì thêm extension chỉ cho 1 bảng nhỏ này.
);

-- Điểm cuối cùng của 1 attempt, theo từng kỹ năng — thay cho cột cứng total_score/listening_score/reading_score
-- vì mỗi kỳ thi/kỹ năng có thang điểm khác nhau (TOEIC LR: 5-495/skill, TOEIC SW: 0-200/skill, IELTS: band 0-9)
CREATE TABLE attempt_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id UUID REFERENCES attempts(id) ON DELETE CASCADE,
    skill VARCHAR(20) NOT NULL,         -- listening, reading, writing, speaking, overall
    score NUMERIC(6,2),
    max_score NUMERIC(6,2),
    UNIQUE (attempt_id, skill)
);
```

---

## 6. Domain: Learning Analytics (`analytics_svc`)

```sql
-- Thống kê theo chủ đề ngữ pháp/từ vựng
CREATE TABLE user_skill_stats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    part_id INT NOT NULL,
    grammar_topic_id INT REFERENCES grammar_topics(id),   -- NULL nếu dòng này thống kê theo vocab_topic
    vocab_topic_id INT REFERENCES vocab_topics(id),
    total_attempts INT DEFAULT 0,
    total_correct INT DEFAULT 0,
    accuracy NUMERIC(5,2),
    last_updated TIMESTAMP DEFAULT now(),
    UNIQUE (user_id, part_id, grammar_topic_id, vocab_topic_id)
);

-- Thống kê theo DẠNG BÀI (trục khác — kỹ thuật làm bài, không phải kiến thức ngôn ngữ)
CREATE TABLE user_format_stats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    format_id INT REFERENCES question_formats(id),
    total_attempts INT DEFAULT 0,
    total_correct INT DEFAULT 0,
    accuracy NUMERIC(5,2),
    last_updated TIMESTAMP DEFAULT now(),
    UNIQUE (user_id, format_id)
);

CREATE TABLE score_predictions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    exam_id INT REFERENCES exams(id),
    predicted_scores JSONB,             -- {"listening":420,"reading":390,"total":810} — linh hoạt theo số kỹ năng của từng exam
    model_version VARCHAR(50),
    predicted_at TIMESTAMP DEFAULT now()
);
```

`user_skill_stats`/`user_format_stats` nên được cập nhật qua **message queue (RabbitMQ)** mỗi khi có `attempt` submit — đúng kiến trúc "Queue xử lý bất đồng bộ" đã đề xuất.

---

## 7. Domain: AI Agent / RAG (`ai_svc`)

```sql
CREATE TABLE ai_error_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_answer_id UUID NOT NULL,
    user_id UUID NOT NULL,
    error_type VARCHAR(100),            -- vd: nhầm thì động từ, sai từ vựng đồng nghĩa
    ai_explanation TEXT,
    retrieved_context_ids UUID[],       -- id các passage/question/vocabulary dùng làm context RAG
    model_used VARCHAR(50),
    created_at TIMESTAMP DEFAULT now()
);

CREATE TABLE learning_roadmaps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    exam_id INT REFERENCES exams(id),
    goal_score VARCHAR(20),
    generated_plan JSONB,               -- danh sách milestone/tuần học do AI sinh
    status VARCHAR(20) DEFAULT 'active'
        CHECK (status IN ('active', 'completed', 'replaced')),
    created_at TIMESTAMP DEFAULT now()
);

CREATE TABLE recommendation_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    recommended_test_id UUID,
    reason TEXT,                        -- lý do AI gợi ý (explainability)
    was_accepted BOOLEAN,               -- user có làm theo gợi ý không -> đánh giá hiệu quả AI Agent
    created_at TIMESTAMP DEFAULT now()
);

CREATE TABLE ai_generation_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_type VARCHAR(50),                -- generate_question, generate_explanation, generate_roadmap, grade_writing, grade_speaking
    input_payload JSONB,
    output_payload JSONB,
    status VARCHAR(20) DEFAULT 'queued'
        CHECK (status IN ('queued', 'processing', 'done', 'failed')),
    created_at TIMESTAMP DEFAULT now(),
    finished_at TIMESTAMP
);
```

---

## 8. Domain: Admin / Moderation

Chủ yếu dùng lại `review_status` trong `questions`/`tests`/`vocabulary`/`grammar_topics`/`vocab_topics`. Thêm audit log:

```sql
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID,
    action VARCHAR(100),                -- approve_question, reject_question, ban_user, edit_question...
    entity_type VARCHAR(50),
    entity_id UUID,
    metadata JSONB,
    created_at TIMESTAMP DEFAULT now()
);
```

---

## 9. Index bắt buộc trước khi đưa vào dùng thật

```sql
-- Practice: truy vấn theo user/test rất thường xuyên
CREATE INDEX idx_attempts_user ON attempts(user_id);
CREATE INDEX idx_attempts_test ON attempts(test_id);
CREATE INDEX idx_attempt_answers_attempt ON attempt_answers(attempt_id);
CREATE INDEX idx_attempt_answers_question ON attempt_answers(question_id);

-- Content: lọc câu hỏi theo part, trạng thái duyệt
CREATE INDEX idx_questions_part ON questions(part_id);
CREATE INDEX idx_questions_passage ON questions(passage_id);
CREATE INDEX idx_questions_review_status ON questions(review_status);
CREATE INDEX idx_test_questions_question ON test_questions(question_id);

-- Vocabulary: truy vấn ôn tập theo user + lịch spaced repetition
CREATE INDEX idx_vocab_progress_user ON user_vocabulary_progress(user_id);
CREATE INDEX idx_vocab_progress_next_review ON user_vocabulary_progress(next_review_at);
CREATE INDEX idx_vocabulary_topic ON vocabulary(topic_id);

-- Analytics: dashboard load theo user
CREATE INDEX idx_user_skill_stats_user ON user_skill_stats(user_id);
CREATE INDEX idx_user_format_stats_user ON user_format_stats(user_id);

-- AI: tra cứu theo user
CREATE INDEX idx_ai_error_analyses_user ON ai_error_analyses(user_id);
CREATE INDEX idx_learning_roadmaps_user ON learning_roadmaps(user_id);
CREATE INDEX idx_recommendation_logs_user ON recommendation_logs(user_id);

-- RAG: vector similarity search — dùng ivfflat hoặc hnsw tùy phiên bản pgvector,
-- lists/ef_construction cần tinh chỉnh theo lượng dữ liệu thật, đây chỉ là giá trị khởi điểm
CREATE INDEX idx_questions_embedding ON questions USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
CREATE INDEX idx_vocabulary_embedding ON vocabulary USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
```

---

## 10. Sơ đồ quan hệ tổng quát (mức cao)

```
exams ──< parts ──< questions ──< choices
exams ──< tests ──< test_questions >── questions
questions ──< question_revisions
questions ──< passages (n-1)
questions >──< grammar_topics (n-n)
questions >──< vocab_topics (n-n)
questions >──< question_formats (n-n)
questions >──< vocabulary (n-n)
vocabulary ──< user_vocabulary_progress >── users
vocabulary >──< vocabulary_sets (n-n)

users ──< user_roles >── roles ──< role_permissions >── permissions
users ──< user_exam_goals >── exams
users ──< attempts ──< attempt_answers >── questions/question_revisions
attempt_answers ──< attempt_answer_gradings
attempt_answers ──< ai_error_analyses
attempts ──< attempt_scores
users ──< user_skill_stats
users ──< user_format_stats
users ──< score_predictions
users ──< learning_roadmaps
users ──< recommendation_logs
```

---

## 11. Thứ tự triển khai khi bắt đầu code

1. **`exams` + `parts`** (chỉ cần seed 1 dòng TOEIC + 7 part P1-P7 để chạy LR) — mọi bảng khác đều phụ thuộc đây.
2. **`user_svc`**: users → roles/permissions → auth (login trước, vì mọi thứ đều cần).
3. **`content_svc`**: passage_types/question_types → passages → questions (+ question_revisions ngay từ câu hỏi đầu tiên) → choices → tests → test_questions.
4. **`practice_svc`**: attempts → attempt_answers → attempt_scores (đủ để có luồng làm bài + chấm điểm LR cơ bản, chạy end-to-end được).
5. **`content_svc` (tiếp)**: grammar_topics/vocab_topics/question_formats → gắn nhãn cho câu hỏi có sẵn → vocabulary → question_vocabulary (làm sau khi nhìn dữ liệu thật để chuẩn hóa taxonomy hợp lý hơn).
6. **`analytics_svc`**: user_skill_stats, user_format_stats (tính từ attempt_answers, chưa cần AI).
7. **`ai_svc`**: bắt đầu với `ai_error_analyses` (RAG giải thích đáp án) — tính năng AI dễ demo nhất, làm trước `learning_roadmaps`.
8. **TOEIC SW** (khi làm tới): thêm parts S1-S6/W1-W3, question_types cho Speaking/Writing, dùng `attempt_answer_gradings` + `score_conversion_tables` đã có sẵn — không cần bảng mới.

---

## 12. Điểm cần lưu ý khi bảo vệ khóa luận

- Hội đồng thường hỏi **vì sao tách bảng A khỏi bảng B** — chuẩn bị lý do (vd `question_revisions` tách khỏi `questions` để giữ toàn vẹn lịch sử làm bài khi câu hỏi bị sửa).
- Chuẩn bị 1 bản **ERD trực quan** (dbdiagram.io/drawSQL) từ schema này cho báo cáo SRS/DDD.
- Nếu thời gian hạn chế, có thể bỏ qua tách schema/microservices thật ở giai đoạn code, chỉ giữ tư duy tách domain trong thiết kế, triển khai monolith trước.
- Câu hỏi "mở rộng sang IELTS/HSK/SW thế nào" → trả lời bằng mục 10-11: chỉ ra `exams`, `question_types`, `attempt_scores`, `attempt_answer_gradings` đã tách sẵn, không cần thiết kế lại domain Practice/Analytics/AI.
- Đây là thiết kế logic ban đầu — sẽ có điều chỉnh nhỏ trong lúc code thật (bình thường, không phải lỗi thiết kế). Ghi nhận trong báo cáo phần "giới hạn & hướng phát triển": chưa làm versioning cho `choices` live-edit UI (chỉ snapshot qua `question_revisions`), chưa có cơ chế cache/materialized view cho analytics ở quy mô lớn.
