# Thiết kế CSDL & Kế hoạch triển khai: Cá nhân hóa lộ trình học TOEIC (Personalized Learning Path)

Dựa trên việc kiểm tra các Entity hiện tại trong các services (`user-svc`, `content-svc`, `practice-svc`), hệ thống của bạn đã có một nền tảng **rất tốt** để tích hợp AI:
1. **`content-svc/Question`**: Đã hỗ trợ tag cực tốt (GrammarTopic, VocabTopic, QuestionFormat, QuestionType, difficulty) và thậm chí đã có cột `embedding` (vector) cho AI/RAG.
2. **`user-svc/UserExamGoal`**: Đã lưu được `targetScore`, `currentLevel`, `targetDate`.
3. **`practice-svc/Attempt` & `AttemptAnswer`**: Đã track được chi tiết từng câu trả lời, thời gian (`timeSpentSeconds`) và độ chính xác (`isCorrect`).

Tuy nhiên, để hoàn thiện tính năng **Pretest -> Sinh lộ trình AI -> Tracking**, bạn cần bổ sung các bảng và logic sau:

---

## 1. Các bảng cần bổ sung (Database Schema Additions)

Bạn nên đặt các bảng này trong **`practice-svc`** (hoặc tạo một `learning-svc` mới nếu muốn tách biệt hoàn toàn). Dưới đây là schema đề xuất dùng TypeORM:

### 1.1. `LearningPath` (Lộ trình tổng thể)
Lưu trữ thông tin lộ trình hiện tại của một user dựa trên mục tiêu của họ.
- `id`: UUID (Primary Key)
- `user_id`: UUID (Reference to User)
- `goal_id`: UUID (Reference to UserExamGoal - Lộ trình này phục vụ cho mục tiêu nào)
- `status`: Enum `['active', 'completed', 'abandoned']` (Chỉ có 1 lộ trình 'active' tại 1 thời điểm)
- `start_date`: Date
- `end_date`: Date (Dự kiến dựa trên target_date của Goal)
- `ai_prompt_reference`: Text (Lưu lại context hoặc prompt ID đã dùng để sinh ra lộ trình này để debug/tracking).
- `created_at` / `updated_at`

### 1.2. `LearningPathModule` (Chặng học / Tuần học)
Chia lộ trình thành các module nhỏ (ví dụ: Tuần 1, Tuần 2, hoặc Giai đoạn 1: Lấp lỗ hổng ngữ pháp).
- `id`: UUID
- `path_id`: UUID (Reference to LearningPath)
- `order_index`: Integer (Thứ tự: 1, 2, 3...)
- `title`: String (Ví dụ: "Tuần 1: Củng cố Part 5 & Từ vựng Business")
- `description`: Text (Giải thích từ AI tại sao user cần học module này)
- `focus_tags`: JSONB (Mảng các ID của `GrammarTopic`, `VocabTopic`, `Part` mà AI khuyên nên tập trung)
- `status`: Enum `['locked', 'in_progress', 'completed']`

### 1.3. `LearningPathTask` (Bài tập / Nhiệm vụ cụ thể)
Các nhiệm vụ cụ thể trong một module.
- `id`: UUID
- `module_id`: UUID (Reference to LearningPathModule)
- `order_index`: Integer
- `task_type`: Enum `['lesson', 'mini_test', 'full_test', 'vocab_practice']`
- `reference_id`: UUID (ID của bài Test, bài Lesson, hoặc Vocab Set tương ứng trong `content-svc`)
- `status`: Enum `['pending', 'in_progress', 'completed']`
- `completed_at`: Timestamp
- `score_achieved`: Numeric (Lưu điểm nếu task đó là bài test)

### 1.4. Bổ sung vào bảng hiện tại
- **`practice-svc/Attempt`**: Trường `mode` hiện tại là chuỗi. Bạn cần quy ước (hoặc chuyển thành Enum) thêm các giá trị như `'pretest'`, `'learning_path_task'`, `'mock_test'` để phân biệt bài làm đó thuộc bối cảnh nào. Nếu là `'learning_path_task'`, có thể thêm cột `learning_path_task_id` (nullable) để map kết quả attempt với task trong lộ trình.

---

## 2. Luồng hoạt động & Giao tiếp giữa các Service

### Bước 1: Pretest & Goal Setting
1. User làm bài `Pretest`. Kết quả được lưu vào `practice-svc` (`Attempt` với `mode='pretest'`).
2. Màn hình tiếp theo: User điền mục tiêu (Target Score, Target Date). Lưu vào bảng `UserExamGoal` (ở `user-svc`).
3. Gửi event (vd: `GoalCreated` hoặc `PretestCompleted`) tới Message Broker (RabbitMQ/Kafka).

### Bước 2: AI Khởi tạo lộ trình (`ai-svc` & `analytics-svc`)
1. `analytics-svc` lắng nghe event, tiến hành tổng hợp điểm mạnh/yếu:
   - Dựa vào kết quả Attempt (những câu sai thuộc `GrammarTopic` nào, `Part` nào time spent quá lâu...).
   - Xuất ra một JSON Profile tóm tắt năng lực.
2. Gọi sang `ai-svc`. `ai-svc` gọi OpenAI/Gemini API kèm theo JSON Profile và danh sách các Test/Bài học khả dụng (kéo từ `content-svc`).
3. LLM trả về cấu trúc JSON gồm các Modules và Tasks.
4. Lưu cấu trúc này vào bảng `LearningPath`, `LearningPathModule`, `LearningPathTask`.

### Bước 3: Đánh giá lại (Re-evaluation)
1. Sau khi user hoàn thành một `LearningPathModule` (làm xong bài Mini-test cuối tuần chẳng hạn).
2. Hệ thống lại kích hoạt `analytics-svc` để đánh giá Attempt mới nhất.
3. Nếu user pass mục tiêu của tuần -> Mở khóa (Unlock) Module tiếp theo.
4. Nếu user fail thảm hại -> Gọi `ai-svc` để **Regenerate** (tạo lại) các Module tiếp theo, chèn thêm các task ôn tập.

---

## 3. Lời khuyên triển khai ngay lúc này
- Tạo các Entity `LearningPath`, `LearningPathModule`, `LearningPathTask` như mô tả ở trên.
- Viết một script/prompt cứng để test xem LLM có thể trả về đúng định dạng JSON lộ trình hay không trước khi code logic kết nối.
- Sử dụng UI hiện tại của `TestCard.tsx` và `PracticeList.tsx` để render các `LearningPathTask`.
