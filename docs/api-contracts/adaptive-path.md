# Lộ trình thích ứng: hợp đồng A ↔ B (giai đoạn hoàn thiện trước demo)

> **ĐÃ CHỐT (A soạn, B duyệt).** Đóng băng: muốn thay đổi thì cả hai cùng đồng ý và chỉ được thêm field.
> Thiết kế: [ke_hoach_hoan_thien_truoc_demo.md §3](../ke_hoach_hoan_thien_truoc_demo.md). Quy ước chung: [README.md](README.md).
> Mọi endpoint có chữ `internal` **bắt buộc** header `X-Internal-Secret: $INTERNAL_SECRET`; sai hoặc thiếu → `401 {"detail": "Sai hoặc thiếu x-internal-secret"}`. Các endpoint này **không** gọi qua gateway.

| Mã | Endpoint | Service | Bên gọi | Xác thực |
|---|---|---|---|---|
| C1 | `GET /internal/users/{user_id}/learning-profile` | analytics-svc | ai-svc | secret |
| C2 | `GET /me/strengths` | analytics-svc | web-client | JWT |
| C3 | `POST /learning-paths/internal` (mở rộng) | practice-svc | ai-svc | secret |
| C4 | `POST /learning-paths/internal/progress` | practice-svc | analytics-svc | secret |
| C5 | `POST /roadmaps/internal/replan` | ai-svc | practice-svc | secret |
| C6 | `POST /roadmaps/replan` | ai-svc | web-client | JWT |
| C7 | `PATCH /learning-paths/tasks/{task_id}/complete` | practice-svc | web-client | JWT (`x-user-id` từ gateway) |
| C8 | `GET /learning-paths/current` (mở rộng) | practice-svc | web-client | JWT (`x-user-id` từ gateway) |
| C9 | `GET /me/prediction/history` *(P1)* | analytics-svc | web-client | JWT |
| E | Event `exam_goal.created` (thêm field) | user-svc → ai-svc | | RabbitMQ |

Địa chỉ trong mạng Docker: `http://analytics-svc:8000`, `http://practice-svc:3003`, `http://ai-svc:8000` (hoặc qua Traefik nội bộ `http://traefik/<svc>` như biến `*_SVC_URL` hiện có).
Frontend gọi qua gateway: `/api/analytics-svc/...`, `/api/practice-svc/...`, `/api/ai-svc/...`.

---

## C1. `GET /internal/users/{user_id}/learning-profile?target=750` (analytics-svc)
Gom mọi số liệu ai-svc cần để lập lộ trình trong **1 lần gọi**. Mỗi khối con **giống hệt** response của endpoint `/me/*` tương ứng (cùng hàm tính, không viết lại logic).

| Tham số | Bắt buộc | Ghi chú |
|---|---|---|
| `target` | ❌ int 10–990 | Truyền xuống `prediction` như `/me/prediction?target=` |

```json
{
  "user_id": "uuid",
  "mastery":      { "...": "giống analytics-v2 §1 GET /me/mastery" },
  "prediction":   { "...": "giống analytics-v2 §3 GET /me/prediction" },
  "next_actions": { "actions": [ "...giống analytics-v2 §6" ], "generated_at": "2026-09-29T10:00:00Z" },
  "strengths":    { "...": "giống C2" },
  "generated_at": "2026-09-29T10:00:00Z"
}
```
- User chưa có dữ liệu: `200`, các khối con ở dạng rỗng như từng hợp đồng (`mastery.overall = null`, `prediction.confidence = "none"`, `next_actions.actions = []`, `strengths.strengths = []`).
- `user_id` sai định dạng: `422`.

## C2. `GET /me/strengths` (analytics-svc, JWT)
```json
{
  "strengths": [
    { "dimension_type": "part", "dimension_id": 1, "name": "Part 1",
      "mastery_pct": 82.4, "n_answers": 36, "se": 0.31, "trend_7d": 1.2 },
    { "dimension_type": "grammar_topic", "dimension_id": 3, "name": "Thì động từ",
      "mastery_pct": 74.0, "n_answers": 22, "se": 0.44, "trend_7d": null }
  ],
  "rule": { "min_mastery_pct": 70, "min_answers": 20, "max_se": 0.5 },
  "generated_at": "2026-09-29T10:00:00Z"
}
```
- Điều kiện: `mastery_pct ≥ 70` **và** `n_answers ≥ 20` **và** `se ≤ 0.5`. Sắp xếp giảm dần theo `mastery_pct`, tối đa 5 dòng.
- Gồm cả Part và chủ đề ngữ pháp; `name` giống `/me/mastery`.
- Frontend **không** tự tính lại rule, chỉ dùng `rule` để hiện chú thích ("≥ 70% với ít nhất 20 câu").

## C3. `POST /learning-paths/internal` (practice-svc, mở rộng endpoint hiện có)
Giữ nguyên các field đang dùng (`userId`, `goalId`, `ai_model_version`, `modules[].title/description/focus_tags`, `tasks[].task_type/reference_id/estimated_duration_minutes`). Field **MỚI** đánh dấu `// MỚI`.

```jsonc
{
  "userId": "uuid",
  "goalId": "uuid",
  "ai_model_version": "gemini-3.6-flash",       // "template" nếu LLM lỗi
  "replace_active": true,                        // MỚI, mặc định true
  "plan_reason": "Hoàn thành chặng Mệnh đề quan hệ",  // MỚI, câu tiếng Việt hiện trên Journey
  "plan_meta": {                                 // MỚI, lưu vào learning_paths để replan không cần gọi user-svc
    "target_score": 650,
    "target_date": "2026-11-10",                 // null nếu chưa đặt
    "daily_minutes": 30,                         // null nếu chưa đặt
    "weeks_left": 6
  },
  "modules": [
    {
      "title": "Củng cố Mệnh đề quan hệ",
      "description": "Bạn đang đúng 38% ở chủ đề này và sai lặp lại 4/10 câu gần nhất.",
      "focus_tags": ["grammar_topic:12"],
      "tasks": [
        {
          "task_type": "targeted_practice",      // MỚI
          "dimension_type": "grammar_topic",     // MỚI, bắt buộc với targeted_practice
          "dimension_id": 12,                    // MỚI, bắt buộc
          "dimension_name": "Mệnh đề quan hệ",   // MỚI, bắt buộc
          "difficulty": "easy",                  // MỚI, bắt buộc: easy | medium | hard
          "n_questions": 10,                     // MỚI, bắt buộc
          "baseline_mastery_pct": 38.0,          // MỚI, bắt buộc
          "target_mastery_pct": 48.0,            // MỚI, bắt buộc = min(90, baseline + 10)
          "estimated_duration_minutes": 15
        },
        {
          "task_type": "mini_test",
          "reference_id": "uuid",                // bắt buộc với lesson | mini_test | full_test | vocab_practice
          "estimated_duration_minutes": 40
        }
      ]
    }
  ]
}
```
**Nguồn `reference_id` cho `mini_test` / `full_test`** (dùng cho chặng "Làm bài chẩn đoán" của người mới chưa có dữ liệu):
- ai-svc gọi `GET http://content-svc:3002/tests?type=mini_test&status=published&limit=50`, chọn bài `skill = "mixed"` đầu tiên (đo được cả Listening lẫn Reading); không có thì lấy bài đầu tiên. Không dựa vào thứ tự danh sách: các bài seed có `createdAt` trùng nhau nên thứ tự không cố định. Người mới chưa làm bài nào nên không cần lọc bài đã làm.
- Không có bài nào → bỏ chặng chẩn đoán, log cảnh báo, **không** bịa `reference_id`.
**Hành vi:**
- Chạy trong 1 transaction. `replace_active = true` thì mọi path `active` của `userId` chuyển `abandoned` **trước** khi tạo path mới.
- Module đầu `in_progress`, các module sau `locked` (giữ như hiện tại).
- `targeted_practice` thiếu field bắt buộc, hoặc loại khác thiếu `reference_id` → `400 {"message": "..."}`, không tạo gì.
- `dimension_type` nhận thêm `listening_format` (06/10: dạng câu Listening, Part 3 + 4 gộp; 07/10 thêm dạng câu Part 1/2, analytics-v2.md §10). Chặng dạng câu cũng mở đầu bằng task `dictation`, Part = `part_id` của next-action (Part có nhiều câu của dạng đó nhất). Frontend mở bài luyện với `type=format`.

**Task `dictation` (nghe chép, thêm 05/10).** Chặng yếu ở Part nghe (1–4) mở đầu bằng 1 task nghe chép, làm trước các lượt trắc nghiệm:
```jsonc
{ "task_type": "dictation", "reference_id": "uuid đề", "dimension_type": "part", "dimension_id": 3,
  "dimension_name": "Part 3", "n_questions": 12, "estimated_duration_minutes": 9 }
```
- `n_questions` = **mốc** số câu nghe chép của Part trong đề (tiến độ đã có + 12, tối đa cả Part), không phải số câu cần làm thêm: content-svc báo tổng số câu đã làm (C4b), nên không cần lưu mốc xuất phát. Bắt buộc `reference_id`, `dimension_type = part`, `dimension_id` 1–4, `dimension_name`, `n_questions > 0`.
- ai-svc chọn đề từ content-svc `GET /internal/dictation/catalog?userId=` (x-internal-secret; cùng dữ liệu `/dictation/catalog`, kèm tiến độ của học viên): đề × Part có bài nghe chép, ưu tiên chưa làm câu nào, rồi làm ít nhất; bỏ đề còn dưới 4 câu chưa làm. Không có đề phù hợp / gọi lỗi → chặng chỉ có các lượt trắc nghiệm.
- Task `mini_test` / `full_test` vẫn đánh dấu lúc nộp bài theo `reference_id`; task `dictation` **không** (dù `reference_id` cũng là một đề).
- Response: path vừa tạo, cùng dạng C8.

## C4. `POST /learning-paths/internal/progress` (practice-svc)
analytics-svc gọi **sau khi đã commit** cập nhật mastery của một attempt.

```jsonc
// Request (camelCase theo quy ước NestJS)
{
  "userId": "uuid",
  "attemptId": "uuid",
  "scope": "targeted",                    // lấy từ event attempt.submitted: full | listening | reading | parts-5 | targeted ...
  "mastery": [
    { "dimensionType": "part", "dimensionId": 5, "masteryPct": 47.5, "nAnswers": 10 },
    { "dimensionType": "grammar_topic", "dimensionId": 12, "masteryPct": 53.0, "nAnswers": 8 }
  ]
}
// Response 200
{ "completedTaskIds": ["uuid"], "moduleCompleted": true, "pathCompleted": false, "replanRequested": false }
```
- `mastery[]` = mọi chiều (Part + chủ đề) mà attempt tác động. `masteryPct` là giá trị **sau** cập nhật (bằng `after_pct` trong báo cáo sau bài). `nAnswers` là số câu **của bài này** thuộc chiều đó.
- Với mỗi chiều trong `mastery[]`, chỉ xét **task đang làm** của chiều đó: task `targeted_practice` chưa xong có `orderIndex` nhỏ nhất của module `in_progress` trong path `active`, khớp `(dimensionType, dimensionId)`:
  - **Đạt mục tiêu** (bất kể `scope`): `masteryPct ≥ target_mastery_pct` → `completed`, `score_achieved = masteryPct`, `completed_at = now`.
  - **Tính lượt** chỉ khi `scope = "targeted"` **và** `nAnswers ≥ min(5, n_questions của task)` (chiều `listening_format`: `nAnswers ≥ 1`, vì bài luyện lấy trọn nhóm hội thoại nên mỗi bài thường chỉ 2–4 câu đúng dạng): khi đó `attempts_count += 1`. Ngưỡng hạ theo `n_questions` vì next-actions vẫn gợi ý chủ đề chỉ có 3–4 câu trong ngân hàng (khi đó `n_questions` = số câu có sẵn). Full Test, Mini Test, luyện theo Part hay bài có ít câu thuộc chiều này **không** được tính lượt, để task không bị đóng khi người học chưa luyện đúng chỗ yếu.
  - `attempts_count ≥ 3` mà chưa đạt → vẫn `completed` (ghi `masteryPct` thật) để chặng không kẹt.
  - Một chặng có nhiều task cùng chiều (mục tiêu tăng dần): mỗi bài đóng **tối đa 1 task** của mỗi chiều, kể cả khi `masteryPct` đã vượt mục tiêu của các task sau. Chặng 3 task cùng chiều cần ít nhất 3 bài, để một bài điểm cao không đóng cả chặng.
- Task `mini_test` / `full_test` được đánh dấu lúc nộp bài (khớp `reference_id`), nhưng việc **đóng chặng + gọi C5** chỉ làm ở C4, sau khi mastery đã commit, để lộ trình mới được lập từ năng lực đã tính cả bài đó (quan trọng với chặng "Làm bài chẩn đoán"). Vì vậy analytics gọi C4 cho **mọi** attempt, kể cả khi `mastery[]` rỗng.
- Mọi task của module xong → module `completed`, `moduleCompleted = true`:
  - Còn module kế → mở module đó (`in_progress`). **Không** lập lại lộ trình.
  - Là module cuối → path `completed` (`end_date` = hôm nay), `pathCompleted = true` (field MỚI 30/09). Chỉ khi path là **lộ trình chẩn đoán** (không có task `targeted_practice` nào) practice-svc mới gọi C5 (`replanRequested = true`) để dựng lộ trình thật; path thường xong thì người học chủ động lập tiếp (C6).
  - *(Sửa 30/09: trước đây xong module nào cũng gọi C5 và C3 `replace_active` bỏ cả path, nên các module sau không bao giờ tới và path không bao giờ `completed`.)*
- Không có path `active` / không task nào khớp: `200 {"completedTaskIds": [], "moduleCompleted": false, "pathCompleted": false, "replanRequested": false}`.
- **Không idempotent tuyệt đối**: analytics-svc chỉ gọi đúng 1 lần mỗi attempt (sau khi claim `processed_attempts`). `/admin/recompute` **không** gọi C4.
- Phía analytics: timeout 3s, lỗi chỉ log, không ảnh hưởng việc ack message.

## C4b. `POST /learning-paths/internal/dictation-progress` (practice-svc, thêm 05/10)
content-svc gọi sau mỗi câu nghe chép (`PUT /dictation/progress`), fire-and-forget (timeout 5 s, lỗi mạng / 5xx thử lại 1 lần sau 5 s, lỗi chỉ log). Header `x-internal-secret`.
```jsonc
// Request: mỗi đề × Part có chứa bài vừa nghe chép (một bài có thể thuộc nhiều đề)
{ "userId": "uuid", "tests": [ { "testId": "uuid", "partId": 3, "done": 7, "sentences": 47 } ] }
// Response 200: cùng dạng C4
```
- `done` = số câu học viên đã làm (mọi lúc, mọi kết quả) trong Part đó của đề. Task `dictation` chưa xong của module `in_progress` khớp `(reference_id, dimension_id)`: `score_achieved = done`, `status = in_progress`; `done ≥ n_questions` → `completed`. Sau đó xét đóng chặng như C4 (không gọi C5 với lộ trình thường).
- Câu làm khi chặng còn khóa không đóng task ngay, nhưng vẫn được tính vào `done` ở lần báo sau khi chặng đã mở.

## C5. `POST /roadmaps/internal/replan` (ai-svc)
```jsonc
// Request (snake_case theo quy ước FastAPI)
{
  "user_id": "uuid",
  "goal_id": "uuid",
  "reason": "module_completed",          // module_completed | goal_changed | manual
  "reason_detail": "Mệnh đề quan hệ",    // tùy chọn, để sinh plan_reason
  "goal": { "target_score": 650, "target_date": "2026-11-10", "daily_minutes": 30 }
}
// Response 202
{ "status": "accepted" }
```
- practice-svc chỉ gọi khi xong **lộ trình chẩn đoán** (xem C4), `reason_detail` = tên chặng ("Làm bài chẩn đoán").
- practice-svc lấy `goal` từ `plan_meta` đã lưu của path hiện tại.
- ai-svc chạy nền: gọi C1 → chọn nội dung theo thuật toán → LLM đặt tên (lỗi thì template) → gọi C3 với `replace_active: true`.
- C1 lỗi → log, **không** tạo lộ trình rỗng, path cũ giữ nguyên.
- Phía practice-svc: gọi fire-and-forget, timeout 5s. Lỗi mạng hoặc 5xx (vd. ai-svc đang khởi động lại) → thử lại **1 lần** sau 5 giây; 4xx không thử lại.

## C6. `POST /api/ai-svc/roadmaps/replan` (JWT, qua gateway)
Nút "Cập nhật lộ trình" trên Journey. `user_id` lấy từ token.
```jsonc
// Request: frontend đã có goal từ /api/user-svc/exam-goals/1
{ "goal_id": "uuid", "target_score": 650, "target_date": "2026-11-10", "daily_minutes": 30 }
// Response 202
{ "status": "accepted" }
// 429 nếu user gọi lại trong vòng 60 giây
{ "detail": "Lộ trình vừa được cập nhật, thử lại sau ít phút." }
```
Frontend poll C8 mỗi 2 giây (tối đa 15 lần) đến khi `id` của path đổi.

## C7. `PATCH /api/practice-svc/learning-paths/tasks/{task_id}/complete` (JWT)
Cho task không đo được bằng bài làm (hiện là `vocab_practice`, `lesson`). Body rỗng.
- `200`: task sau khi cập nhật (dạng phần tử `tasks[]` của C8). Nếu làm module xong thì xử lý giống C4 (mở module kế + gọi C5).
- `404`: task không thuộc path `active` của user.
- `422`: task là `targeted_practice` (chỉ hoàn thành qua C4) hoặc `dictation` (chỉ hoàn thành qua C4b).

## C8. `GET /api/practice-svc/learning-paths/current` (JWT, mở rộng)
Giữ nguyên dạng hiện tại (entity camelCase, `modules` và `tasks` đã sắp theo `orderIndex`). Field **MỚI** đánh dấu `// MỚI`.

```jsonc
{
  "id": "uuid",
  "userId": "uuid",
  "goalId": "uuid",
  "status": "active",
  "aiModelVersion": "gemini-3.6-flash",
  "planReason": "Hoàn thành chặng Mệnh đề quan hệ",   // MỚI
  "targetScore": 650,                                  // MỚI
  "targetDate": "2026-11-10",                          // MỚI
  "dailyMinutes": 30,                                  // MỚI
  "createdAt": "2026-09-29T10:00:00.000Z",
  "modules": [
    {
      "id": "uuid", "orderIndex": 1, "status": "in_progress",
      "title": "Củng cố Mệnh đề quan hệ", "description": "…", "focusTags": ["grammar_topic:12"],
      "tasks": [
        {
          "id": "uuid", "orderIndex": 1, "taskType": "targeted_practice",
          "referenceId": null,
          "dimensionType": "grammar_topic", "dimensionId": 12, "dimensionName": "Mệnh đề quan hệ", // MỚI
          "difficulty": "easy", "nQuestions": 10,                                                // MỚI
          "baselineMasteryPct": 38.0, "targetMasteryPct": 48.0, "attemptsCount": 1,              // MỚI
          "status": "pending", "isLocked": false,
          "estimatedDurationMinutes": 15, "completedAt": null, "scoreAchieved": null
        }
      ]
    }
  ]
}
```
- Không có path `active` → trả path `completed` gần nhất (`status: "completed"`, mọi module `completed`), để Journey hiện "Hoàn thành lộ trình" + nút lập lộ trình tiếp theo (C6). Chưa có path nào: body rỗng như hiện tại (frontend đang đọc bằng `res.text()`).
- Nội bộ practice-svc (C4, C7, nộp bài) vẫn chỉ làm việc với path `active`.
- Cột `numeric` của Postgres có thể về dạng chuỗi qua TypeORM; practice-svc **phải** trả số (`38.0`, không phải `"38.00"`).
- "Mức hiện tại" của task **không** nằm ở đây. Frontend lấy từ `/me/mastery` theo `(dimensionType, dimensionId)`.

## C9. `GET /me/prediction/history?days=90` (analytics-svc, JWT) — P1
| Tham số | Bắt buộc | Mặc định |
|---|---|---|
| `days` | ❌ 1–3650 | 90 |

```json
{
  "points": [
    { "t": "2026-09-01T10:00:00Z", "attempt_id": "uuid",
      "listening": { "point": 300, "low": 250, "high": 350 },
      "reading": null,
      "total": null },
    { "t": "2026-09-08T09:30:00Z", "attempt_id": "uuid",
      "listening": { "point": 320, "low": 285, "high": 355 },
      "reading":   { "point": 265, "low": 220, "high": 310 },
      "total":     { "point": 585, "low": 505, "high": 665 } }
  ]
}
```
- Mỗi điểm ứng với 1 attempt có snapshot trong `skill_mastery_history`; dự đoán tính từ θ/SE mới nhất của từng Part **tại thời điểm đó**, cùng công thức `/me/prediction`.
- Quy tắc `null` giống `/me/prediction`: kỹ năng chưa có câu nào thì `null`, thiếu một kỹ năng thì `total = null`.
- Sắp tăng dần theo `t`. Không có dữ liệu: `{"points": []}`.

## E. Event `exam_goal.created` (user-svc → ai-svc, thêm field)
```jsonc
{
  "userId": "uuid", "goalId": "uuid", "examId": 1,
  "targetScore": "650", "targetDate": "2026-11-10",   // hiện có
  "dailyMinutes": 30,                                  // MỚI
  "reason": "created"                                  // MỚI: created | goal_changed
}
```
- ⚠️ **`targetScore` là chuỗi** (cột `target_score` của user-svc là `varchar`), còn C3/C5/C6/C8 dùng **số**. Bên nhận tự `int()`. **Không** đổi kiểu trong event, vì `goal_consumer` và web-client hiện đang đọc dạng chuỗi.
- **Chỉ emit** khi goal mới tạo, hoặc `targetScore` / `targetDate` / `examId` thay đổi. Sửa `dailyGoalConfig`, `dailyMinutes`, `studyDays`, `timeSlot`… **không** emit.
- `goal_consumer` coi `reason = goal_changed` giống C5 với `reason: "goal_changed"`.
