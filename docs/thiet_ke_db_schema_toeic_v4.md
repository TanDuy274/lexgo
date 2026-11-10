# Thiết kế DB Schema — Nền tảng luyện thi TOEIC ứng dụng AI Agent & Learning Analytics

> **Cập nhật 10/11/2026 — đồng bộ với DB sau rà soát hệ thống (Phần 1–4).** Các khối `CREATE TABLE` bên dưới mô tả **trạng thái DB sau khi chạy hết migrations** (TypeORM entity trong `apps/*-svc/src/modules/**/entities/` và SQLAlchemy model trong `apps/{analytics,ai}-svc/app/models/`), đối chiếu với `pg_dump --schema-only` của DB local. Đây không phải file SQL để chạy trực tiếp: nguồn chuẩn để tạo bảng là migrations (NestJS) và `Base.metadata.create_all` (FastAPI).
> Entity TypeORM khai báo đủ tên FK / index / CHECK có trong migration, nên `migration:generate` ở cả 3 service ra "No changes".
> Những phần có trong thiết kế ban đầu nhưng **chưa triển khai** được gom ở mục 10, đánh dấu ⏳.
> Phạm vi thực tế: **TOEIC LR**. Schema vẫn giữ sẵn chỗ neo cho **TOEIC SW** và các kỳ thi khác (IELTS, HSK, JLPT...).

---

## 0. Nguyên tắc thiết kế

- PostgreSQL 16 (image `pgvector/pgvector:pg16`), bật extension `vector` trong `infra/postgres/init.sql` để lưu embedding phục vụ RAG.
- **1 database, mỗi service 1 schema:** `user_svc`, `content_svc`, `practice_svc`, `analytics_svc`, `ai_svc`. Service chỉ đọc/ghi schema của mình, dữ liệu xuyên service đi qua HTTP (nội bộ, qua Traefik hoặc gọi thẳng) hoặc RabbitMQ.
- **Mỗi service một user DB** cùng tên schema (`infra/postgres/service-roles.sql`): user sở hữu schema của mình, không có quyền trên schema khác, không tạo được gì trong `public`. Đọc chéo schema báo `permission denied`, nên ranh giới service được Postgres bảo đảm chứ không chỉ là quy ước. User quản trị (`POSTGRES_USER`) vẫn là superuser cho backup / script quản trị; sau khi khôi phục dump phải chạy lại script để giao bảng về đúng user.
- **Dữ liệu câu hỏi cho service khác** lấy qua API nội bộ của content-svc (`docs/api-contracts/content-internal.md`). practice-svc lưu kèm Part, kỹ năng, chủ đề, kho của câu vào `attempt_answers` lúc chấm (mục 6), báo cáo / dashboard không join sang `content_svc`.
- **Công cụ quản lý schema:**
  - `user_svc`, `content_svc`, `practice_svc`: TypeORM migrations, `synchronize: false`.
  - `analytics_svc`, `ai_svc`: SQLAlchemy `create_all` khi service khởi động (chỉ tạo bảng còn thiếu). Cột thêm vào model sau khi bảng đã có được khai báo trong `ADDED_COLUMNS` (`app/core/database.py`) và thêm bằng `ALTER TABLE … ADD COLUMN IF NOT EXISTS` lúc khởi động. Bỏ bảng / cột thì viết SQL tay (`scripts/dev/drop_unused_tables.sql`). Alembic có trong `requirements.txt` nhưng chưa cấu hình.
- **Khóa chính:** `UUID` (`uuid_generate_v4()` phía TypeORM, `uuid.uuid4` phía Python) cho bảng nghiệp vụ, `SERIAL` cho bảng lookup nhỏ (`exams`, `parts`, taxonomy, `roles`, `permissions`, `score_conversion_tables`). Vài bảng analytics dùng khóa tự nhiên (`skill_mastery`, `question_calibration`, `processed_attempts`).
- **Soft-delete (`deleted_at`)** có ở `users`, `questions`, `passages`, `tests`, `vocabulary`, `coach_conversations`.
- **Trạng thái dùng Postgres ENUM:** TypeORM sinh kiểu ENUM riêng cho từng cột (vd `user_svc.users_status_enum`). Bên dưới ghi gọn là `ENUM(...)`. Cột trạng thái thêm về sau dùng `VARCHAR + CHECK` có tên (`CHK_vocabulary_sets_status`, `CHK_dictation_progress_result`). Phía Python, các cột trạng thái là `VARCHAR` không có ràng buộc.
- **Đa kỳ thi:** mọi thứ đặc thù theo kỳ thi quy về bảng `exams`. TOEIC LR và TOEIC SW dùng chung 1 dòng `exams`, phân biệt ở `parts`/`question_types`.
- **Taxonomy chuẩn hóa** (`grammar_topics`, `vocab_topics`, `passage_types`, `question_formats`, `question_types`): lookup có `code` (slug ổn định) và `name` (hiển thị). Topic có `review_status`, dự phòng cho việc AI đề xuất chủ đề mới (chưa có luồng duyệt, xem SRS B.6).
- **Versioning câu hỏi:** mỗi lần tạo/sửa câu hỏi, content-svc ghi 1 snapshot vào `question_revisions` (hàng `questions` vẫn mang bản hiện hành). Lúc chấm, content-svc trả nhãn đáp án đúng theo snapshot của phiên bản hiện hành và practice-svc ghi `attempt_answers.question_revision_id`; trang kết quả / xem lại bài dựng nội dung theo revision đã lưu (`POST /questions/revisions/lookup`, FR-15). Câu nạp thẳng từ đề mẫu chưa có revision thì cột này NULL và chấm / hiển thị theo bản hiện tại.
- **Embedding:** `questions.embedding` (kiểm trùng câu AI) và `knowledge_bases.embedding` (RAG) là `VECTOR(1536)`. Model do ai-svc chọn theo `LLM_PROVIDER` (`gemini-embedding-001` hoặc OpenAI `text-embedding-3-small`, ép về 1536 chiều, xem `app/core/llm_client.py`); `knowledge_bases` lưu kèm model ở `embedding_model`. Đổi model thì phải tạo lại toàn bộ embedding. Entity khai báo `questions.embedding` với `select: false`: chỉ SQL thô đọc cột này.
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
    exam_id INT REFERENCES exams(id),
    code VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    skill VARCHAR(20) NOT NULL,             -- listening, reading, writing, speaking
    standard_question_count INT,            -- số câu chuẩn của part trong 1 full test (P1=6, P5=30...)
    direction_audio_url TEXT,               -- audio/đoạn hướng dẫn (Directions) đầu mỗi part
    direction_text TEXT,
    example_image_url TEXT,                 -- ví dụ minh họa của Directions (Part 1, màn giới thiệu đề)
    example_explanation TEXT,
    UNIQUE (exam_id, code)
);

CREATE TABLE passage_types (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,       -- conversation, email, notice, article, advertisement, talk...
    name VARCHAR(100) NOT NULL,
    label_en VARCHAR(100),                  -- tên tiếng Anh hiện ở đề (vd "E-mail", "Notice")
    applicable_parts INT[]
);

CREATE TABLE question_types (
    id SERIAL PRIMARY KEY,
    code VARCHAR(30) UNIQUE NOT NULL,       -- multiple_choice, dictation, fill_blank, read_aloud, respond_email...
    name VARCHAR(100) NOT NULL
);

-- "Dạng câu" (kỹ năng làm bài), là trục phân tích riêng, khác grammar/vocab topic.
-- Part 1–4 có bộ dạng câu riêng (Part 3 + 4 dùng chung), là chiều năng lực listening_format ở analytics.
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

## 2. Domain: User & Auth (`user_svc`, module `users` / `auth` / `exam-goals` / `notifications` / `audit-logs`)

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY,
    username VARCHAR(50) NOT NULL,          -- CONSTRAINT UQ_users_username UNIQUE
    email VARCHAR UNIQUE NOT NULL,
    password_hash VARCHAR,                  -- NULL với tài khoản chỉ đăng nhập qua OAuth (Google)
    full_name VARCHAR,
    avatar_url TEXT,                        -- ảnh trong MinIO avatars/<id>/ (content-svc POST /upload/avatar)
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
    role_id INT REFERENCES roles(id) ON DELETE CASCADE ON UPDATE CASCADE,
    permission_id INT REFERENCES permissions(id) ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE user_roles (
    user_id UUID REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    role_id INT REFERENCES roles(id) ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY (user_id, role_id)
);

-- Refresh token xoay vòng (rotation): mỗi lần refresh đánh dấu token cũ đã dùng
-- và trỏ tới token mới. Token cũ còn dùng được REFRESH_TOKEN_GRACE_PERIOD_SECONDS (2 tab refresh cùng lúc);
-- quá hạn đó mà bị gửi lại thì coi là reuse.
CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR UNIQUE NOT NULL,     -- kèm index thường IDX_..._token_hash
    expires_at TIMESTAMP NOT NULL,
    used_at TIMESTAMP,
    replaced_by_token_hash VARCHAR,
    created_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Đăng nhập bằng OAuth (hiện có Google). 1 user có thể liên kết nhiều provider.
CREATE TABLE oauth_accounts (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- có index
    provider VARCHAR(20) NOT NULL,          -- 'google'
    provider_uid VARCHAR NOT NULL,
    provider_email VARCHAR,                 -- email bên Google lúc liên kết (chỉ để tra cứu)
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE (provider, provider_uid)
);

-- Link xác minh đăng ký (EMAIL_VERIFICATION_REQUIRED=true). Chỉ lưu hash của token.
CREATE TABLE email_verification_tokens (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR NOT NULL,            -- CONSTRAINT UQ_email_verification_token_hash UNIQUE
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Quên mật khẩu: link APP_PUBLIC_URL/reset-password?token=..., hết hạn sau PASSWORD_RESET_EXPIRES_IN_MINUTES.
CREATE TABLE password_reset_tokens (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR UNIQUE NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Mục tiêu học + cấu hình onboarding. Tạo mới hoặc đổi điểm / ngày / kỳ thi thì phát event
-- 'exam_goal.created' (queue ai_tasks_queue), ai-svc lập lộ trình rồi ghi vào practice_svc.learning_paths.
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

-- Thông báo trong ứng dụng (chuông ở thanh trên của học viên). Service khác tạo qua
-- POST /notifications/internal (x-internal-secret); học viên chỉ đọc / đánh dấu đã đọc / xóa của mình.
CREATE TABLE notifications (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- CONSTRAINT FK_notifications_user REFERENCES users(id) ON DELETE CASCADE
    type VARCHAR(40) NOT NULL,              -- roadmap_ready | vocab_due | coach_tip | attempt_scored | system
    title VARCHAR(200) NOT NULL,
    body TEXT,
    link VARCHAR(300),                      -- đường dẫn trong ứng dụng khi bấm (vd /library/vocab?review=1)
    dedupe_key VARCHAR(120),                -- chống trùng theo user, vd "vocab_due:2026-10-12"
    read_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX ix_notifications_user_created ON notifications (user_id, created_at);
CREATE UNIQUE INDEX ux_notifications_user_dedupe ON notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

-- FR-25: nhật ký thao tác quản trị. api-gateway (AuditInterceptor) ghi mọi POST/PUT/PATCH/DELETE của
-- admin / content_manager (và các lần đăng nhập cổng quản trị). Chỉ thêm, không sửa / xóa qua API.
-- actor_* chép lại lúc ghi (không FK): tài khoản bị xóa / đổi tên thì nhật ký vẫn giữ người đã làm.
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY,
    actor_id UUID,
    actor_username VARCHAR(100),
    actor_roles TEXT[] NOT NULL DEFAULT '{}',
    action VARCHAR(200) NOT NULL,           -- "<service> <METHOD> <path, id thay bằng :id>"
    service VARCHAR(30) NOT NULL,
    method VARCHAR(10) NOT NULL,
    path VARCHAR(500) NOT NULL,
    resource_id VARCHAR(100),               -- id đầu tiên trong đường dẫn, để lọc theo đối tượng
    status_code INT NOT NULL,
    detail JSONB NOT NULL DEFAULT '{}',     -- vài trường an toàn của body; không bao giờ chứa mật khẩu / token
    ip VARCHAR(64),
    user_agent VARCHAR(300),
    created_at TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX ix_audit_logs_actor ON audit_logs (actor_id, created_at);
CREATE INDEX ix_audit_logs_created_at ON audit_logs (created_at);
```

---

## 3. Domain: Content — câu hỏi, đề thi (`content_svc`, module `questions` / `tests` / `dictation`)

```sql
CREATE TABLE passages (
    id UUID PRIMARY KEY,
    part_id INT REFERENCES parts(id),
    type_id INT REFERENCES passage_types(id),
    code VARCHAR(20),                       -- mã hiển thị cấp khi tạo, không dùng lại: P7-0012
                                            -- (UNIQUE INDEX UQ_passages_code)
    format VARCHAR(20),                     -- kiểu trình bày passage, chuỗi tự do
    content TEXT,
    documents JSONB,                        -- các văn bản của nhóm theo thứ tự (Part 7 đôi/ba);
                                            -- NULL với dữ liệu cũ (toàn bộ nằm ở content)
    translation TEXT,                       -- bản dịch tiếng Việt
    speaker_count SMALLINT,                 -- số người nói (Part 3: 2 hoặc 3)
    audio_url TEXT,
    transcript TEXT,
    image_url TEXT,
    source VARCHAR(20) NOT NULL DEFAULT 'manual',   -- mock | ai | manual | import
    source_ref VARCHAR(120),                -- chi tiết nguồn: id job AI, tên file import…
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    deleted_at TIMESTAMP
);

CREATE TABLE questions (
    id UUID PRIMARY KEY,
    passage_id UUID REFERENCES passages(id),        -- NULL với câu đơn (Part 1, 2, 5)
    group_order SMALLINT,                   -- thứ tự câu trong nhóm (1, 2, …); NULL với câu lẻ
    part_id INT REFERENCES parts(id),
    question_type_id INT REFERENCES question_types(id),
    code VARCHAR(20),                       -- mã hiển thị: P5-0031 (UNIQUE INDEX UQ_questions_code)
    content TEXT NOT NULL,
    translation TEXT,
    audio_url TEXT,
    image_url TEXT,
    image_credit JSONB,                     -- ghi công ảnh Unsplash (tác giả + link), bắt buộc hiện kèm ảnh
    difficulty VARCHAR(20),                 -- easy, medium, hard
    difficulty_confirmed_by UUID,           -- người duyệt xác nhận độ khó (bắt buộc với câu AI thuộc kho đề:
    difficulty_confirmed_at TIMESTAMP,      --   độ khó là giá trị khởi đầu của tham số b khi dự đoán điểm)
    explanation TEXT,                       -- giải thích do người soạn
    ai_explanation TEXT,                    -- giải thích RAG do AI sinh (cache kết quả ai-svc /explain-question)
    ai_choice_explanations JSONB NOT NULL DEFAULT '{}',
                                            -- FR-18: giải thích theo lựa chọn sai, khóa = nhãn ("B": "...")
    current_version_no INT NOT NULL DEFAULT 1,
    is_ai_generated BOOLEAN NOT NULL DEFAULT false,
    source VARCHAR(20) NOT NULL DEFAULT 'manual',   -- mock | ai | manual | import
    source_ref VARCHAR(120),
    review_status ENUM('draft','pending','approved','rejected') NOT NULL DEFAULT 'pending',
    review_note TEXT,                       -- lý do trả lại (bắt buộc khi rejected)
    reviewed_by UUID,                       -- soft ref → user_svc.users
    created_by UUID,                        -- người soạn, hoặc người yêu cầu lô khi AI sinh
    pool ENUM('exam','practice') NOT NULL DEFAULT 'exam',
                                            -- kho: exam = Full test / Mini test tổng hợp (đo năng lực),
                                            -- practice = đề luyện + bài luyện điểm yếu; câu AI mặc định practice.
                                            -- Một câu chỉ thuộc một kho (tests/question-pool.ts), đổi qua PATCH /questions/pool
    embedding VECTOR(1536),                 -- kiểm trùng câu AI; entity select:false
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    deleted_at TIMESTAMP
);

-- Bộ đếm cấp mã hiển thị (P5-0031...): một dòng / tiền tố, tăng trong transaction lúc tạo câu / nhóm
CREATE TABLE code_counters (
    prefix VARCHAR(10) PRIMARY KEY,         -- P1..P7
    last INT NOT NULL DEFAULT 0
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
    blueprint JSONB,                        -- khung đề (Mini / tùy chỉnh / luyện Part); NULL với Full test → khung chuẩn
    total_questions INT,                    -- service tự cập nhật sau add/remove câu hỏi
    duration_minutes INT,
    is_ai_generated BOOLEAN NOT NULL DEFAULT false,
    difficulty VARCHAR(20) NOT NULL DEFAULT 'medium',   -- easy, medium, hard
    status ENUM('draft','published','archived','processing') NOT NULL DEFAULT 'draft',
                                            -- 'processing' còn trong ENUM nhưng không luồng nào ghi nữa
                                            -- (luồng sinh audio cả đề đã bỏ ở rà soát Phần 1)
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

-- Luyện Listening → Nghe chép: audio Part 1–4 của đề đã publish được tách thành từng câu
-- (scripts/build_dictation.py, chạy trong ai-consumer). Mỗi track gắn đúng một câu (Part 1/2) hoặc một nhóm (Part 3/4).
CREATE TABLE dictation_tracks (
    id UUID PRIMARY KEY,
    question_id UUID UNIQUE,                -- CONSTRAINT FK_dictation_tracks_question REFERENCES questions(id) ON DELETE CASCADE
    passage_id UUID UNIQUE,                 -- CONSTRAINT FK_dictation_tracks_passage REFERENCES passages(id) ON DELETE CASCADE
    part_id INT NOT NULL,
    audio_url TEXT NOT NULL,
    duration REAL NOT NULL,                 -- giây
    segments JSONB NOT NULL,                -- [{start, end, text, translation, speaker?, label?}]
    peaks JSONB NOT NULL,                   -- dạng sóng thu nhỏ để vẽ thanh tiến độ
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT CHK_dictation_tracks_one_source CHECK ((question_id IS NULL) <> (passage_id IS NULL))
);

-- Kết quả từng câu nghe chép của học viên; báo tiến độ cho task `dictation` của lộ trình (practice-svc).
CREATE TABLE dictation_progress (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- soft ref
    track_id UUID NOT NULL,                 -- CONSTRAINT FK_dictation_progress_track REFERENCES dictation_tracks(id) ON DELETE CASCADE
    segment_index SMALLINT NOT NULL,
    result VARCHAR(10) NOT NULL,            -- correct (tự điền đúng) | checked (lật hết từ) | revealed (xem đáp án)
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT UQ_dictation_progress_sentence UNIQUE (user_id, track_id, segment_index),
    CONSTRAINT CHK_dictation_progress_result CHECK (result IN ('correct','checked','revealed'))
);
CREATE INDEX IDX_dictation_progress_user ON dictation_progress (user_id, updated_at);
```

Luồng trạng thái đề (`tests.service`): `draft → published → archived`. Không cho `published → draft`, không publish đề rỗng. Người có quyền `test.publish` được publish.

---

## 4. Domain: Vocabulary (`content_svc`, module `vocabulary`)

```sql
CREATE TABLE vocabulary (
    id UUID PRIMARY KEY,
    word VARCHAR(100) NOT NULL,
    language VARCHAR(10) NOT NULL DEFAULT 'en',
    part_of_speech VARCHAR(20),
    pronunciation VARCHAR(100),             -- IPA chính (giọng Mỹ)
    pronunciation_variants JSONB NOT NULL DEFAULT '{}',   -- {us, uk}
    audio_url TEXT,                         -- giọng chính, TTS do ai-consumer sinh (job generate_vocabulary_audio)
    audio_variants JSONB NOT NULL DEFAULT '{}',           -- {us, uk} (tiếng Anh), {cn} / {jp}
    meaning_vi TEXT,
    meaning_en TEXT,
    example_sentence TEXT,
    example_translation TEXT,
    word_family JSONB NOT NULL DEFAULT '[]',    -- cùng gốc, khác từ loại (carry → carrier, carriage)
    synonyms JSONB NOT NULL DEFAULT '[]',
    antonyms JSONB NOT NULL DEFAULT '[]',
    collocations JSONB NOT NULL DEFAULT '[]',   -- cụm hay đi kèm trong TOEIC (carry out, a heavy box)
    topic_id INT REFERENCES vocab_topics(id),
    difficulty VARCHAR(20) NOT NULL DEFAULT 'B1',   -- CEFR A1..C2
    owner_id UUID,                          -- có index; NULL = từ của hệ thống, có giá trị = từ học viên tự thêm
    is_ai_generated BOOLEAN NOT NULL DEFAULT false,
    review_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'approved',
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    deleted_at TIMESTAMP
);

-- Tiến trình ghi nhớ theo user, lập lịch ôn tập theo thuật toán SM-2.
-- Mỗi ngày (7h–22h giờ VN) content-svc gửi thông báo vocab_due cho học viên có từ đến hạn (VOCAB_REMINDER_ENABLED).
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
    created_by UUID,                        -- NULL = bộ hệ thống (mọi học viên thấy); có giá trị = bộ cá nhân
    status VARCHAR(20) NOT NULL DEFAULT 'published',  -- draft | published (CHK_vocabulary_sets_status);
                                            -- học viên chỉ thấy bộ hệ thống published, bộ cá nhân luôn published
    group_name VARCHAR(100),                -- nhóm hiển thị ("Theo đề luyện", "TOEIC theo chủ đề")
    language VARCHAR(10) NOT NULL DEFAULT 'en',
    level VARCHAR(10),                      -- CEFR (A1–C2), HSK (1–6), JLPT (N5–N1)
    sort_order INT NOT NULL DEFAULT 0,
    source_test_id UUID                     -- đề luyện mà bộ lấy từ (gợi ý học sau khi làm đề); NULL = bộ theo chủ đề.
                                            -- INDEX IDX_vocabulary_sets_source_test
);

CREATE TABLE vocabulary_set_items (
    set_id UUID REFERENCES vocabulary_sets(id) ON DELETE CASCADE ON UPDATE CASCADE,
    vocabulary_id UUID REFERENCES vocabulary(id) ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY (set_id, vocabulary_id)
    -- ⏳ chưa có order_no như thiết kế ban đầu (TypeORM @JoinTable thuần)
);
```

Bảng `question_vocabulary` (n-n câu ↔ từ) và cột `vocabulary.embedding` trong thiết kế cũ không có luồng nào ghi nên đã bỏ (migration `DropUnusedVocabularyLinks`). FR-16 khớp từ của kho chung với nội dung câu sai lúc đọc (`POST /vocabulary/from-questions`), không cần bảng nối.

---

## 5. Domain: Knowledge Base cho RAG (`content_svc`, module `knowledge-base`)

Kho tri thức (ngữ pháp, mẹo làm bài) để ai-svc truy xuất khi sinh giải thích và cho AI Coach. Người có quyền `knowledge_base.manage` quản lý qua web-admin. Seed bằng `npm run seed:knowledge` (content-svc, upsert theo `slug` qua API nội bộ). Tạo / sửa mục thì content-svc gọi ai-svc `POST /rag/embed` lấy vector; ai-svc truy vấn qua `POST /internal/knowledge-base/search` (header `x-internal-secret`), không đọc thẳng schema. Chỉ mục `published` được tìm kiếm; khoảng cách cosine tối đa `KB_MAX_DISTANCE`.

```sql
CREATE TABLE knowledge_bases (
    id UUID PRIMARY KEY,
    slug VARCHAR(120),                      -- khóa ổn định cho seed; UNIQUE INDEX UQ_knowledge_bases_slug WHERE slug IS NOT NULL
    kind VARCHAR(20) NOT NULL DEFAULT 'grammar',   -- grammar | strategy | vocabulary | tip
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,                  -- Markdown giới hạn
    examples TEXT,
    keywords TEXT,                          -- ngăn bằng dấu phẩy
    parts SMALLINT[] NOT NULL DEFAULT '{}', -- Part áp dụng (1–7); rỗng = chung
    grammar_topic_code VARCHAR(50),         -- grammar_topics.code
    format_code VARCHAR(50),                -- question_formats.code
    status VARCHAR(20) NOT NULL DEFAULT 'draft',   -- draft | published
    embedding VECTOR(1536),                 -- từ tiêu đề + nội dung + ví dụ + từ khóa
    embedding_model VARCHAR(60),
    updated_by UUID,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);
```

---

## 6. Domain: Practice / Attempt / Learning Path (`practice_svc`)

```sql
CREATE TABLE attempts (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- soft ref
    test_id UUID NOT NULL,                  -- soft ref → content_svc.tests
    mode VARCHAR(20) NOT NULL,              -- full_test, mini_test, part_practice
    scope VARCHAR(100),                     -- phạm vi làm bài: 'full', 'listening', 'reading', 'targeted',
                                            -- 'parts-<danh sách part>'... dùng để tính accuracy theo part
    time_limit_seconds INT,                 -- NULL = không giới hạn (giữ cho hợp đồng API, chưa dùng)
    started_at TIMESTAMP NOT NULL DEFAULT now(),   -- service tự gán (submittedAt - tổng thời gian làm)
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
    answer_audio_url TEXT,                  -- Speaking (chờ TOEIC SW)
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

-- Chấm rubric cho Speaking/Writing (giữ cho TOEIC SW, NFR-4). Câu trắc nghiệm LR không ghi vào đây.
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

-- Quy đổi điểm thô → điểm scaled. Chỗ chứa bảng riêng của kỳ thi; không có bảng thì chấm theo công thức chung raw × 4,95
-- (giống dự đoán điểm của analytics_svc). npm run seed:score-conversion ghi bảng theo đúng công thức đó.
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
    score NUMERIC(6,2),                     -- Mini / bài một phần: quy về thang 100 câu mỗi kỹ năng
    max_score NUMERIC(6,2),
    UNIQUE (attempt_id, skill)
);
```

**Lộ trình học thích ứng (Learning Path):** ai-svc lập (sau event `exam_goal.created`, hoặc khi xong chặng / lộ trình chẩn đoán qua `POST /internal/replan`) rồi ghi qua `POST /learning-paths/internal`. Cấu trúc 3 tầng Path → Module (chặng) → Task. Nội dung task do thuật toán chọn từ mức thành thạo (`skill_mastery`), LLM chỉ đặt tên chặng. Chi tiết: `docs/learning_path_db_design.md`, hợp đồng `docs/api-contracts/adaptive-path.md`.

```sql
CREATE TABLE learning_paths (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- soft ref
    goal_id UUID NOT NULL,                  -- soft ref → user_svc.user_exam_goals
    status ENUM('active','completed','abandoned') NOT NULL DEFAULT 'active',
    start_date DATE,
    end_date DATE,
    ai_model_version VARCHAR(50),
    plan_reason TEXT,                       -- lý do lập lộ trình (hiện ở Journey), vd "Hoàn thành chặng Mệnh đề quan hệ"
    target_score INT,                       -- mục tiêu đang theo, để lập lại lộ trình mà không gọi user-svc
    target_date DATE,
    daily_minutes INT,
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
    task_type ENUM('lesson','mini_test','full_test','vocab_practice','targeted_practice','dictation') NOT NULL,
    reference_id UUID,                      -- polymorphic soft ref → content_svc (test / vocabulary_set / đề nghe chép);
                                            -- NULL với targeted_practice
    -- targeted_practice: luyện 1 chiều năng lực tới mục tiêu mastery (adaptive-path.md C3)
    dimension_type VARCHAR(20),             -- part | grammar_topic | listening_format
    dimension_id INT,
    dimension_name VARCHAR(200),
    difficulty VARCHAR(10),
    n_questions INT,
    baseline_mastery_pct NUMERIC(5,2),
    target_mastery_pct NUMERIC(5,2),
    attempts_count INT NOT NULL DEFAULT 0,  -- số lượt luyện đúng chiều (≥ 5 câu) chưa đạt mục tiêu; đủ 3 lượt thì đóng task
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

Cập nhật bất đồng bộ: practice-svc phát `attempt.submitted` khi user nộp bài, `consumers/attempt_consumer.py` ghi `answer_events`, cập nhật năng lực (`skill_mastery`, IRT rút gọn kiểu Elo/Rasch), độ khó câu (`question_calibration`), dự đoán điểm, thống kê cũ (`user_skill_stats`), rồi báo tiến độ lộ trình cho practice-svc. Message lỗi được chép sang queue `attempt.submitted.failed` (replay: `python -m app.consumers.replay_failed`). `POST /admin/recompute` tính lại toàn bộ từ `answer_events`.

```sql
-- Bản sao từng câu trả lời (replay / backtest qua /admin/recompute và đánh giá E1)
CREATE TABLE answer_events (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    attempt_id UUID NOT NULL,
    question_id UUID NOT NULL,              -- soft ref → content_svc.questions
    part_id INT NOT NULL,
    grammar_topic_ids INT[] NOT NULL DEFAULT '{}',   -- GIN index
    format_ids INT[] NOT NULL DEFAULT '{}', -- dạng câu Part 1–4 (chiều listening_format);
                                            -- dòng cũ: python -m app.scripts.backfill_format_ids
    difficulty VARCHAR(20),                 -- easy | medium | hard
    is_correct BOOLEAN NOT NULL,
    time_spent_seconds INT NOT NULL,
    mode VARCHAR(20),                       -- exam | practice | review
    submitted_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT now()
);
-- index: user_id, attempt_id, question_id, part_id, submitted_at, (user_id, part_id), (user_id, submitted_at)

-- Năng lực hiện tại theo từng chiều (khóa tự nhiên)
CREATE TABLE skill_mastery (
    user_id UUID,
    dimension_type VARCHAR(20),             -- part | grammar_topic | listening_format
    dimension_id INT,
    theta NUMERIC(6,3) NOT NULL,            -- năng lực ước lượng
    se NUMERIC(6,3),                        -- sai số chuẩn; NULL tới câu trả lời đầu tiên
    n_answers INT NOT NULL,
    updated_at TIMESTAMP DEFAULT now(),
    PRIMARY KEY (user_id, dimension_type, dimension_id)
);

-- Ảnh chụp năng lực sau mỗi attempt (biểu đồ tiến bộ, khoảng tin cậy dự đoán điểm theo thời gian)
CREATE TABLE skill_mastery_history (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    dimension_type VARCHAR(20) NOT NULL,
    dimension_id INT NOT NULL,
    theta NUMERIC(6,3) NOT NULL,
    se NUMERIC(6,3),
    mastery_pct NUMERIC(5,2) NOT NULL,
    n_answers INT NOT NULL,
    attempt_id UUID NOT NULL,
    snapshot_at TIMESTAMP NOT NULL
);
-- index: user_id, attempt_id, ix_smh_user_dim_time (user_id, dimension_type, dimension_id, snapshot_at)

-- Độ khó (b) của từng câu, tự hiệu chỉnh theo dữ liệu trả lời của mọi user
CREATE TABLE question_calibration (
    question_id UUID PRIMARY KEY,
    b NUMERIC(6,3) NOT NULL,
    n_responses INT NOT NULL,
    n_correct INT NOT NULL,
    updated_at TIMESTAMP DEFAULT now()
);

-- Idempotency cho consumer: 1 attemptId chỉ xử lý đúng 1 lần. user_id để /me/attempts/{id}/report
-- kiểm được chủ sở hữu kể cả khi attempt không có câu trả lời nào.
CREATE TABLE processed_attempts (
    attempt_id UUID PRIMARY KEY,
    user_id UUID,                           -- có index
    processed_at TIMESTAMP DEFAULT now()
);

-- Thống kê theo Part / chủ đề (bản đầu, trước mô hình mastery); vẫn được consumer cộng dồn
CREATE TABLE user_skill_stats (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- có index
    part_id INT NOT NULL,                   -- soft ref → content_svc.parts
    grammar_topic_id INT,                   -- soft ref
    vocab_topic_id INT,                     -- soft ref (FR-21: mọi chủ đề từ vựng của câu, event vocabTopicIds)
    difficulty VARCHAR(20),
    total_attempts INT DEFAULT 0,
    total_correct INT DEFAULT 0,
    total_time_spent INT DEFAULT 0,         -- giây
    accuracy NUMERIC(5,2),
    last_updated TIMESTAMP DEFAULT now()
    -- ⏳ chưa có UNIQUE (user_id, part_id, grammar_topic_id, vocab_topic_id[, difficulty]);
    --    consumer tự tra dòng có sẵn trước khi insert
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

Embedding của `questions` / `knowledge_bases` thuộc content-svc. ai-svc chỉ tính embedding (`POST /rag/embed`) rồi gọi API content-svc để lưu, không ghi thẳng vào `content_svc`. Giải thích RAG cache ở `content_svc.questions` (`ai_explanation`, `ai_choice_explanations`), không có bảng riêng ở ai-svc.

```sql
-- FR-20: gợi ý bài luyện (AI Coach tạo / nhiệm vụ lộ trình / gợi ý học tiếp) và việc học viên làm theo
CREATE TABLE recommendation_logs (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- có index
    recommended_test_id UUID,
    reason TEXT,
    source VARCHAR(20),                     -- coach_created | path_task | next_action
    dimension_type VARCHAR(20),             -- chiều năng lực mà gợi ý nhắm tới
    dimension_id INT,
    was_accepted BOOLEAN,                   -- đã bấm theo (nộp bài cũng tính)
    completed_at TIMESTAMP,                 -- tầng 2: nộp bài mở từ link có rec=<id>
    completed_attempt_id UUID,              --   (practice-svc báo qua /coach/internal/recommendations/{id}/completed)
    created_at TIMESTAMP DEFAULT now()
);

-- Job sinh nội dung bất đồng bộ: router /generate tạo job (status='queued') rồi publish job_id vào queue
-- 'ai.generation_jobs'. Container ai-consumer xử lý và ghi kết quả về content-svc (docs/AI_GENERATION_FLOW.md).
CREATE TABLE ai_generation_jobs (
    id UUID PRIMARY KEY,
    job_type VARCHAR(50),                   -- generate_question | generate_vocabulary | generate_vocabulary_audio
    input_payload JSONB,
    output_payload JSONB,
    status VARCHAR(20) DEFAULT 'queued',    -- queued, processing, done, failed
    requested_by UUID,                      -- người yêu cầu lô
    pool VARCHAR(10),                       -- exam | practice
    source_page VARCHAR(20),                -- practice_pool | exam_pool | test_builder | bank | overview
    test_id UUID,                           -- lô sinh cho đề nào (tạo đề bằng AI)
    batch_id UUID,                          -- đợt nhiều lô
    created_at TIMESTAMP DEFAULT now(),
    finished_at TIMESTAMP
);

-- Người soạn giữ hay sửa nhãn AI gợi ý khi lưu câu (tỉ lệ chấp nhận nhãn cho báo cáo)
CREATE TABLE ai_label_feedback (
    id UUID PRIMARY KEY,
    question_id UUID NOT NULL,              -- có index; soft ref → content_svc.questions
    user_id UUID,
    part VARCHAR(5),
    suggested JSONB,
    final JSONB,
    kept_difficulty BOOLEAN,
    kept_topics BOOLEAN,
    kept_formats BOOLEAN,
    created_at TIMESTAMP DEFAULT now()
);

-- AI Coach: cuộc trò chuyện + tin nhắn. Lượt chạy đang xử lý nằm ở Redis (POST /coach/runs + thăm dò).
CREATE TABLE coach_conversations (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- có index
    title VARCHAR(120) NOT NULL,
    attempt_id UUID,                        -- cuộc mở từ "Hỏi Coach về bài này": các lượt sau vẫn hỏi về bài đó
    created_at TIMESTAMP DEFAULT now(),
    updated_at TIMESTAMP DEFAULT now(),
    deleted_at TIMESTAMP
);

CREATE TABLE coach_messages (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES coach_conversations(id) ON DELETE CASCADE,   -- có index
    role VARCHAR(10) NOT NULL,              -- user | assistant
    content TEXT NOT NULL,
    reply JSONB,                            -- câu trả lời đầy đủ (tool_trace, actions, fallback, model_used)
    created_at TIMESTAMP DEFAULT now()
);

-- Bản tin hôm nay của Coach (mọi thiết bị dùng chung một bản / ngày)
CREATE TABLE coach_briefs (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,                  -- có index
    day DATE NOT NULL,
    reply JSONB NOT NULL,
    created_at TIMESTAMP DEFAULT now(),
    CONSTRAINT uq_coach_briefs_user_day UNIQUE (user_id, day)
);
```

Bảng `ai_error_analyses`, `learning_roadmaps` (ai-svc) và `user_format_stats` (analytics-svc) trong thiết kế cũ không còn model nên đã bỏ; DB đã có thì chạy `scripts/dev/drop_unused_tables.sql`.

---

## 9. Index

**Đã có** (sinh bởi migration TypeORM / SQLAlchemy, khai báo trong entity / model):
- Khóa chính, các cột / ràng buộc `UNIQUE` ở trên, unique index một phần (`UQ_knowledge_bases_slug`, `ux_notifications_user_dedupe`).
- Cả 2 cột của mọi bảng nối n-n: `user_roles`, `role_permissions`, `question_grammar_topics`, `question_vocab_topics`, `question_question_formats`, `vocabulary_set_items`.
- user_svc: `refresh_tokens(token_hash)`, `oauth_accounts(user_id)`, `notifications(user_id, created_at)`, `audit_logs(actor_id, created_at)`, `audit_logs(created_at)`.
- content_svc: `vocabulary(owner_id)`, `vocabulary_sets(source_test_id)`, `dictation_progress(user_id, updated_at)`.
- practice_svc (migration `AddPracticeLookupIndexes`): `attempts(user_id, submitted_at)`, `learning_paths(user_id, status)`, và cột khóa ngoại `attempt_answers(attempt_id)`, `attempt_answer_gradings(attempt_answer_id)`, `learning_path_modules(path_id)`, `learning_path_tasks(module_id)`. `attempts.test_id` không có index riêng: "đề đã làm" lọc `test_id` trong các lượt của một học viên.
- Phía Python: `user_id` của mọi bảng analytics / ai; `answer_events` (xem mục 7, gồm GIN trên `grammar_topic_ids`), `skill_mastery_history(user_id, dimension_type, dimension_id, snapshot_at)`, `ai_label_feedback(question_id)`, `coach_messages(conversation_id)`.

**⏳ Chưa có, nên thêm bằng migration khi dữ liệu lớn** (quy mô demo vài nghìn câu / vài trăm attempt chưa cần):

```sql
-- content_svc: lọc câu hỏi, lịch ôn từ vựng
CREATE INDEX idx_questions_part ON content_svc.questions(part_id);
CREATE INDEX idx_questions_passage ON content_svc.questions(passage_id);
CREATE INDEX idx_questions_review_status ON content_svc.questions(review_status);
CREATE INDEX idx_vocab_progress_user_next ON content_svc.user_vocabulary_progress(user_id, next_review_at);
CREATE INDEX idx_vocabulary_topic ON content_svc.vocabulary(topic_id);

-- RAG / kiểm trùng: vector similarity (hnsw không cần dữ liệu sẵn như ivfflat)
CREATE INDEX idx_kb_embedding ON content_svc.knowledge_bases USING hnsw (embedding vector_cosine_ops);
CREATE INDEX idx_questions_embedding ON content_svc.questions USING hnsw (embedding vector_cosine_ops);
```

---

## 10. Thiết kế ban đầu nhưng chưa triển khai (⏳)

| Hạng mục | Trạng thái |
|---|---|
| Trigger `check_test_question_exam_match` (câu hỏi trong test phải cùng `exam_id`) | Chưa có migration. `tests.exam_id` cũng không có FK. |
| `vocabulary_set_items.order_no` | Chưa có. |
| UNIQUE trên `user_skill_stats` | Chưa có (consumer tự tra trước khi insert). |
| Rubric Speaking / Writing (`attempt_answer_gradings`, `attempt_answers.answer_audio_url`) | Giữ bảng / cột cho TOEIC SW (NFR-4), LR chưa ghi. |
| Duyệt chủ đề do AI đề xuất (`grammar_topics.review_status`, `vocab_topics.review_status`) | Có cột, chưa có luồng (SRS B.6). |
| Outbox cho `attempt.submitted` | Chưa có: RabbitMQ sập đúng lúc nộp bài thì mất event (bài vẫn lưu; `/admin/recompute` dựng lại analytics từ `answer_events` của các bài đã xử lý). |
| Alembic cho `analytics_svc`, `ai_svc` | Chưa cấu hình, đang dùng `create_all` + `ADDED_COLUMNS`. |
| Index content_svc + vector HNSW ở mục 9 | Chưa thêm (practice_svc đã có). |

---

## 11. Sơ đồ quan hệ tổng quát (mức cao)

`──<` = 1-n có FK. `··>` = soft reference (không FK, thường xuyên schema).

```
content_svc
  exams ──< parts ──< questions ──< choices
  parts ──< passages ──< questions
  parts ──< question_formats
  questions ──< question_revisions
  questions >──< grammar_topics / vocab_topics / question_formats   (n-n)
  tests ──< test_questions >── questions
  tests ──< test_passages >── passages
  tests.exam_id ··> exams
  questions / passages ──< dictation_tracks ──< dictation_progress ··> users
  vocab_topics ──< vocabulary ──< user_vocabulary_progress
  vocabulary_sets >──< vocabulary   (n-n);  vocabulary_sets.source_test_id ··> tests
  knowledge_bases;  code_counters

user_svc
  users ──< user_roles >── roles ──< role_permissions >── permissions
  users ──< refresh_tokens / oauth_accounts / email_verification_tokens / password_reset_tokens
  users ──< notifications
  users ──< user_exam_goals ··> content_svc.exams
  audit_logs ··> users (actor_id, không FK)

practice_svc
  attempts ──< attempt_answers ──< attempt_answer_gradings
  attempts ──< attempt_scores
  attempts ··> users, content_svc.tests
  attempt_answers ··> content_svc.questions / question_revisions
  learning_paths ──< learning_path_modules ──< learning_path_tasks
  learning_paths ··> user_svc.user_exam_goals;  learning_path_tasks ··> content_svc (reference_id)

analytics_svc
  answer_events / skill_mastery / skill_mastery_history / processed_attempts ··> users, practice_svc.attempts
  question_calibration ··> content_svc.questions
  user_skill_stats / score_predictions ··> users, content_svc taxonomy

ai_svc
  coach_conversations ──< coach_messages;  coach_briefs ··> users
  recommendation_logs ··> users, content_svc.tests
  ai_label_feedback ··> content_svc.questions
  ai_generation_jobs ··> content_svc.tests (test_id)
```

---

## 12. Điểm cần lưu ý khi bảo vệ khóa luận

- Hội đồng thường hỏi **vì sao tách bảng A khỏi bảng B**. Chuẩn bị lý do, vd:
  - `question_revisions` tách khỏi `questions` để giữ lịch sử và xem lại bài cũ đúng nội dung lúc làm (FR-15).
  - `attempt_scores` tách theo skill vì mỗi kỳ thi có thang điểm khác nhau.
  - `test_passages` tách riêng vì intro/audio của passage phụ thuộc ngữ cảnh đề.
  - `learning_paths` nằm ở practice_svc vì task gắn trực tiếp với attempt và tiến độ.
  - `answer_events` lặp lại dữ liệu của `attempt_answers` có chủ đích: analytics-svc không đọc schema practice_svc, và cần bản sao bất biến để tính lại mô hình (`/admin/recompute`, đánh giá E1).
  - `skill_mastery` (bản hiện tại) tách khỏi `skill_mastery_history` (chuỗi thời gian) để đọc dashboard nhanh mà vẫn vẽ được tiến bộ.
- "Mở rộng sang IELTS/HSK/SW thế nào": `exams`, `parts`, `question_types`, `attempt_scores`, `attempt_answer_gradings`, `score_conversion_tables` đã tách sẵn, không cần thiết kế lại domain Practice/Analytics/AI.
- Ghi vào phần "giới hạn & hướng phát triển":
  - Các hạng mục ⏳ ở mục 10.
  - Chưa có cache/materialized view cho analytics ở quy mô lớn.
- Chuẩn bị 1 bản **ERD trực quan** (dbdiagram.io/drawSQL) từ schema này cho báo cáo SRS/DDD.
