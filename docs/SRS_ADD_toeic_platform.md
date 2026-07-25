# Tài liệu Đặc tả & Thiết kế Kiến trúc (rút gọn)
## Nền tảng luyện thi TOEIC ứng dụng AI Agent & Learning Analytics

Sinh viên thực hiện: Phan Tấn Duy, Nguyễn Trung Hậu
GVHD: Tôn Long Phước
Học kỳ: HK1 2026-2027

---

# PHẦN A — SRS RÚT GỌN (Software Requirements Specification)

## A.1. Giới thiệu

### A.1.1. Mục đích
Tài liệu mô tả yêu cầu chức năng và phi chức năng của nền tảng luyện thi TOEIC tích hợp AI Agent (phân tích lỗi, sinh lộ trình học) và Learning Analytics (thống kê năng lực theo chủ đề ngữ pháp/từ vựng/dạng bài). Phạm vi triển khai thực tế của khóa luận là **TOEIC LR** (Listening & Reading); thiết kế đã chừa sẵn chỗ neo cho TOEIC SW và các kỳ thi khác (IELTS, HSK, JLPT) nhưng không nằm trong phạm vi cài đặt bắt buộc.

### A.1.2. Đối tượng người dùng (Actor)
| Actor | Mô tả |
|---|---|
| Student | Người học, luyện thi, xem thống kê năng lực, nhận gợi ý AI |
| Content Manager / Admin | Duyệt nội dung do AI sinh (câu hỏi, từ vựng, chủ đề), quản trị đề thi |
| AI Agent | Actor hệ thống — tự động phân tích lỗi, sinh lộ trình, sinh nội dung luyện tập |

### A.1.3. Phạm vi theo giai đoạn
- **MVP (demo giữa kỳ):** đăng ký/đăng nhập, ngân hàng câu hỏi trắc nghiệm (Part 1-7), làm bài thi (full test/mini test/luyện theo Part), chấm điểm tự động, xem lại bài làm.
- **Giai đoạn mở rộng (báo cáo cuối):** AI phân tích lỗi (RAG), thống kê năng lực theo chủ đề/dạng bài, dự đoán điểm.
- **Nếu còn thời gian:** lộ trình học do AI sinh, TOEIC Speaking/Writing, sinh câu hỏi tự động.

## A.2. Yêu cầu chức năng

### A.2.1. Quản lý tài khoản & phân quyền (User & Auth)
- FR-1: Đăng ký, đăng nhập, làm mới token (JWT + refresh token).
- FR-2: Phân quyền theo vai trò (RBAC): student, admin, content_manager.
- FR-3: Người dùng đặt mục tiêu điểm số theo từng kỳ thi (có thể theo đuổi nhiều kỳ thi cùng lúc).

### A.2.2. Quản lý nội dung luyện thi (Content)
- FR-4: Quản trị ngân hàng câu hỏi theo Part, có phân loại theo loại đoạn văn/loại câu hỏi.
- FR-5: Sửa nội dung câu hỏi phải lưu lại phiên bản cũ (không được làm sai lệch lịch sử bài làm của học viên đã làm trước đó).
- FR-6: Gắn nhãn câu hỏi theo chủ đề ngữ pháp, chủ đề từ vựng, và dạng bài (kỹ năng làm bài) — hỗ trợ phân tích lỗi chi tiết sau này.
- FR-7: Tạo đề thi (full test/mini test/luyện theo Part) từ ngân hàng câu hỏi.
- FR-8: Nội dung do AI sinh (câu hỏi, chủ đề mới) phải qua bước duyệt (`review_status`) trước khi hiển thị cho học viên.

### A.2.3. Luyện tập & Chấm điểm (Practice)
- FR-9: Học viên làm bài theo 3 chế độ: full test, mini test, luyện theo Part, có giới hạn thời gian tùy chọn.
- FR-10: Hệ thống chấm điểm tự động cho câu trắc nghiệm ngay khi nộp bài.
- FR-11: Quy đổi điểm thô sang điểm scaled theo bảng quy đổi chính thức của từng kỳ thi (không hardcode công thức).
- FR-12: Xem lại bài làm kèm đáp án đúng/sai theo đúng phiên bản câu hỏi đã làm tại thời điểm đó.

### A.2.4. Từ vựng (Vocabulary)
- FR-13: Học viên tra cứu, học từ vựng theo bộ từ dựng sẵn hoặc theo từ xuất hiện trong câu hỏi đã làm sai.
- FR-14: Theo dõi mức độ ghi nhớ từng từ theo cơ chế lặp lại ngắt quãng (spaced repetition).

### A.2.5. AI Agent
- FR-15: Phân tích lỗi sai của học viên bằng RAG — giải thích tại sao sai, dựa trên ngữ cảnh câu hỏi/ngữ pháp/từ vựng liên quan.
- FR-16: Sinh lộ trình học cá nhân hóa theo mục tiêu điểm và năng lực hiện tại.
- FR-17: Gợi ý bài luyện tiếp theo dựa trên điểm yếu đã phát hiện; ghi nhận học viên có làm theo gợi ý không để đánh giá hiệu quả AI Agent.

### A.2.6. Learning Analytics
- FR-18: Thống kê độ chính xác theo chủ đề ngữ pháp/từ vựng.
- FR-19: Thống kê độ chính xác theo dạng bài (kỹ năng làm bài, độc lập với kiến thức ngôn ngữ).
- FR-20: Dự đoán điểm số dựa trên lịch sử luyện tập.

### A.2.7. Quản trị (Admin)
- FR-21: Duyệt/từ chối nội dung do AI đề xuất (câu hỏi, chủ đề, từ vựng).
- FR-22: Ghi log mọi thao tác quản trị quan trọng (audit log) để truy vết.

## A.3. Yêu cầu phi chức năng

| Mã | Yêu cầu |
|---|---|
| NFR-1 | Chấm điểm trắc nghiệm phải trả kết quả tức thời sau khi nộp bài (không chờ AI). |
| NFR-2 | Phân tích lỗi bằng AI (RAG) là tác vụ bất đồng bộ, không chặn luồng nộp bài của học viên. |
| NFR-3 | Dữ liệu lịch sử làm bài không được thay đổi/mất khi nội dung câu hỏi được chỉnh sửa sau đó. |
| NFR-4 | Hệ thống chịu được việc mở rộng thêm kỳ thi mới (IELTS, HSK...) mà không phải thiết kế lại domain Practice/Analytics/AI. |
| NFR-5 | Mỗi service có thể triển khai, scale độc lập (đúng tinh thần microservices đã chọn). |
| NFR-6 | Xác thực không tạo network call thêm vào các service nghiệp vụ ở mỗi request (JWT tự verify cục bộ). |

## A.4. Giả định & Ràng buộc
- Chỉ triển khai đầy đủ TOEIC LR trong phạm vi khóa luận; TOEIC SW là "nice-to-have".
- Không tự tạo mô hình AI/LLM riêng — dùng LLM có sẵn qua API (OpenAI/Gemini) hoặc mô hình mở (Ollama) cho môi trường dev.
- Không yêu cầu multi-tenant, không yêu cầu SSO với hệ thống bên ngoài.

---

# PHẦN B — ADD (Architecture Design Document)

## B.1. Kiến trúc tổng quan

Hệ thống triển khai theo kiến trúc **microservices thật** (network boundary thật giữa các service, không chỉ tách schema), gồm 5 service nghiệp vụ + 1 API Gateway:

```
                         ┌───────────────┐
                         │  API Gateway  │  (NestJS, entry point cho FE)
                         └───────┬───────┘
        ┌───────────┬───────────┼───────────┬───────────┐
        ▼           ▼           ▼           ▼           ▼
   user_svc    content_svc  practice_svc analytics_svc  ai_svc
  (NestJS)      (NestJS)     (NestJS)    (FastAPI)     (FastAPI)
        │           │           │           │           │
        └─────────┬─┴───────────┴─────┬─────┴───────────┘
                   ▼                   ▼
              PostgreSQL           RabbitMQ (async event)
             (+ pgvector)               │
                                    Redis / MinIO
```

Giao tiếp:
- **Đồng bộ (REST):** khi cần kết quả ngay để trả về cho người dùng — vd `practice_svc` gọi `content_svc` lấy câu hỏi khi bắt đầu attempt.
- **Bất đồng bộ (RabbitMQ):** khi không cần chặn phản hồi — vd `practice_svc` publish sự kiện `attempt.submitted`, `analytics_svc` và `ai_svc` cùng subscribe để cập nhật thống kê / sinh phân tích lỗi.

## B.2. Phân rã service & trách nhiệm

| Service | Stack | Trách nhiệm chính | Bảng dữ liệu chính (xem ERD) |
|---|---|---|---|
| `user_svc` | NestJS | Auth (JWT), RBAC, mục tiêu học tập | users, roles, permissions, refresh_tokens, user_exam_goals |
| `content_svc` | NestJS | Ngân hàng câu hỏi, đề thi, taxonomy, từ vựng | exams, parts, questions, question_revisions, choices, tests, vocabulary, grammar_topics, vocab_topics... |
| `practice_svc` | NestJS | Làm bài, chấm điểm, quy đổi điểm | attempts, attempt_answers, attempt_answer_gradings, attempt_scores, score_conversion_tables |
| `analytics_svc` | FastAPI | Thống kê năng lực, dự đoán điểm | user_skill_stats, user_format_stats, score_predictions |
| `ai_svc` | FastAPI | RAG error analysis, roadmap, sinh nội dung | ai_error_analyses, learning_roadmaps, recommendation_logs, ai_generation_jobs |

**Phân công:** Người A phụ trách `user_svc` + `content_svc` + `practice_svc` (cùng NestJS, share package `shared` trong Turborepo monorepo); Người B phụ trách `analytics_svc` + `ai_svc` (cùng Python/FastAPI).

## B.3. Quyết định kiến trúc quan trọng (ADR rút gọn)

### ADR-1: Không tách Identity Service riêng khỏi `user_svc`
**Quyết định:** Auth và Profile gộp trong `user_svc`, chỉ tách rõ ở tầng module bên trong.
**Lý do:** Dùng JWT stateless — mọi service khác tự verify chữ ký token cục bộ (chung public key/secret) mà không cần gọi mạng sang `user_svc` mỗi request. Tách Identity Service riêng chỉ có giá trị khi cần SSO đa sản phẩm, OAuth2/IdP ngoài, hoặc session-based auth — không áp dụng cho phạm vi hiện tại.
**Đánh đổi:** Nếu sau này cần SSO/OAuth, có thể tách ra dễ dàng vì ranh giới module `auth` đã rõ từ đầu.

### ADR-2: `question_revisions` tách khỏi `questions`
**Quyết định:** Sửa nội dung câu hỏi phải insert dòng mới vào `question_revisions`, không update trực tiếp `questions`.
**Lý do:** `attempt_answers` neo vào đúng `question_revision_id` — tránh lịch sử làm bài bị sai lệch âm thầm khi admin sửa câu hỏi sau khi học viên đã làm.

### ADR-3: FK giữa các service là "soft reference"
**Quyết định:** Cột như `user_id`, `question_id` khi tham chiếu sang service khác không khai báo `FOREIGN KEY` vật lý.
**Lý do:** Mỗi service có database/schema riêng khi deploy thật — FK xuyên database không khả thi ở PostgreSQL. Ràng buộc toàn vẹn dữ liệu cho các cột này do tầng ứng dụng đảm nhiệm (validate khi gọi API sang service khác).

### ADR-4: Đa kỳ thi quy về bảng `exams` từ đầu
**Quyết định:** Mọi thứ đặc thù theo kỳ thi (Part, loại câu hỏi, thang điểm) đều tham chiếu tới `exams`, không hardcode riêng cho TOEIC.
**Lý do:** Cho phép mở rộng IELTS/HSK/JLPT sau này mà không cần thiết kế lại domain Content/Practice/Analytics/AI — chỉ cần thêm dòng `exams` + `parts` + seed dữ liệu tương ứng.

### ADR-5: Điểm số lưu theo skill (`attempt_scores`), không hardcode cột
**Quyết định:** Dùng bảng `attempt_scores(skill, score, max_score)` thay vì cột cứng `listening_score`/`reading_score`.
**Lý do:** Mỗi kỳ thi có thang điểm và số kỹ năng khác nhau (TOEIC LR: 2 kỹ năng, IELTS: 4 kỹ năng, thang band khác hẳn) — thiết kế linh hoạt tránh phải `ALTER TABLE` khi thêm kỳ thi mới.

## B.4. Thiết kế dữ liệu (tóm tắt)

Xem chi tiết đầy đủ tại `thiet_ke_db_schema_toeic_v4.md` và ERD trực quan (`toeic_schema_erd.eraser` / hình xuất từ Eraser.io). Tóm tắt 5 domain:

1. **Exam & Taxonomy** (`content_svc`): `exams`, `parts`, `passage_types`, `question_types`, `question_formats`, `grammar_topics`, `vocab_topics` — nền tảng, mọi domain khác tham chiếu tới đây.
2. **User & Auth** (`user_svc`): `users`, `roles`, `permissions`, `refresh_tokens`, `user_exam_goals`.
3. **Content — câu hỏi & đề thi** (`content_svc`): `tests`, `passages`, `questions`, `question_revisions`, `choices`, `test_questions` + các bảng gắn nhãn n-n.
4. **Vocabulary** (`content_svc`): `vocabulary`, `question_vocabulary`, `user_vocabulary_progress`, `vocabulary_sets`.
5. **Practice** (`practice_svc`): `attempts`, `attempt_answers`, `attempt_answer_gradings`, `score_conversion_tables`, `attempt_scores`.
6. **Analytics** (`analytics_svc`): `user_skill_stats`, `user_format_stats`, `score_predictions`.
7. **AI Agent** (`ai_svc`): `ai_error_analyses`, `learning_roadmaps`, `recommendation_logs`, `ai_generation_jobs`.

## B.5. Luồng nghiệp vụ chính (mô tả tuần tự)

**Luồng làm bài & chấm điểm (MVP):**
1. Student gọi `practice_svc` để bắt đầu attempt → `practice_svc` gọi REST sang `content_svc` lấy danh sách câu hỏi của `test_id`.
2. Student nộp bài → `practice_svc` chấm điểm trắc nghiệm ngay (so `selected_choice_id` với đáp án đúng tại `question_revision_id` tương ứng), lưu `attempt_scores`.
3. `practice_svc` publish message `attempt.submitted` lên RabbitMQ.
4. `analytics_svc` subscribe → cập nhật `user_skill_stats`/`user_format_stats`.
5. `ai_svc` subscribe → sinh `ai_error_analyses` cho các câu sai (RAG: embedding câu hỏi + retrieval context + gọi LLM giải thích).

## B.6. Giới hạn & hướng phát triển
- Chưa xử lý concurrency khi nhiều học viên cùng sửa 1 câu hỏi (out of scope cho khóa luận).
- Chưa có cơ chế cache/materialized view cho Analytics ở quy mô lớn — dùng aggregate query trực tiếp là đủ cho phạm vi demo.
- Retry/circuit breaker giữa các service dừng ở mức cơ bản (try/catch + retry 1-2 lần), chưa dùng pattern phức tạp (Hystrix-style) vì vượt phạm vi thời gian khóa luận.
- Identity Service tách riêng, đa tenant, SSO là hướng phát triển nếu mở rộng thành sản phẩm đa kỳ thi thật sự.
