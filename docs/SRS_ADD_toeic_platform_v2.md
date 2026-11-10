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
- **MVP (demo giữa kỳ):** đăng ký/đăng nhập (kèm xác minh email + đăng nhập Google), ngân hàng câu hỏi trắc nghiệm (Part 1-7), làm bài thi (full test/mini test/luyện theo Part), chấm điểm tự động, xem lại bài làm.
- **Giai đoạn mở rộng (báo cáo cuối):** AI phân tích lỗi (RAG), thống kê năng lực theo chủ đề/dạng bài, dự đoán điểm.
- **Nếu còn thời gian:** lộ trình học do AI sinh, TOEIC Speaking/Writing, sinh câu hỏi tự động, quên mật khẩu.

## A.2. Yêu cầu chức năng

### A.2.1. Quản lý tài khoản & phân quyền (User & Auth)
- FR-1: Đăng ký (username/fullname/email/password), xác minh tài khoản qua email trước khi đăng nhập được.
- FR-2: Đăng nhập bằng username-hoặc-email + password, hoặc đăng nhập bằng Google (OAuth 2.0) — tự động liên kết nếu email trùng tài khoản local đã có.
- FR-3: Làm mới phiên đăng nhập qua refresh token, có cơ chế chống đăng xuất oan khi nhiều request làm mới token gửi gần như đồng thời (xem NFR-7).
- FR-4: Phân quyền theo vai trò (RBAC): student, admin, content_manager.
- FR-5: Đăng nhập từ `web-admin` bị từ chối ngay tại backend nếu tài khoản không có vai trò admin/content_manager (không chỉ kiểm tra ở giao diện).
- FR-6: Người dùng đặt mục tiêu điểm số theo từng kỳ thi (có thể theo đuổi nhiều kỳ thi cùng lúc).

### A.2.2. Quản lý nội dung luyện thi (Content)
- FR-7: Quản trị ngân hàng câu hỏi theo Part, có phân loại theo loại đoạn văn/loại câu hỏi.
- FR-8: Sửa nội dung câu hỏi phải lưu lại phiên bản cũ (không được làm sai lệch lịch sử bài làm của học viên đã làm trước đó).
- FR-9: Gắn nhãn câu hỏi theo chủ đề ngữ pháp, chủ đề từ vựng, và dạng bài (kỹ năng làm bài) — hỗ trợ phân tích lỗi chi tiết sau này.
- FR-10: Tạo đề thi (full test/mini test/luyện theo Part) từ ngân hàng câu hỏi.
- FR-11: Nội dung do AI sinh (câu hỏi, chủ đề mới) phải qua bước duyệt (`review_status`) trước khi hiển thị cho học viên.

### A.2.3. Luyện tập & Chấm điểm (Practice)
- FR-12: Học viên làm bài theo 3 chế độ: full test, mini test, luyện theo Part, có giới hạn thời gian tùy chọn.
- FR-13: Hệ thống chấm điểm tự động cho câu trắc nghiệm ngay khi nộp bài.
- FR-14: Quy đổi điểm thô sang điểm scaled theo bảng quy đổi chính thức của từng kỳ thi (không hardcode công thức).
- FR-15: Xem lại bài làm kèm đáp án đúng/sai theo đúng phiên bản câu hỏi đã làm tại thời điểm đó.

### A.2.4. Từ vựng (Vocabulary)
- FR-16: Học viên tra cứu, học từ vựng theo bộ từ dựng sẵn hoặc theo từ xuất hiện trong câu hỏi đã làm sai.
- FR-17: Theo dõi mức độ ghi nhớ từng từ theo cơ chế lặp lại ngắt quãng (spaced repetition).

### A.2.5. AI Agent
- FR-18: Phân tích lỗi sai của học viên bằng RAG — giải thích tại sao sai, dựa trên ngữ cảnh câu hỏi/ngữ pháp/từ vựng liên quan.
- FR-19: Sinh lộ trình học cá nhân hóa theo mục tiêu điểm và năng lực hiện tại.
- FR-20: Gợi ý bài luyện tiếp theo dựa trên điểm yếu đã phát hiện; ghi nhận học viên có làm theo gợi ý không để đánh giá hiệu quả AI Agent.

### A.2.6. Learning Analytics
- FR-21: Thống kê độ chính xác theo chủ đề ngữ pháp/từ vựng.
- FR-22: Thống kê độ chính xác theo dạng bài (kỹ năng làm bài, độc lập với kiến thức ngôn ngữ).
- FR-23: Dự đoán điểm số dựa trên lịch sử luyện tập.

### A.2.7. Quản trị (Admin)
- FR-24: Duyệt/từ chối nội dung do AI đề xuất (câu hỏi, chủ đề, từ vựng).
- FR-25: Ghi log mọi thao tác quản trị quan trọng (audit log) để truy vết. Gateway ghi mọi thao tác thay đổi dữ liệu của admin / content_manager và mọi lần đăng nhập cổng quản trị vào `user_svc.audit_logs`; admin xem ở trang "Nhật ký quản trị" (chi tiết: `docs/auth/AUTH_DESIGN.md` §11.1).

## A.3. Yêu cầu phi chức năng

| Mã | Yêu cầu |
|---|---|
| NFR-1 | Chấm điểm trắc nghiệm phải trả kết quả tức thời sau khi nộp bài (không chờ AI). |
| NFR-2 | Phân tích lỗi bằng AI (RAG) là tác vụ bất đồng bộ, không chặn luồng nộp bài của học viên. |
| NFR-3 | Dữ liệu lịch sử làm bài không được thay đổi/mất khi nội dung câu hỏi được chỉnh sửa sau đó. |
| NFR-4 | Hệ thống chịu được việc mở rộng thêm kỳ thi mới (IELTS, HSK...) mà không phải thiết kế lại domain Practice/Analytics/AI. |
| NFR-5 | Mỗi service có thể triển khai, scale độc lập (đúng tinh thần microservices đã chọn), kể cả `api-gateway` (qua Traefik). |
| NFR-6 | Xác thực không tạo network call thêm vào các service nghiệp vụ ở mỗi request (JWT tự verify cục bộ bằng public key, RS256). |
| NFR-7 | Nhiều request làm mới token gần như đồng thời (vd F5 dashboard) không được làm học viên bị đăng xuất oan (Refresh Token Rotation Grace Period). |
| NFR-8 | Token truy cập không được lưu ở nơi JavaScript phía client đọc được (chống đánh cắp qua XSS). |
| NFR-9 | Có giới hạn tần suất cho các endpoint nhạy cảm (`/auth/login`, `/auth/register`) để giảm rủi ro brute-force và email bombing. |

## A.4. Giả định & Ràng buộc
- Chỉ triển khai đầy đủ TOEIC LR trong phạm vi khóa luận; TOEIC SW là "nice-to-have".
- Không tự tạo mô hình AI/LLM riêng — dùng LLM có sẵn qua API (OpenAI/Gemini) hoặc mô hình mở (Ollama) cho môi trường dev.
- Không yêu cầu multi-tenant, không yêu cầu SSO với hệ thống bên ngoài.
- Không tự dựng JWKS endpoint động — phân phối public/private key qua biến môi trường tĩnh (xem ADR-6).

---

# PHẦN B — ADD (Architecture Design Document)

## B.1. Kiến trúc tổng quan

Hệ thống triển khai theo kiến trúc **microservices thật** (network boundary thật giữa các service, không chỉ tách schema), gồm 5 service nghiệp vụ + API Gateway (kiêm BFF cho auth) + 2 web app + Traefik làm service discovery/load balancer:

```
                    web-client (Next.js)     web-admin (Next.js)
                         │                          │
                         └───────────┬──────────────┘
                                     ▼
                              ┌────────────┐
                              │  Traefik   │  (entrypoint "public": FE/client → api-gateway,
                              └─────┬──────┘   entrypoint "web": nội bộ BE ↔ BE — discovery + LB cho cả 2 tầng)
                                    ▼
                              ┌────────────┐
                              │ api-gateway│  (NestJS — route nghiệp vụ: forward mù theo
                              └──┬──────┬──┘   quy ước "gateway không business logic";
                                 │      │       RIÊNG module auth: có logic BFF — set/đọc
                                 │      │       cookie, dịch cookie ↔ Bearer header)
        ┌───────────┬───────────┼──────┴────┬───────────┐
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
- **Đồng bộ (REST) qua Traefik:** cả traffic public (client → `api-gateway`) và nội bộ (`api-gateway`/service → service khác) đều đi qua Traefik — Traefik tự phát hiện container (Docker provider) và load-balance nếu 1 service có nhiều instance, không cần dựng thêm Consul/Eureka (xem ADR-7).
- **Bất đồng bộ (RabbitMQ):** khi không cần chặn phản hồi — `practice_svc` publish `attempt.submitted`, `analytics_svc` subscribe để cập nhật năng lực / thống kê; `user_svc` publish `exam_goal.created`, `ai_svc` lập lộ trình; `ai_svc` đẩy job sinh nội dung vào `ai.generation_jobs` cho container `ai-consumer`. Giải thích lỗi sai (RAG) gọi đồng bộ khi học viên mở câu, có cache (xem B.5, B.6).
- **Xác thực:** `api-gateway` set/đọc cookie `httpOnly` (access + refresh token) và dịch thành header `Authorization: Bearer` khi forward sang service khác. Mỗi service tự verify chữ ký JWT bằng **public key RS256** cục bộ (ADR-6), không gọi mạng sang `user_svc`.

## B.2. Phân rã service & trách nhiệm

| Service | Stack | Trách nhiệm chính | Bảng dữ liệu chính (xem ERD/Data Dictionary) |
|---|---|---|---|
| `api-gateway` | NestJS | Entry point, BFF cho auth (cookie), forward các route khác | — |
| `web-client` | Next.js | Giao diện học viên | — |
| `web-admin` | Next.js | Giao diện quản trị (basePath `/admin`) | — |
| `user_svc` | NestJS | Auth (JWT RS256), RBAC theo quyền, OAuth Google, xác minh email, quên mật khẩu, mục tiêu học tập, thông báo, nhật ký quản trị | users, roles, permissions, role_permissions, refresh_tokens, oauth_accounts, email_verification_tokens, password_reset_tokens, user_exam_goals, notifications, audit_logs |
| `content_svc` | NestJS | Ngân hàng câu hỏi, đề thi, taxonomy, từ vựng, kho tri thức RAG, nghe chép | exams, parts, questions, question_revisions, choices, tests, vocabulary, vocabulary_sets, knowledge_bases, dictation_tracks, grammar_topics, vocab_topics... |
| `practice_svc` | NestJS | Làm bài, chấm điểm, quy đổi điểm, lộ trình học (lưu + bám tiến độ) | attempts, attempt_answers, attempt_answer_gradings, attempt_scores, score_conversion_tables, learning_paths, learning_path_modules, learning_path_tasks |
| `analytics_svc` | FastAPI | Mô hình năng lực (mastery), thống kê, dự đoán điểm | answer_events, skill_mastery, skill_mastery_history, question_calibration, processed_attempts, user_skill_stats, score_predictions |
| `ai_svc` | FastAPI | Giải thích RAG, lập lộ trình, AI Coach, sinh nội dung, gắn nhãn | recommendation_logs, ai_generation_jobs, ai_label_feedback, coach_conversations, coach_messages, coach_briefs |

**Phân công:** Người A phụ trách `user_svc` + `content_svc` + `practice_svc` + `api-gateway` (cùng NestJS); Người B phụ trách `analytics_svc` + `ai_svc` (cùng Python/FastAPI).

> **Cập nhật quan trọng so với thiết kế ban đầu:** repo hiện tại **không dùng Turborepo/pnpm workspace** như dự kiến lúc đầu — mỗi app trong `apps/` tự quản lý `package.json` độc lập, không có `packages/shared` dùng chung. Hệ quả: code dùng chung giữa các service NestJS (vd `JwtAuthGuard`, `PermissionsGuard` + decorator `@Permissions`, `InternalSecretGuard`) hiện đang **copy trực tiếp** vào từng service thay vì import từ package chung — đánh đổi chấp nhận được ở quy mô khóa luận (xem ADR-9).

## B.3. Quyết định kiến trúc quan trọng (ADR rút gọn)

### ADR-1: Không tách Identity Service riêng khỏi `user_svc`
**Quyết định:** Auth và Profile gộp trong `user_svc`, chỉ tách rõ ở tầng module bên trong.
**Lý do:** Dùng JWT stateless — mọi service khác tự verify chữ ký token cục bộ mà không cần gọi mạng sang `user_svc` mỗi request. Tách Identity Service riêng chỉ có giá trị khi cần SSO đa sản phẩm, OAuth2/IdP ngoài, hoặc session-based auth — không áp dụng cho phạm vi hiện tại.
**Đánh đổi:** Nếu sau này cần SSO/OAuth, có thể tách ra dễ dàng vì ranh giới module `auth` đã rõ từ đầu.

### ADR-2: `question_revisions` tách khỏi `questions`
**Quyết định:** Mỗi lần tạo / sửa câu hỏi ghi thêm một snapshot bất biến vào `question_revisions` (nội dung, giải thích, đáp án). Hàng `questions` + `choices` vẫn được cập nhật thành bản hiện hành (để soạn đề, lọc, gắn nhãn không phải ghép revision).
**Lý do:** `attempt_answers` neo vào đúng `question_revision_id`; chấm và xem lại bài cũ (FR-15) đọc theo snapshot đó, nên sửa câu sau khi học viên đã làm không làm sai lệch lịch sử.
**Đánh đổi:** câu nạp từ đề mẫu trước khi có revision thì `question_revision_id` NULL, xem lại theo bản hiện tại (xem B.6).

### ADR-3: FK giữa các service là "soft reference"
**Quyết định:** Cột như `user_id`, `question_id` khi tham chiếu sang service khác không khai báo `FOREIGN KEY` vật lý.
**Lý do:** Mỗi service có database/schema riêng khi deploy thật — FK xuyên database không khả thi ở PostgreSQL. Ràng buộc toàn vẹn dữ liệu cho các cột này do tầng ứng dụng đảm nhiệm. **Đã xác nhận qua migration thật:** FK vật lý chỉ tồn tại giữa các bảng cùng schema (vd trong nội bộ `content_svc`), đúng như thiết kế.

### ADR-4: Đa kỳ thi quy về bảng `exams` từ đầu
**Quyết định:** Mọi thứ đặc thù theo kỳ thi (Part, loại câu hỏi, thang điểm) đều tham chiếu tới `exams`, không hardcode riêng cho TOEIC.
**Lý do:** Cho phép mở rộng IELTS/HSK/JLPT sau này mà không cần thiết kế lại domain Content/Practice/Analytics/AI — chỉ cần thêm dòng `exams` + `parts` + seed dữ liệu tương ứng.

### ADR-5: Điểm số lưu theo skill (`attempt_scores`), không hardcode cột
**Quyết định:** Dùng bảng `attempt_scores(skill, score, max_score)` thay vì cột cứng `listening_score`/`reading_score`.
**Lý do:** Mỗi kỳ thi có thang điểm và số kỹ năng khác nhau — thiết kế linh hoạt tránh phải `ALTER TABLE` khi thêm kỳ thi mới.

### ADR-6: Ký JWT bằng RS256 (bất đối xứng), phân phối key qua biến môi trường tĩnh
**Quyết định:** `user_svc` giữ private key, ký token khi login/refresh. Các service còn lại chỉ giữ public key, chỉ đủ để verify — không dựng JWKS endpoint động.
**Lý do:** Nếu dùng HS256 (khóa đối xứng dùng chung), 1 service bị khai thác RCE (vd `practice_svc`, `ai_svc`) sẽ lộ secret và kẻ tấn công tự ký được token `admin` giả, chiếm quyền toàn hệ thống. RS256 loại bỏ rủi ro này vì service khác không có khả năng tự ký. JWKS endpoint động chỉ có giá trị khi có bên thứ ba cần verify độc lập hoặc cần xoay vòng key không muốn restart — không áp dụng ở quy mô 1 `docker-compose` tự quản lý.

### ADR-7: Traefik làm Service Discovery + Load Balancer, không dùng Consul/Eureka
**Quyết định:** Dùng Traefik (Docker provider, tự phát hiện container qua Docker socket) làm lớp discovery + LB cho cả 2 tầng: public (client → `api-gateway`) và nội bộ (BE ↔ BE).
**Lý do:** Ở quy mô mỗi service 1 instance cố định trong 1 `docker-compose`, DNS tĩnh của Docker network (mà Traefik khai thác) đã đủ — Consul/Eureka chỉ thật sự cần khi có nhiều instance cùng service cần load-balance động và theo dõi health liên tục lên/xuống, không phải trường hợp hiện tại.

### ADR-8: Refresh Token Rotation có Grace Period, chống race condition
**Quyết định:** Khi refresh token được dùng, không xoá ngay — đánh dấu `used_at` + `replaced_by_token_hash`, giữ trong 10 giây. Request refresh trùng lặp (cùng token cũ) trong khoảng này được trả lại đúng cặp token mới đã sinh, không bị coi là replay attack.
**Lý do:** Nhiều request 401 gần như đồng thời (vd F5 dashboard) dẫn đến nhiều lời gọi `/auth/refresh` song song cùng dùng 1 token cũ — nếu xoá ngay sau lần dùng đầu, request thứ 2 sẽ bị hiểu nhầm là tấn công replay và học viên bị đăng xuất oan. Đây là lỗi thật đã được phát hiện qua review kiến trúc trước khi code, không phải rủi ro lý thuyết.

### ADR-9: Không dựng `packages/shared`, chấp nhận copy code guard/decorator giữa các service NestJS
**Quyết định:** `JwtAuthGuard`, `PermissionsGuard` + decorator `@Permissions` (RBAC theo quyền, không theo tên vai trò) và guard secret nội bộ được copy trực tiếp vào từng service (`user_svc`, `content_svc`, `practice_svc`) thay vì tách thành package dùng chung.
**Lý do:** Repo thực tế không dùng Turborepo/pnpm workspace (khác dự kiến ban đầu) — dựng `packages/shared` lúc này phải dựng lại cả workspace tooling, không tương xứng với lợi ích (vài file nhỏ, 3 service dùng lại). Nếu sau này cần dùng chung nhiều hơn, cân nhắc dựng lại workspace.

## B.4. Thiết kế dữ liệu (tóm tắt)

Xem chi tiết đầy đủ tại `thiet_ke_db_schema_toeic_v4.md`, `DATA_DICTIONARY.md` (giải thích từng field), và ERD trực quan (`toeic_schema_erd.eraser`). Tóm tắt các domain:

1. **Exam & Taxonomy** (`content_svc`): `exams`, `parts`, `passage_types`, `question_types`, `question_formats`, `grammar_topics`, `vocab_topics` — nền tảng, mọi domain khác tham chiếu tới đây.
2. **User & Auth** (`user_svc`): `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `refresh_tokens`, `user_exam_goals`, `oauth_accounts`, `email_verification_tokens`, `password_reset_tokens`, `notifications`, `audit_logs`.
3. **Content — câu hỏi & đề thi** (`content_svc`): `tests`, `passages`, `questions`, `question_revisions`, `choices`, `test_questions`, `test_passages`, `code_counters` + các bảng gắn nhãn n-n; nghe chép `dictation_tracks`, `dictation_progress`; kho tri thức RAG `knowledge_bases`.
4. **Vocabulary** (`content_svc`): `vocabulary`, `user_vocabulary_progress`, `vocabulary_sets`, `vocabulary_set_items`.
5. **Practice** (`practice_svc`): `attempts`, `attempt_answers`, `attempt_answer_gradings`, `score_conversion_tables`, `attempt_scores`, `learning_paths`, `learning_path_modules`, `learning_path_tasks`.
6. **Analytics** (`analytics_svc`): `answer_events`, `skill_mastery`, `skill_mastery_history`, `question_calibration`, `processed_attempts`, `user_skill_stats`, `score_predictions`.
7. **AI Agent** (`ai_svc`): `recommendation_logs`, `ai_generation_jobs`, `ai_label_feedback`, `coach_conversations`, `coach_messages`, `coach_briefs`.

**So với thiết kế v2 ban đầu:** thêm các bảng phát sinh khi code (auth: `oauth_accounts`, `email_verification_tokens`, `password_reset_tokens`; thông báo, nhật ký quản trị, nghe chép, mô hình năng lực, AI Coach). Bỏ các bảng không có luồng ghi / đọc (rà soát 09/11/2026): `question_vocabulary`, `user_format_stats`, `ai_error_analyses`, `learning_roadmaps` — năng lực theo dạng câu nằm ở `skill_mastery` (chiều `listening_format`), giải thích AI cache ở `questions`, lộ trình ở `learning_paths`.

## B.5. Luồng nghiệp vụ chính (mô tả tuần tự)

**Luồng làm bài & chấm điểm (MVP):**
1. Student gọi `practice_svc` (qua `api-gateway`) để bắt đầu attempt → `practice_svc` gọi REST sang `content_svc` (qua Traefik) lấy danh sách câu hỏi của `test_id`.
2. Student nộp bài → `practice_svc` chấm điểm trắc nghiệm ngay (so `selected_choice_id` với đáp án đúng tại `question_revision_id` tương ứng), lưu `attempt_scores`.
3. `practice_svc` publish message `attempt.submitted` lên RabbitMQ.
4. `analytics_svc` subscribe → ghi `answer_events`, cập nhật `skill_mastery` (theo Part, chủ đề ngữ pháp, dạng câu nghe), độ khó câu, dự đoán điểm, `user_skill_stats`; báo tiến độ lộ trình cho `practice_svc`.
5. Khi học viên mở một câu sai ở màn xem lại, `content_svc` trả giải thích đã cache hoặc gọi `ai_svc` `/explain-question` (RAG: tìm mục tri thức liên quan trong `knowledge_bases` + gọi LLM, kèm đáp án học viên đã chọn — FR-18), rồi lưu vào `questions.ai_explanation` / `ai_choice_explanations`. Việc này không nằm trên luồng nộp bài nên không làm chậm bước 2 (NFR-1, NFR-2).

**Luồng đăng nhập (chi tiết đầy đủ xem `auth/AUTH_DESIGN.md`):**
1. Client gửi `POST /api/auth/login` (username-hoặc-email + password, kèm `portal: 'admin'|'client'` tùy app gọi).
2. `api-gateway` forward JSON sang `user_svc` — `user_svc` verify password (argon2id), kiểm tra role nếu `portal='admin'` (từ chối ngay nếu không đủ quyền — FR-5), ký access token (RS256) + sinh refresh token.
3. `api-gateway` nhận token, set cookie `httpOnly` (access + refresh), trả về client chỉ thông tin user (không trả token trong body).
4. Các request tiếp theo: `api-gateway` đọc cookie, dịch thành header `Authorization: Bearer`, forward sang service đích — service đích tự verify JWT bằng public key, không gọi lại `user_svc`.

## B.6. Giới hạn & hướng phát triển
- Chưa xử lý concurrency khi nhiều học viên cùng sửa 1 câu hỏi (out of scope cho khóa luận).
- Chưa có cơ chế cache/materialized view cho Analytics ở quy mô lớn — dùng aggregate query trực tiếp là đủ cho phạm vi demo.
- Retry/circuit breaker giữa các service dừng ở mức cơ bản (try/catch + retry 1-2 lần), chưa dùng pattern phức tạp (Hystrix-style) vì vượt phạm vi thời gian khóa luận.
- Identity Service tách riêng, đa tenant, SSO là hướng phát triển nếu mở rộng thành sản phẩm đa kỳ thi thật sự.
- `audit_logs` (FR-25) đã làm ở mức ghi và xem (lọc theo người làm, nhóm, kết quả, khoảng ngày); chưa có xuất file, cảnh báo tự động khi có thao tác bất thường, hay chính sách lưu trữ / xóa nhật ký cũ.
- **`vocabulary_set_items` thiếu cột thứ tự (`order_no`)** so với thiết kế gốc (`test_questions.order_no` đã có). Cần bổ sung nếu UI yêu cầu hiển thị từ vựng theo thứ tự cố định.
- Quên mật khẩu đã làm theo pattern của `email_verification_tokens` (bảng `password_reset_tokens`, link dùng một lần hết hạn 30 phút, đổi xong thu hồi mọi phiên). Trang Tài khoản của web-client có đổi mật khẩu khi đang đăng nhập (thu hồi phiên ở thiết bị khác) và sửa hồ sơ (họ tên, ảnh đại diện lưu MinIO). Chưa có đổi email (cần xác minh lại email mới) và xóa tài khoản.
- Giới hạn tần suất (NFR-9) đếm trong Redis dùng chung, theo IP và theo tài khoản (5 lần sai → khóa 15 phút). Chưa có CAPTCHA; khóa theo tài khoản có thể bị lợi dụng để khóa tạm tài khoản người khác 15 phút.
- Tối ưu DB cho Refresh Token Rotation (connection pooling riêng, cache...) không cần thiết ở tải demo khóa luận — `autovacuum` mặc định của Postgres xử lý đủ.

**Hạn chế đã biết so với yêu cầu (rà soát 09–10/11/2026):**
- **FR-8 / ADR-2:** sửa câu ghi revision nhưng vẫn cập nhật hàng `questions` thành bản hiện hành. Lịch sử bài làm vẫn đúng vì chấm và xem lại đọc theo `question_revision_id`; riêng câu nạp từ đề mẫu trước khi có revision (`question_revision_id` NULL) thì xem lại theo bản hiện tại.
- **FR-14:** chưa có bảng quy đổi chính thức (ETS không công bố). Cả hệ thống dùng một công thức xấp xỉ tuyến tính `raw × 4,95` (số câu đúng trên thang 100 câu / kỹ năng, làm tròn bội 5): chấm bài ở `practice_svc` (`score-formula.ts`), dự đoán điểm ở `analytics_svc` (`raw_to_scaled`) và đánh giá E1, nên điểm chấm và điểm dự đoán không lệch nhau (có test đối chiếu hai bên). `score_conversion_tables` giữ chỗ cho bảng riêng của từng kỳ thi; `seed:score-conversion` ghi bảng theo đúng công thức đó. Nạp một bảng khác công thức thì phải sửa `raw_to_scaled` của analytics theo.
- **FR-16:** "từ trong câu làm sai" là các từ của kho từ vựng chung (đã duyệt, từ 4 ký tự) xuất hiện nguyên từ trong nội dung / phương án / đoạn văn của các câu sai, tối đa 30 từ (`POST /vocabulary/from-questions`). Từ chưa có trong kho thì không được gợi ý: chưa tách từ / tra từ điển tự động, chưa khớp biến thể (số nhiều, chia động từ).
- **FR-18 / NFR-2:** giải thích RAG gọi đồng bộ khi học viên mở câu (có cache theo câu và theo lựa chọn sai), không qua hàng đợi như mô tả ban đầu. Vẫn đạt ý chính của NFR-2 vì không chặn bước nộp bài; lần mở đầu tiên của một câu phải chờ LLM vài giây.
- **FR-24:** duyệt được câu hỏi và từ vựng do AI sinh. Chủ đề (`grammar_topics` / `vocab_topics.review_status`) có cột nhưng AI chưa đề xuất chủ đề mới và chưa có màn duyệt chủ đề.
- **Sự kiện:** `attempt.submitted` chưa có outbox — RabbitMQ sập đúng lúc nộp bài thì bài vẫn lưu và có điểm nhưng analytics không nhận được bài đó (message lỗi khi xử lý thì có queue `attempt.submitted.failed` để phát lại).
- **CSRF:** chống CSRF bằng cookie `SameSite` (`access_token` Lax, `refresh_token` Strict) và kiểm tra `Origin` ở gateway cho request thay đổi dữ liệu; không dùng token double-submit như thiết kế ban đầu (`auth/AUTH_DESIGN.md` §3.2).
- **Index:** `practice_svc` đã có index cho truy vấn theo học viên và cột khóa ngoại; `content_svc` (lọc câu theo Part / trạng thái duyệt, lịch ôn từ) và index vector HNSW chưa thêm (`thiet_ke_db_schema_toeic_v4.md` mục 9). Đủ cho dữ liệu demo, cần thêm khi dữ liệu lớn.
