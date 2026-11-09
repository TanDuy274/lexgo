# Thiết kế DB Schema — Nền tảng luyện thi TOEIC ứng dụng AI Agent & Learning Analytics

> **Cập nhật 25/09/2026 — đồng bộ với code hiện tại.** Các khối `CREATE TABLE` bên dưới mô tả **trạng thái DB sau khi chạy hết migrations** (TypeORM entity trong `apps/*-svc/src/modules/**/entities/` và SQLAlchemy model trong `apps/{analytics,ai}-svc/app/models/`). Đây không phải file SQL để chạy trực tiếp: nguồn chuẩn để tạo bảng là migrations (NestJS) và `Base.metadata.create_all` (FastAPI).
> Những phần có trong thiết kế ban đầu nhưng **chưa triển khai** được gom ở mục 9 và 10, đánh dấu ⏳.
> Phạm vi thực tế: **TOEIC LR**. Schema vẫn giữ sẵn chỗ neo cho **TOEIC SW** và các kỳ thi khác (IELTS, HSK, JLPT...).

---

## 0. Nguyên tắc thiết kế

- PostgreSQL 16 (image `pgvector/pgvector:pg16`), bật extension `vector` trong `infra/postgres/init.sql` để lưu embedding phục vụ RAG.
- **1 database, mỗi service 1 schema:** `user_svc`, `content_svc`, `practice_svc`, `analytics_svc`, `ai_svc`. Service chỉ đọc/ghi schema của mình, dữ liệu xuyên service đi qua HTTP (nội bộ, qua Traefik hoặc gọi thẳng) hoặc RabbitMQ.
- **Mỗi service một user DB** cùng tên schema (`infra/postgres/service-roles.sql`): user sở hữu schema của mình, không có quyền trên schema khác, không tạo được gì trong `public`. Đọc chéo schema báo `permission denied`, nên ranh giới service được Postgres bảo đảm chứ không chỉ là quy ước. User quản trị (`POSTGRES_USER`) vẫn là superuser cho backup / script quản trị; sau khi khôi phục dump phải chạy lại script để giao bảng về đúng user.
- **Dữ liệu câu hỏi cho service khác** lấy qua API nội bộ của content-svc (`docs/api-contracts/content-internal.md`). practice-svc lưu kèm Part, kỹ năng, chủ đề, kho của câu vào `attempt_answers` lúc chấm (mục 6), báo cáo / dashboard không join sang `content_svc`.
- **Công cụ quản lý schema:**
  - `user_svc`, `content_svc`, `practice_svc`: TypeORM migrations, `synchronize: false`.
  - `analytics_svc`, `ai_svc`: SQLAlchemy `create_all` khi service khởi động. Cách này chỉ tạo bảng còn thiếu, **không ALTER bảng đã có**, nên muốn đổi cột phải tự migrate (Alembic đã có trong `requirements.txt` nhưng chưa cấu hình).
- **Khóa chính:** `UUID` (`uuid_generate_v4()` phía TypeORM, `uuid.uuid4` phía Python) cho bảng nghiệp vụ, `SERIAL` cho bảng lookup nhỏ (`exams`, `parts`, taxonomy, `roles`, `permissions`, `score_conversion_tables`).
- **Soft-delete (`deleted_at`)** có ở `users`, `questions`, `passages`, `tests`, `vocabulary`.
- **Trạng thái dùng Postgres ENUM:** TypeORM sinh kiểu ENUM riêng cho từng cột (vd `user_svc.users_status_enum`), không dùng `VARCHAR + CHECK`. Bên dưới ghi gọn là `ENUM(...)`. Phía Python, các cột trạng thái là `VARCHAR` không có ràng buộc.
- **Đa kỳ thi:** mọi thứ đặc thù theo kỳ thi quy về bảng `exams`. TOEIC LR và TOEIC SW dùng chung 1 dòng `exams`, phân biệt ở `parts`/`question_types`.
- **Taxonomy chuẩn hóa** (`grammar_topics`, `vocab_topics`, `passage_types`, `question_formats`, `question_types`): lookup có `code` (slug ổn định) và `name` (hiển thị). Topic có `review_status` để duyệt khi AI đề xuất giá trị mới.
- **Versioning câu hỏi:** mỗi lần tạo/sửa câu hỏi, content-svc ghi 1 snapshot vào `question_revisions`. Lúc chấm, content-svc trả nhãn đáp án đúng theo snapshot của phiên bản hiện hành và practice-svc ghi `attempt_answers.question_revision_id`; câu nạp thẳng từ đề mẫu chưa có revision thì cột này NULL và chấm theo bảng `choices`.
- **Embedding:** `questions`, `vocabulary`, `knowledge_bases` đều là `VECTOR(1536)`. Model do ai-svc chọn theo `LLM_PROVIDER` (`gemini-embedding-001` hoặc OpenAI `text-embedding-3-small`, ép về 1536 chiều, xem `app/core/llm_client.py`) và lưu kèm ở cột `embedding_model`. Đổi model thì phải tạo lại toàn bộ embedding.
- **Tham chiếu xuyên schema là "soft reference"** (không có `FOREIGN KEY` vật lý), vd `practice_svc.attempts.user_id` → `user_svc.users`. Toàn vẹn cho các cột này do tầng ứng dụng đảm nhiệm. Trong cùng schema, dùng `REFERENCES` như bình thường. Ngoại lệ: `content_svc.tests.exam_id` cũng không có FK dù `exams` cùng schema.

---

## 1. Domain: Exam & Taxonomy nền tảng (`content_svc`, module `taxonomy`)

```sql
CREATE TABLE exams (
    id SERIAL PRIMARY KEY,
    code VARCHAR(20) UNIQUE NOT NULL,       -- seed hiện tại: 'TOEIC' (Listening & Reading)
    name VARCHAR(100) NOT NULL,
    language VARCHAR(10) NOT NULL,          -- en, zh, ja
    scoring_scale VARCHAR(50),              -- '10-990 step5 (LR)', '0-200 (SW)', 'band_0-9'
    intro_audio_url TEXT,                   -- audio giới thiệu đầu bài thi (mô phỏng đề thật)
    intro_text TEXT
);

-- TOEIC LR: part_1..part_7 (skill listening/reading). TOEIC SW sau này: S1..S6, W1..W3.
CREATE TABLE parts (
    id SERIAL PRIMARY KEY,
    exam_id INT NOT NULL REFERENCES exams(id),
    code VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    skill VARCHAR(20) NOT NULL,             -- listening, reading, writing, speaking
    standard_question_count INT,            -- số câu chuẩn của part trong 1 full test (P1=6, P5=30...)
    direction_audio_url TEXT,               -- audio/đoạn hướng dẫn (Directions) đầu mỗi part
    direction_text TEXT,
    example_image_url TEXT,                 -- ví dụ minh họa của Directions (Part 1)
    example_explanation TEXT,
    UNIQUE (exam_id, code)
);

CREATE TABLE passage_types (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,       -- conversation, email, notice, article, advertisement, talk...
    name VARCHAR(100) NOT NULL,
    applicable_parts INT[]
);

CREATE TABLE question_types (
    id SERIAL PRIMARY KEY,
    code VARCHAR(30) UNIQUE NOT NULL,       -- multiple_choice, dictation, fill_blank, read_aloud, respond_email...
    name VARCHAR(100) NOT NULL
);

-- "Dạng bài" (kỹ năng làm bài), là trục phân tích riêng, khác grammar/vocab topic
CREATE TABLE question_formats (
    id SERIAL PRIMARY KEY,
    part_id INT REFERENCES parts(id),
    code VARCHAR(50) UNIQUE NOT NULL,       -- main_idea, detail, inference, vocab_in_context...
    name VARCHAR(150) NOT NULL,
    description TEXT
);

CREATE TABLE grammar_topics (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(100) NOT NULL,
    language VARCHAR(10) NOT NULL DEFAULT 'en',
    parent_id INT REFERENCES grammar_topics(id),   -- phân cấp: Verb Tense > Present Perfect
    review_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'approved',
    created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE vocab_topics (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,       -- business, travel, phrasal_verbs...
    name VARCHAR(100) NOT NULL,
    language VARCHAR(10) NOT NULL DEFAULT 'en',
    review_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'approved',
    created_at TIMESTAMP NOT NULL DEFAULT now()
);
```

**Seed:** `cd apps/content-svc && npm run seed:taxonomy` tạo exam, 7 part và các lookup. Script `seed:content` đọc `partCode` từ file JSON đề thi để tra ngược `parts`, chuẩn hóa nội dung rồi tạo bộ đề chuẩn.

---

## 2. Domain: User & Auth (`user_svc`, module `users` / `auth` / `exam-goals`)

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    email VARCHAR UNIQUE NOT NULL,
    password_hash VARCHAR,                  -- NULL với tài khoản chỉ đăng nhập qua OAuth (Google)
    full_name VARCHAR,
    avatar_url TEXT,
    status ENUM('active','banned','pending_verify') NOT NULL DEFAULT 'active',
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    deleted_at TIMESTAMP
);

CREATE TABLE roles (
    id SERIAL PRIMARY KEY,
    name VARCHAR UNIQUE NOT NULL            -- student, admin, content_manager
);

CREATE TABLE permissions (
    id SERIAL PRIMARY KEY,
    code VARCHAR UNIQUE NOT NULL,           -- question.manage, test.publish, user.manage...
    description VARCHAR                     -- nhãn tiếng Việt (trang Phân quyền)
);
-- Danh mục quyền + ma trận mặc định do migration SeedPermissions nạp; admin sửa role_permissions
-- ở web-admin (Hệ thống → Phân quyền). Quyền được chép vào claim `permissions` của JWT
-- (docs/auth/AUTH_DESIGN.md §10.1).

CREATE TABLE role_permissions (
    role_id INT REFERENCES roles(id) ON DELETE CASCADE,
    permission_id INT REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE user_roles (
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    role_id INT REFERENCES roles(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, role_id)
);

-- Refresh token xoay vòng (rotation): mỗi lần refresh đánh dấu token cũ đã dùng
-- và trỏ tới token mới. Nếu token đã dùng bị gửi lại thì phát hiện được reuse.
CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR UNIQUE NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    used_at TIMESTAMP,
    replaced_by_token_hash VARCHAR,
    created_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Đăng nhập bằng OAuth (hiện có Google). 1 user có thể liên kết nhiều provider.
CREATE TABLE oauth_accounts (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider VARCHAR(20) NOT NULL,          -- 'google'
    provider_uid VARCHAR NOT NULL,
    provider_email VARCHAR,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE (provider, provider_uid)
);

CREATE TABLE email_verification_tokens (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR UNIQUE NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Mục tiêu học + cấu hình onboarding. Tạo xong thì phát event 'exam_goal.created'
-- (queue ai_tasks_queue), ai-svc sinh lộ trình rồi ghi vào practice_svc.learning_paths.
CREATE TABLE user_exam_goals (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id),
    exam_id INT NOT NULL,                   -- soft ref → content_svc.exams
    target_score VARCHAR,                   -- chuỗi vì thang điểm mỗi kỳ thi khác nhau
    current_level VARCHAR,
    target_date DATE,
    purpose VARCHAR,                        -- mục đích thi (du học, xin việc...)
    recent_score VARCHAR,                   -- điểm gần nhất user tự khai
    daily_minutes INT,                      -- thời lượng học mỗi ngày
    study_days JSONB,                       -- ["mon","wed",...]
    focus_skills JSONB,                     -- ["listening","reading"]
    time_slot VARCHAR,                      -- khung giờ học ưa thích
    daily_goal_config JSONB,                -- mục tiêu hằng ngày: {<goal_key>: {enabled, value}}
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE (user_id, exam_id)
);
```

---

## 3. Domain: Content — câu hỏi, đề thi (`content_svc`, module `questions` / `tests`)

```sql
CREATE TABLE passages (
    id UUID PRIMARY KEY,
    part_id INT REFERENCES parts(id),
    type_id INT REFERENCES passage_types(id),
    format VARCHAR(20),                     -- kiểu trình bày passage, chuỗi tự do (không ràng buộc giá trị)
    content TEXT,
    translation TEXT,                       -- bản dịch tiếng Việt
    audio_url TEXT,
    transcript TEXT,
    image_url TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    deleted_at TIMESTAMP
);

CREATE TABLE questions (
    id UUID PRIMARY KEY,
    passage_id UUID REFERENCES passages(id),        -- NULL với câu đơn (Part 1, 2, 5)
    part_id INT REFERENCES parts(id),
    question_type_id INT REFERENCES question_types(id),
    content TEXT NOT NULL,
    translation TEXT,
    audio_url TEXT,
    image_url TEXT,
    difficulty VARCHAR(20),                 -- easy, medium, hard
    explanation TEXT,                       -- giải thích do người soạn
    ai_explanation TEXT,                    -- giải thích do AI sinh (cache kết quả ai-svc /explain)
    current_version_no INT NOT NULL DEFAULT 1,
    is_ai_generated BOOLEAN NOT NULL DEFAULT false,
    review_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
    pool ENUM('exam','practice') NOT NULL DEFAULT 'exam',
                                            -- kho: exam = Full test / Mini test tổng hợp (đo năng lực),
                                            -- practice = đề luyện + bài luyện điểm yếu; câu AI mặc định practice.
                                            -- Một câu chỉ thuộc một kho (tests/question-pool.ts), đổi qua PATCH /questions/pool
    reviewed_by UUID,                       -- soft ref → user_svc.users
    embedding VECTOR(1536),
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    deleted_at TIMESTAMP
);

-- Snapshot bất biến mỗi lần tạo/sửa câu hỏi (questions.service ghi trong cùng transaction)
CREATE TABLE question_revisions (
    id UUID PRIMARY KEY,
    question_id UUID REFERENCES questions(id) ON DELETE CASCADE,
    version_no INT NOT NULL,
    content TEXT NOT NULL,
    audio_url TEXT,
    explanation TEXT,
    choices_snapshot JSONB,                 -- [{"label":"A","content":"...","isCorrect":true}, ...]
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    created_by UUID,
    UNIQUE (question_id, version_no)
);

CREATE TABLE choices (
    id UUID PRIMARY KEY,
    question_id UUID REFERENCES questions(id) ON DELETE CASCADE,
    label VARCHAR(1) NOT NULL,              -- A, B, C, D
    content TEXT NOT NULL,
    translation TEXT,
    is_correct BOOLEAN NOT NULL DEFAULT false
);

-- Nhãn n-n cho câu hỏi (TypeORM @JoinTable, có index trên cả 2 cột)
CREATE TABLE question_grammar_topics (
    question_id UUID REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE,
    topic_id INT REFERENCES grammar_topics(id) ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY (question_id, topic_id)
);
CREATE TABLE question_vocab_topics (
    question_id UUID REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE,
    topic_id INT REFERENCES vocab_topics(id) ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY (question_id, topic_id)
);
CREATE TABLE question_question_formats (
    question_id UUID REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE,
    format_id INT REFERENCES question_formats(id) ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY (question_id, format_id)
);

CREATE TABLE tests (
    id UUID PRIMARY KEY,
    exam_id INT NOT NULL,                   -- KHÔNG có FK (xem mục 0)
    title VARCHAR(255) NOT NULL,
    type VARCHAR(20) NOT NULL,              -- full_test, mini_test, part_practice
    skill VARCHAR(20),                      -- listening, reading, mixed
    total_questions INT,                    -- service tự cập nhật sau add/remove câu hỏi
    duration_minutes INT,
    is_ai_generated BOOLEAN NOT NULL DEFAULT false,
    difficulty VARCHAR(20) NOT NULL DEFAULT 'medium',   -- easy, medium, hard
    status ENUM('draft','published','archived','processing') NOT NULL DEFAULT 'draft',
                                            -- 'processing': đề AI đang được ai-consumer sinh audio
    created_by UUID,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    deleted_at TIMESTAMP
);

CREATE TABLE test_questions (
    test_id UUID REFERENCES tests(id) ON DELETE CASCADE,
    question_id UUID REFERENCES questions(id),
    order_no INT,                           -- thứ tự trong đề, bắt đầu từ 1
    PRIMARY KEY (test_id, question_id)
);

-- Passage xuất hiện trong đề, kèm thứ tự và phần dẫn/audio riêng theo ngữ cảnh đề
CREATE TABLE test_passages (
    id UUID PRIMARY KEY,
    test_id UUID NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    passage_id UUID NOT NULL REFERENCES passages(id) ON DELETE CASCADE,
    order_no INT NOT NULL,
    intro_text TEXT,                        -- vd "Questions 32-34 refer to the following conversation."
    audio_url VARCHAR(500)
);
```

Luồng trạng thái đề (`tests.service`): `draft → published → archived`. Không cho `published → draft`, không publish đề rỗng. `content_manager` và `admin` được publish.

---

## 4. Domain: Vocabulary (`content_svc`, module `vocabulary`)

```sql
CREATE TABLE vocabulary (
    id UUID PRIMARY KEY,
    word VARCHAR(100) NOT NULL,
    language VARCHAR(10) NOT NULL DEFAULT 'en',
    part_of_speech VARCHAR(20),
    pronunciation VARCHAR(100),             -- IPA
    audio_url TEXT,                         -- TTS do ai-consumer sinh (job generate_vocabulary_audio)
    meaning_vi TEXT,
    meaning_en TEXT,
    example_sentence TEXT,
    topic_id INT REFERENCES vocab_topics(id),
    difficulty VARCHAR(20) NOT NULL DEFAULT 'B1',   -- CEFR A1..C2 (DTO vẫn nhận easy/medium/hard)
    is_ai_generated BOOLEAN NOT NULL DEFAULT false,
    review_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'approved',
    embedding VECTOR(1536),
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    deleted_at TIMESTAMP
);

CREATE TABLE question_vocabulary (
    question_id UUID REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE,
    vocabulary_id UUID REFERENCES vocabulary(id) ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY (question_id, vocabulary_id)
);

-- Tiến trình ghi nhớ theo user, lập lịch ôn tập theo thuật toán SM-2
CREATE TABLE user_vocabulary_progress (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- soft ref → user_svc.users
    vocabulary_id UUID REFERENCES vocabulary(id),
    mastery_level ENUM('new','learning','reviewing','mastered') NOT NULL DEFAULT 'new',
    correct_count INT NOT NULL DEFAULT 0,
    wrong_count INT NOT NULL DEFAULT 0,
    next_review_at TIMESTAMP,
    last_reviewed_at TIMESTAMP,
    ease_factor REAL NOT NULL DEFAULT 2.5,  -- SM-2 EF
    interval_days INT NOT NULL DEFAULT 0,   -- SM-2 interval
    UNIQUE (user_id, vocabulary_id)
);

CREATE TABLE vocabulary_sets (
    id UUID PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    created_by UUID
);

CREATE TABLE vocabulary_set_items (
    set_id UUID REFERENCES vocabulary_sets(id) ON DELETE CASCADE ON UPDATE CASCADE,
    vocabulary_id UUID REFERENCES vocabulary(id) ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY (set_id, vocabulary_id)
    -- ⏳ chưa có order_no như thiết kế ban đầu (TypeORM @JoinTable thuần)
);
```

---

## 5. Domain: Knowledge Base cho RAG (`content_svc`, module `knowledge-base`)

Kho tri thức (ngữ pháp, mẹo làm bài) để ai-svc truy xuất khi sinh giải thích. Admin quản lý qua web-admin. Seed bằng `npm run seed:knowledge` (content-svc). ai-svc truy vấn qua `POST /internal/knowledge-base/search` của content-svc (header `x-internal-secret`), không đọc thẳng schema.

```sql
CREATE TABLE knowledge_bases (
    id UUID PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    embedding VECTOR(1536),                 -- migration UpdateVectorSize đã đổi 768 → 1536
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);
```

⚠️ Entity `knowledge-base.entity.ts` vẫn khai báo `length: 768` và không khai báo `schema`. Lần tới chạy `migration:generate`, TypeORM có thể sinh migration đổi ngược về 768, nên cần sửa entity cho khớp.

---

## 6. Domain: Practice / Attempt / Learning Path (`practice_svc`)

```sql
CREATE TABLE attempts (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- soft ref
    test_id UUID NOT NULL,                  -- soft ref → content_svc.tests
    mode VARCHAR(20) NOT NULL,              -- full_test, mini_test, part_practice
    scope VARCHAR(100),                     -- phạm vi làm bài: 'full', 'listening', 'reading',
                                            -- 'parts-<danh sách part>'... dùng để tính accuracy theo part
    learning_path_task_id UUID,             -- attempt sinh ra từ 1 task trong lộ trình (nếu có)
    time_limit_seconds INT,                 -- NULL = không giới hạn
    started_at TIMESTAMP NOT NULL DEFAULT now(),
    submitted_at TIMESTAMP,
    status ENUM('in_progress','submitted','abandoned') NOT NULL DEFAULT 'in_progress'
);

CREATE TABLE attempt_answers (
    id UUID PRIMARY KEY,
    attempt_id UUID REFERENCES attempts(id) ON DELETE CASCADE,
    question_id UUID NOT NULL,              -- soft ref
    question_revision_id UUID,              -- soft ref; NULL với câu chưa có revision (xem mục 0)
    selected_choice_id UUID,
    answer_text TEXT,                       -- Writing / dictation
    answer_audio_url TEXT,                  -- Speaking
    is_correct BOOLEAN,
    time_spent_seconds INT,
    -- Dữ liệu câu hỏi lưu kèm lúc chấm (content-svc POST /internal/grading), để báo cáo / dashboard chỉ đọc
    -- practice_svc. Câu không chấm được thì để trống. Dòng cũ: npm run backfill:answer-facts
    part_number SMALLINT,                   -- Part 1–7
    skill VARCHAR(10),                      -- listening | reading
    grammar_topic_ids INT[] NOT NULL DEFAULT '{}',
    vocab_topic_ids INT[] NOT NULL DEFAULT '{}',
    pool VARCHAR(10),                       -- exam | practice (kho của câu lúc chấm)
    created_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Chấm rubric cho Speaking/Writing (chuẩn bị cho TOEIC SW, chưa dùng ở LR)
CREATE TABLE attempt_answer_gradings (
    id UUID PRIMARY KEY,
    attempt_answer_id UUID REFERENCES attempt_answers(id) ON DELETE CASCADE,
    grader_type ENUM('ai','human') NOT NULL,
    grader_id UUID,
    raw_score NUMERIC(4,2),
    max_raw_score NUMERIC(4,2),
    criteria_scores JSONB,
    feedback TEXT,
    graded_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Quy đổi điểm thô → điểm scaled, không hardcode công thức trong code
CREATE TABLE score_conversion_tables (
    id SERIAL PRIMARY KEY,
    exam_id INT NOT NULL,                   -- soft ref
    skill VARCHAR(20) NOT NULL,
    raw_score_min NUMERIC(5,2) NOT NULL,
    raw_score_max NUMERIC(5,2) NOT NULL,
    scaled_score INT NOT NULL,
    CHECK (raw_score_min <= raw_score_max)  -- chồng lấn khoảng: validate ở tầng seed/admin
);

CREATE TABLE attempt_scores (
    id UUID PRIMARY KEY,
    attempt_id UUID REFERENCES attempts(id) ON DELETE CASCADE,
    skill VARCHAR(20) NOT NULL,             -- listening, reading, writing, speaking, overall
    score NUMERIC(6,2),
    max_score NUMERIC(6,2),
    UNIQUE (attempt_id, skill)
);
```

**Lộ trình học (Learning Path):** AI sinh ra (ai-svc `goal_consumer`, sau event `exam_goal.created`) rồi ghi qua `POST /learning-paths/internal`. Cấu trúc 3 tầng Path → Module → Task. Chi tiết thiết kế ở `docs/learning_path_db_design.md`.

```sql
CREATE TABLE learning_paths (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- soft ref
    goal_id UUID NOT NULL,                  -- soft ref → user_svc.user_exam_goals
    status ENUM('active','completed','abandoned') NOT NULL DEFAULT 'active',
    start_date DATE,
    end_date DATE,
    ai_prompt_reference TEXT,
    ai_model_version VARCHAR(50),
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE learning_path_modules (
    id UUID PRIMARY KEY,
    path_id UUID NOT NULL REFERENCES learning_paths(id) ON DELETE CASCADE,
    order_index INT NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    focus_tags JSONB,                       -- vd ["part_5","grammar:verb_tense"]
    status ENUM('locked','in_progress','completed') NOT NULL DEFAULT 'locked'
);

CREATE TABLE learning_path_tasks (
    id UUID PRIMARY KEY,
    module_id UUID NOT NULL REFERENCES learning_path_modules(id) ON DELETE CASCADE,
    order_index INT NOT NULL,
    task_type ENUM('lesson','mini_test','full_test','vocab_practice') NOT NULL,
    reference_id UUID NOT NULL,             -- polymorphic soft ref → content_svc (test / vocabulary_set...)
    status ENUM('pending','in_progress','completed') NOT NULL DEFAULT 'pending',
    is_locked BOOLEAN NOT NULL DEFAULT false,
    estimated_duration_minutes INT,
    started_at TIMESTAMP,
    completed_at TIMESTAMP,
    score_achieved NUMERIC(5,2)
);
```

---

## 7. Domain: Learning Analytics (`analytics_svc`, SQLAlchemy)

Cập nhật bất đồng bộ: practice-svc phát `attempt.submitted` khi user nộp bài, `consumers/attempt_consumer.py` cộng dồn vào `user_skill_stats` và ghi `score_predictions`.

```sql
CREATE TABLE user_skill_stats (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- có index
    part_id INT NOT NULL,                   -- soft ref → content_svc.parts
    grammar_topic_id INT,                   -- soft ref
    vocab_topic_id INT,                     -- soft ref
    difficulty VARCHAR(20),                 -- thống kê thêm theo độ khó câu hỏi
    total_attempts INT DEFAULT 0,
    total_correct INT DEFAULT 0,
    total_time_spent INT DEFAULT 0,         -- giây
    accuracy NUMERIC(5,2),
    last_updated TIMESTAMP DEFAULT now()
    -- ⏳ chưa có UNIQUE (user_id, part_id, grammar_topic_id, vocab_topic_id[, difficulty]);
    --    consumer tự tra dòng có sẵn trước khi insert
);

CREATE TABLE user_format_stats (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- có index
    format_id INT NOT NULL,                 -- soft ref → content_svc.question_formats
    total_attempts INT DEFAULT 0,
    total_correct INT DEFAULT 0,
    accuracy NUMERIC(5,2),
    last_updated TIMESTAMP DEFAULT now()
    -- ⏳ chưa có UNIQUE (user_id, format_id); bảng chỉ đọc, consumer chưa ghi
);

CREATE TABLE score_predictions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- có index
    exam_id INT,                            -- soft ref
    predicted_scores JSONB,                 -- {"listening":420,"reading":390,"total":810}
    model_version VARCHAR(50),
    predicted_at TIMESTAMP DEFAULT now()
);
```

---

## 8. Domain: AI Agent (`ai_svc`, SQLAlchemy)

Embedding của `questions`/`vocabulary`/`knowledge_bases` thuộc content-svc. ai-svc chỉ tính embedding (`POST /rag/embed`) rồi gọi API content-svc để lưu, không ghi thẳng vào `content_svc`.

```sql
-- Kết quả giải thích lỗi sai bằng RAG (router /explain)
CREATE TABLE ai_error_analyses (
    id UUID PRIMARY KEY,
    attempt_answer_id UUID NOT NULL,        -- có index; soft ref → practice_svc.attempt_answers
    user_id UUID NOT NULL,                  -- có index
    error_type VARCHAR(100),
    ai_explanation TEXT,
    retrieved_context_ids UUID[],           -- id các knowledge_bases/question dùng làm context
    model_used VARCHAR(50),
    created_at TIMESTAMP DEFAULT now()
);

-- Lộ trình dạng JSON tự do (router /roadmaps). Lộ trình có cấu trúc, bám tiến độ thật,
-- nằm ở practice_svc.learning_paths (mục 6).
CREATE TABLE learning_roadmaps (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- có index
    exam_id VARCHAR(20),                    -- ⚠️ VARCHAR, không phải INT như exams.id
    goal_score VARCHAR(20),
    generated_plan JSONB,
    status VARCHAR(20) DEFAULT 'active',    -- active, completed, replaced
    created_at TIMESTAMP DEFAULT now()
);

CREATE TABLE recommendation_logs (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- có index
    recommended_test_id UUID,
    reason TEXT,
    was_accepted BOOLEAN,
    created_at TIMESTAMP DEFAULT now()
);

-- Job sinh nội dung bất đồng bộ: router /generate tạo job (status='queued') rồi
-- publish job_id vào queue 'ai.generation_jobs'. Container ai-consumer xử lý và ghi kết quả về content-svc.
CREATE TABLE ai_generation_jobs (
    id UUID PRIMARY KEY,
    job_type VARCHAR(50),                   -- generate_question, generate_test_audio,
                                            -- generate_vocabulary, generate_vocabulary_audio
    input_payload JSONB,
    output_payload JSONB,
    status VARCHAR(20) DEFAULT 'queued',    -- queued, processing, done, failed
    created_at TIMESTAMP DEFAULT now(),
    finished_at TIMESTAMP
);
```

---

## 9. Index

**Đã có** (sinh tự động bởi TypeORM/SQLAlchemy):
- Khóa chính, các cột `UNIQUE` ở trên.
- Cả 2 cột của mọi bảng nối n-n: `user_roles`, `role_permissions`, `question_grammar_topics`, `question_vocab_topics`, `question_question_formats`, `question_vocabulary`, `vocabulary_set_items`, `test_questions`.
- `refresh_tokens(token_hash)`, `oauth_accounts(user_id)`.
- Phía Python: `user_id` của mọi bảng analytics/ai, cùng `ai_error_analyses(attempt_answer_id)`.

**⏳ Chưa có, nên thêm bằng migration trước khi dùng thật:**

```sql
-- practice_svc: truy vấn lịch sử/kết quả theo user, test
CREATE INDEX idx_attempts_user ON practice_svc.attempts(user_id);
CREATE INDEX idx_attempts_test ON practice_svc.attempts(test_id);
CREATE INDEX idx_attempt_answers_attempt ON practice_svc.attempt_answers(attempt_id);
CREATE INDEX idx_attempt_answers_question ON practice_svc.attempt_answers(question_id);
CREATE INDEX idx_learning_paths_user ON practice_svc.learning_paths(user_id);

-- content_svc: lọc câu hỏi, lịch ôn từ vựng
CREATE INDEX idx_questions_part ON content_svc.questions(part_id);
CREATE INDEX idx_questions_passage ON content_svc.questions(passage_id);
CREATE INDEX idx_questions_review_status ON content_svc.questions(review_status);
CREATE INDEX idx_vocab_progress_user_next ON content_svc.user_vocabulary_progress(user_id, next_review_at);
CREATE INDEX idx_vocabulary_topic ON content_svc.vocabulary(topic_id);

-- RAG: vector similarity (hnsw không cần dữ liệu sẵn như ivfflat)
CREATE INDEX idx_kb_embedding ON content_svc.knowledge_bases USING hnsw (embedding vector_cosine_ops);
CREATE INDEX idx_questions_embedding ON content_svc.questions USING hnsw (embedding vector_cosine_ops);
CREATE INDEX idx_vocabulary_embedding ON content_svc.vocabulary USING hnsw (embedding vector_cosine_ops);
```

---

## 10. Thiết kế ban đầu nhưng chưa triển khai (⏳)

| Hạng mục | Trạng thái |
|---|---|
| `audit_logs` (domain Admin/Moderation) | Chưa có bảng. Kiểm duyệt hiện chỉ dựa vào `review_status` của `questions`, `vocabulary`, `grammar_topics`, `vocab_topics` và `tests.status`. |
| Trigger `check_test_question_exam_match` (câu hỏi trong test phải cùng `exam_id`) | Chưa có migration. `tests.exam_id` cũng không có FK. |
| `vocabulary_set_items.order_no` | Chưa có. |
| UNIQUE trên `user_skill_stats`, `user_format_stats` | Chưa có. |
| Ghi `user_format_stats` | Có bảng nhưng chưa có luồng ghi (chờ gắn nhãn `question_formats`). `attempt_answer_gradings` được ghi lúc chấm (1 dòng / câu, chấm tự động); rubric Speaking / Writing chờ TOEIC SW. |
| Alembic cho `analytics_svc`, `ai_svc` | Chưa cấu hình, đang dùng `create_all`. |

---

## 11. Sơ đồ quan hệ tổng quát (mức cao)

`──<` = 1-n có FK. `··>` = soft reference (không FK, thường xuyên schema).

```
content_svc
  exams ──< parts ──< questions ──< choices
  parts ──< passages ──< questions
  parts ──< question_formats
  questions ──< question_revisions
  questions >──< grammar_topics / vocab_topics / question_formats / vocabulary   (n-n)
  tests ──< test_questions >── questions
  tests ──< test_passages >── passages
  tests.exam_id ··> exams
  vocab_topics ──< vocabulary ──< user_vocabulary_progress
  vocabulary_sets >──< vocabulary   (n-n)
  knowledge_bases

user_svc
  users ──< user_roles >── roles ──< role_permissions >── permissions
  users ──< refresh_tokens / oauth_accounts / email_verification_tokens
  users ──< user_exam_goals ··> content_svc.exams

practice_svc
  attempts ──< attempt_answers ──< attempt_answer_gradings
  attempts ──< attempt_scores
  attempts ··> users, content_svc.tests, learning_path_tasks
  attempt_answers ··> content_svc.questions / question_revisions
  learning_paths ──< learning_path_modules ──< learning_path_tasks
  learning_paths ··> user_svc.user_exam_goals;  learning_path_tasks ··> content_svc (reference_id)

analytics_svc
  user_skill_stats / user_format_stats / score_predictions ··> users, content_svc taxonomy

ai_svc
  ai_error_analyses ··> practice_svc.attempt_answers
  learning_roadmaps / recommendation_logs ··> users
  ai_generation_jobs
```

---

## 12. Điểm cần lưu ý khi bảo vệ khóa luận

- Hội đồng thường hỏi **vì sao tách bảng A khỏi bảng B**. Chuẩn bị lý do, vd:
  - `question_revisions` tách khỏi `questions` để giữ lịch sử.
  - `attempt_scores` tách theo skill vì mỗi kỳ thi có thang điểm khác nhau.
  - `test_passages` tách riêng vì intro/audio của passage phụ thuộc ngữ cảnh đề.
  - `learning_paths` nằm ở practice_svc vì task gắn trực tiếp với attempt và tiến độ.
- Có 2 nơi lưu lộ trình: `ai_svc.learning_roadmaps` (JSON tự do, bản nháp của AI) và `practice_svc.learning_paths` (có cấu trúc, bám tiến độ thật). Nên giải thích rõ, hoặc gộp về 1 nơi.
- "Mở rộng sang IELTS/HSK/SW thế nào": `exams`, `parts`, `question_types`, `attempt_scores`, `attempt_answer_gradings`, `score_conversion_tables` đã tách sẵn, không cần thiết kế lại domain Practice/Analytics/AI.
- Ghi vào phần "giới hạn & hướng phát triển":
  - Các hạng mục ⏳ ở mục 10.
  - Index ở mục 9.
  - Chưa có cache/materialized view cho analytics ở quy mô lớn.
- Chuẩn bị 1 bản **ERD trực quan** (dbdiagram.io/drawSQL) từ schema này cho báo cáo SRS/DDD.
