# Lexgo ERD



# TOEIC AI Learning Platform - Entity Relationship Diagram Documentation
## Tổng quan
Tài liệu này mô tả chi tiết ý nghĩa và chức năng của từng bảng trong hệ thống TOEIC AI Learning Platform. Hệ thống được chia thành 6 service chính, mỗi service quản lý một nhóm chức năng riêng biệt.

---

## 1. Content Service (content_svc) - Màu xanh dương
Service quản lý toàn bộ nội dung học tập, bài thi và câu hỏi.

### Bảng cấu trúc kỳ thi
| Bảng | Ý nghĩa |
| ----- | ----- |
| **exams** | Lưu trữ thông tin các kỳ thi (TOEIC, IELTS...). Bao gồm mã kỳ thi, tên, ngôn ngữ và thang điểm sử dụng. |
| **parts** | Các phần thi trong một kỳ thi. Ví dụ: TOEIC có Part 1-7, mỗi part thuộc một kỹ năng (Listening/Reading). |
| **passage_types** | Phân loại các dạng bài đọc/nghe (đoạn hội thoại, bài báo, email...). Xác định loại passage áp dụng cho part nào. |
| **question_types** | Các dạng câu hỏi (multiple choice, fill in the blank...). |
| **question_formats** | Format cụ thể của câu hỏi theo từng part. Ví dụ: Part 5 có format "điền từ vào chỗ trống", Part 7 có format "câu hỏi suy luận". |
### Bảng nội dung học tập
| Bảng | Ý nghĩa |
| ----- | ----- |
| **grammar_topics** | Danh mục các chủ đề ngữ pháp (thì, mệnh đề quan hệ...). Hỗ trợ cấu trúc phân cấp cha-con qua `parent_id`. Có trạng thái review để kiểm duyệt nội dung. |
| **vocab_topics** | Danh mục các chủ đề từ vựng (Business, Travel, Technology...). Dùng để phân loại và tổ chức từ vựng theo chủ đề. |
| **vocabulary** | Kho từ vựng của hệ thống. Lưu từ, phát âm, nghĩa tiếng Việt/Anh, câu ví dụ, độ khó. Có embedding vector để tìm kiếm ngữ nghĩa. |
| **vocabulary_sets** | Bộ sưu tập từ vựng do người dùng hoặc admin tạo. |
| **vocabulary_set_items** | Bảng trung gian liên kết từ vựng vào các bộ sưu tập, có thứ tự sắp xếp. |
### Bảng bài thi và câu hỏi
| Bảng | Ý nghĩa |
| ----- | ----- |
| **tests** | Các bài thi/bài test. Có thể là full test hoặc mini test, do AI tạo hoặc admin nhập. Lưu thông tin thời gian, số câu, trạng thái. |
| **passages** | Đoạn văn/đoạn hội thoại dùng cho câu hỏi. Chứa nội dung text, audio, hình ảnh và transcript (nếu có). |
| **questions** | Ngân hàng câu hỏi. Mỗi câu hỏi thuộc một part, có độ khó, giải thích, trạng thái review. Có embedding để tìm câu hỏi tương tự. |
| **question_revisions** | Lịch sử các phiên bản của câu hỏi. Cho phép theo dõi thay đổi và rollback khi cần. |
| **choices** | Các lựa chọn đáp án cho câu hỏi trắc nghiệm. Đánh dấu đáp án đúng qua `is_correct`. |
| **test_questions** | Bảng trung gian liên kết câu hỏi vào bài thi với thứ tự xuất hiện. |
### Bảng liên kết metadata
| Bảng | Ý nghĩa |
| ----- | ----- |
| **question_grammar_topics** | Liên kết câu hỏi với các chủ đề ngữ pháp liên quan. Một câu hỏi có thể kiểm tra nhiều chủ đề. |
| **question_vocab_topics** | Liên kết câu hỏi với các chủ đề từ vựng liên quan. |
| **question_question_formats** | Liên kết câu hỏi với các format câu hỏi. |
| **question_vocabulary** | Liên kết câu hỏi với các từ vựng xuất hiện trong câu hỏi đó. |
| **user_vocabulary_progress** | Theo dõi tiến độ học từ vựng của người dùng. Lưu mức độ thành thạo, số lần đúng/sai, thời điểm ôn tập tiếp theo (spaced repetition). |
---

## 2. User Service (user_svc) - Màu xanh lá
Service quản lý người dùng, phân quyền và mục tiêu học tập.

### Bảng người dùng
| Bảng | Ý nghĩa |
| ----- | ----- |
| **users** | Thông tin tài khoản người dùng. Bao gồm email, mật khẩu (đã hash), họ tên, avatar, trạng thái tài khoản. |
| **refresh_tokens** | Token làm mới phiên đăng nhập. Lưu hash của token, thời hạn hết hạn. Dùng cho cơ chế JWT refresh. |
| **user_exam_goals** | Mục tiêu học tập của người dùng. Lưu điểm mục tiêu, trình độ hiện tại, ngày deadline. Dùng để cá nhân hóa lộ trình học. |
### Bảng phân quyền
| Bảng | Ý nghĩa |
| ----- | ----- |
| **roles** | Các vai trò trong hệ thống (Admin, Teacher, Student...). |
| **permissions** | Danh sách các quyền hạn cụ thể (create_test, delete_question, view_analytics...). |
| **role_permissions** | Bảng trung gian gán quyền cho vai trò. Một role có nhiều permissions. |
| **user_roles** | Bảng trung gian gán vai trò cho người dùng. Một user có thể có nhiều roles. |
---

## 3. Practice Service (practice_svc) - Màu cam
Service quản lý quá trình làm bài và chấm điểm.

### Bảng làm bài
| Bảng | Ý nghĩa |
| ----- | ----- |
| **attempts** | Mỗi lần người dùng làm một bài test. Lưu chế độ làm bài (timed/untimed), thời gian bắt đầu/nộp bài, trạng thái. |
| **attempt_answers** | Câu trả lời của người dùng cho từng câu hỏi trong một attempt. Lưu lựa chọn, kết quả đúng/sai, thời gian làm. Liên kết với `question_revision_id` để biết chính xác version câu hỏi lúc làm bài. |
| **attempt_answer_gradings** | Kết quả chấm điểm chi tiết cho mỗi câu trả lời. Hỗ trợ nhiều grader (AI, giáo viên). Lưu điểm thô, điểm theo tiêu chí, feedback. |
### Bảng tính điểm
| Bảng | Ý nghĩa |
| ----- | ----- |
| **score_conversion_tables** | Bảng quy đổi điểm thô sang điểm chuẩn hóa theo từng kỳ thi và kỹ năng. Ví dụ: TOEIC Listening 87 điểm thô = 445 điểm scaled. |
| **attempt_scores** | Điểm số cuối cùng của một attempt, chia theo kỹ năng (Listening, Reading). |
---

## 4. Analytics Service (analytics_svc) - Màu tím
Service phân tích dữ liệu học tập và dự đoán.

| Bảng | Ý nghĩa |
| ----- | ----- |
| **user_skill_stats** | Thống kê năng lực người dùng theo part, chủ đề ngữ pháp, chủ đề từ vựng. Tính tổng số lần làm, số đúng, độ chính xác. Cập nhật sau mỗi lần làm bài. |
| **user_format_stats** | Thống kê năng lực theo format câu hỏi. Giúp xác định người dùng yếu ở dạng câu hỏi nào. |
| **score_predictions** | Dự đoán điểm thi của người dùng bằng AI. Lưu điểm dự đoán theo từng kỹ năng, version model sử dụng. |
---

## 5. AI Service (ai_svc) - Màu đỏ
Service xử lý các tác vụ AI: phân tích lỗi, tạo nội dung, đề xuất.

| Bảng | Ý nghĩa |
| ----- | ----- |
| **ai_error_analyses** | Phân tích lỗi sai của người dùng bằng AI. Xác định loại lỗi (ngữ pháp, từ vựng, hiểu sai...), giải thích chi tiết. Lưu context đã retrieve từ RAG. |
| **learning_roadmaps** | Lộ trình học tập cá nhân hóa do AI tạo. Dựa trên mục tiêu điểm và phân tích năng lực hiện tại. Lưu kế hoạch học dưới dạng JSON. |
| **recommendation_logs** | Log các đề xuất bài test cho người dùng. Lưu lý do đề xuất, người dùng có chấp nhận không. Dùng để cải thiện thuật toán recommend. |
| **ai_generation_jobs** | Quản lý các job tạo nội dung bằng AI (tạo câu hỏi, tạo bài test...). Theo dõi input, output, trạng thái xử lý. |
---

## 6. Admin/Audit (admin) - Màu xám
Bảng hỗ trợ quản trị và kiểm toán hệ thống.

| Bảng | Ý nghĩa |
| ----- | ----- |
| **audit_logs** | Nhật ký hoạt động trong hệ thống. Ghi lại ai (actor) làm gì (action) với đối tượng nào (entity). Lưu metadata bổ sung. Dùng cho compliance và debug. |
---

## Sơ đồ quan hệ tổng quan
```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              CONTENT SERVICE                                 │
│  ┌──────┐    ┌───────┐    ┌───────────┐    ┌───────────┐                   │
│  │exams │───>│ parts │───>│ passages  │───>│ questions │                   │
│  └──────┘    └───────┘    └───────────┘    └─────┬─────┘                   │
│                                                   │                         │
│  ┌──────────────┐  ┌─────────────┐  ┌───────────┐│┌─────────┐              │
│  │grammar_topics│  │vocab_topics │  │vocabulary │││ choices │              │
│  └──────────────┘  └─────────────┘  └───────────┘│└─────────┘              │
│         │                 │              │       │                         │
│         └─────────────────┴──────────────┴───────┘                         │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                             PRACTICE SERVICE                                 │
│  ┌──────────┐    ┌─────────────────┐    ┌────────────────────────┐         │
│  │ attempts │───>│ attempt_answers │───>│ attempt_answer_gradings│         │
│  └────┬─────┘    └─────────────────┘    └────────────────────────┘         │
│       │                                                                     │
│       ▼                                                                     │
│  ┌────────────────┐                                                        │
│  │ attempt_scores │                                                        │
│  └────────────────┘                                                        │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                            ANALYTICS SERVICE                                 │
│  ┌──────────────────┐  ┌──────────────────┐  ┌───────────────────┐         │
│  │ user_skill_stats │  │ user_format_stats│  │ score_predictions │         │
│  └──────────────────┘  └──────────────────┘  └───────────────────┘         │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                               AI SERVICE                                     │
│  ┌───────────────────┐  ┌───────────────────┐  ┌─────────────────────┐     │
│  │ ai_error_analyses │  │ learning_roadmaps │  │ recommendation_logs │     │
│  └───────────────────┘  └───────────────────┘  └─────────────────────┘     │
└─────────────────────────────────────────────────────────────────────────────┘
```
---

## Ghi chú thiết kế
### Soft Delete
- Các bảng quan trọng (`users` , `tests` , `questions` , `vocabulary` ) có trường `deleted_at`  để hỗ trợ xóa mềm.
### Versioning
- Bảng `question_revisions`  lưu lịch sử thay đổi câu hỏi.
- `attempt_answers`  liên kết với `question_revision_id`  để đảm bảo tính chính xác khi xem lại bài làm.
### AI Integration
- Các bảng có trường `is_ai_generated`  để phân biệt nội dung do AI tạo.
- Trường `review_status`  cho phép kiểm duyệt nội dung AI trước khi publish.
- Trường `embedding`  (vector) hỗ trợ tìm kiếm ngữ nghĩa và RAG.
### Spaced Repetition
- Bảng `user_vocabulary_progress`  hỗ trợ thuật toán ôn tập ngắt quãng với `next_review_at` .


