# Quy ước chia module NestJS theo domain — TOEIC AI Platform

> Đọc file này trước khi thêm bảng/module mới, để cả nhóm chia module nhất quán,
> không phải hỏi lại từng trường hợp.

---

## 1. Nguyên tắc chung (áp dụng khi có bảng MỚI, chưa có trong bảng mapping bên dưới)

Áp dụng theo thứ tự, dừng ở quy tắc đầu tiên trả lời được:

1. **Aggregate cohesion** — bảng này có bao giờ được tạo/sửa/xóa **độc lập một mình** không? Nếu không (luôn đi kèm 1 bảng cha trong cùng 1 thao tác), gộp chung module với bảng cha.
   _Ví dụ: `passages` không bao giờ tạo riêng — luôn đi kèm tạo `questions` → gộp vào module `questions`._

2. **Authoring lifecycle** — bảng này được tạo ra **cùng lúc, cùng 1 hành động nghiệp vụ** với nhóm bảng nào? Nếu nhiều bảng nối (n-n) đều được ghi cùng lúc khi soạn 1 bản ghi, gộp chung module với bản ghi đó — bất kể đầu kia của quan hệ trỏ tới bảng nào.
   _Ví dụ: `question_grammar_topics`, `question_vocab_topics`, `question_vocabulary` đều được gắn nhãn cùng lúc khi soạn 1 câu hỏi → tất cả vào module `questions`, không vào module chứa bảng đầu kia._

3. **Cross-module join frequency** — bảng này có nằm trong 1 câu hỏi nghiệp vụ cần join nhiều bảng, và câu hỏi đó **chạy thường xuyên** (mỗi request) không? Nếu có, ưu tiên gộp các bảng liên quan vào **cùng 1 module** để tránh gọi chéo giữa các service class trên đường hot-path — kể cả khi điều này phá vỡ quy tắc đặt tên (tiền tố bảng).
   _Ví dụ: `roles`/`permissions`/`role_permissions`/`user_roles` đều cần cho MỌI lần authorize request → gộp hết vào `auth`, dù `user_roles` có tiền tố `user_`._

4. **Quy tắc tiền tố (mặc định khi không rơi vào 3 trường hợp trên)** — bảng nối có tiền tố `X_` thì thuộc module `X`.

---

## 2. `content-svc`

| Module | Bảng sở hữu | Vì sao |
|---|---|---|
| `taxonomy` | `exams`, `parts`, `passage_types`, `question_types`, `question_formats`, `grammar_topics`, `vocab_topics` | Dữ liệu tĩnh, admin quản lý riêng, không gắn vòng đời với `questions`/`tests` |
| `questions` | `questions`, `passages`, `question_revisions`, `choices`, `question_grammar_topics`, `question_vocab_topics`, `question_question_formats`, `question_vocabulary` | Quy tắc 1 (passages luôn đi kèm questions) + Quy tắc 2 (4 bảng nối đều gắn nhãn cùng lúc lúc soạn câu hỏi) |
| `tests` | `tests`, `test_questions` | Test aggregate root sở hữu danh sách câu hỏi của chính nó |
| `vocabulary` | `vocabulary`, `user_vocabulary_progress`, `vocabulary_sets`, `vocabulary_set_items` | Chỉ còn thuần "từ vựng + tiến trình học của user", tách khỏi logic soạn câu hỏi |
| `dictation` | `dictation_tracks`, `dictation_progress` | Bài nghe chép dựng từ audio của câu hỏi / passage (mốc từng câu, dịch, dạng sóng) và tiến độ từng câu của học viên; vòng đời riêng (script ai-svc dựng lại khi audio đổi), không gắn lúc soạn câu hỏi |

**Trigger `check_test_question_exam_match`** — đặt trong `database/migrations/` của `content-svc`, không thuộc module nào (đụng cả `tests` lẫn `questions`).

---

## 3. `practice-svc`

| Module | Bảng sở hữu | Vì sao |
|---|---|---|
| `attempts` | `attempts`, `attempt_answers` | Vòng đời "làm bài" |
| `scoring` | `attempt_answer_gradings`, `score_conversion_tables`, `attempt_scores` | Vòng đời "chấm điểm" — tách khỏi `attempts` vì logic chấm SW (rubric) phức tạp hơn nhiều so với LR, cần độc lập để dễ mở rộng |

---

## 4. `user-svc`

| Module | Bảng sở hữu | Vì sao |
|---|---|---|
| `auth` | `refresh_tokens`, `roles`, `permissions`, `role_permissions`, `user_roles`, `oauth_accounts`, `email_verification_tokens`, `password_reset_tokens` | Quy tắc 3 — toàn bộ RBAC cần cho mỗi lần authorize request, gộp để tránh cross-module join trên hot-path; các bảng token / OAuth chỉ do luồng đăng nhập / đăng ký ghi (Quy tắc 2) |
| `users` | `users` | Chỉ còn hồ sơ thuần túy |
| `exam-goals` | `user_exam_goals` | Độc lập, không ai khác cần join thường xuyên |
| `audit-logs` | `audit_logs` | Độc lập (chỉ thêm, gateway ghi, admin đọc), không join với bảng nào; người làm chép lại lúc ghi, không FK |
| `notifications` | `notifications` | Độc lập: các service khác tạo qua `POST /notifications/internal` (x-internal-secret, chống trùng bằng `dedupe_key`), học viên chỉ đọc / đánh dấu đã đọc / xóa của mình; FK `user_id` → `users` (xóa tài khoản thì xóa thông báo), không join với bảng nào khác |

**Lưu ý:** `user_roles` có tiền tố `user_` nhưng KHÔNG nằm ở module `users` — đây là ngoại lệ có chủ đích (Quy tắc 3 ưu tiên hơn Quy tắc 4), không phải nhầm lẫn.

---

## 5. `api-gateway` (không có DB riêng)

| Module | Chức năng |
|---|---|
| `auth` | `JwtAuthGuard` — verify JWT 1 lần tại gateway trước khi forward |
| `proxy` | 5 controller forward request nguyên trạng sang từng service (`user`, `content`, `practice`, `analytics`, `ai`) |
| `bff` | (tùy chọn) endpoint gộp dữ liệu nhiều service cho 1 màn hình FE, vd `GET /bff/dashboard` |
| `audit` | `AuditInterceptor` ghi nhận thao tác thay đổi dữ liệu của admin / content_manager rồi chuyển sang user-svc `audit-logs` (FR-25); chỉ thu thập + chuyển tiếp, việc chuẩn hóa và lưu ở user-svc |

**Quy tắc riêng cho gateway:** không đặt business logic ở đây — nếu thấy mình viết logic ngoài việc forward/gộp response, chuyển về đúng service sở hữu domain đó.

---

## 6. Danh sách bảng KHÔNG khai báo `@ManyToOne`/`REFERENCES` xuyên schema

Nhắc lại từ thiết kế DB (mục 0 của file schema): các cột dưới đây tham chiếu sang **schema/service khác**, chỉ lưu ID thô (`uuid`/`int`), KHÔNG khai báo quan hệ TypeORM (`@ManyToOne`, `@JoinColumn`) trỏ sang entity của service khác:

- `practice_svc.attempts.user_id` → `user_svc.users` (soft reference)
- `practice_svc.attempt_answers.question_id` → `content_svc.questions` (soft reference)
- `analytics_svc.*.user_id`, `ai_svc.*.user_id` → `user_svc.users` (soft reference)
- Toàn bộ FK **trong cùng 1 schema** (vd `questions.part_id → parts.id` trong `content_svc`) vẫn khai báo quan hệ TypeORM bình thường.

Nếu thấy mình đang viết `@ManyToOne(() => User)` trong 1 entity của `content-svc`/`practice-svc` — dừng lại, đó là dấu hiệu đang phá vỡ ranh giới service.
