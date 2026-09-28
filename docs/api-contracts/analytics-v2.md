# analytics-svc v2: API năng lực người học (A → B)

> **BẢN NHÁP, chờ A duyệt.**
> Frontend gọi qua gateway: `/api/analytics-svc/me/...`. Gateway chuyển `access_token` cookie thành `Authorization: Bearer`.
> ai-svc (AI Coach) gọi thẳng `http://analytics-svc:8000/me/...` và **chuyển tiếp bearer token của người dùng**.
> Tất cả endpoint `/me/*` yêu cầu JWT hợp lệ, `user_id` lấy từ `sub` của token (không nhận `user_id` từ client).

---

## 1. `GET /me/mastery`: năng lực hiện tại
```json
{
  "overall": { "theta": 0.42, "se": 0.21, "mastery_pct": 60.3, "n_answers": 214 },
  "parts": [
    { "dimension_id": 5, "name": "Part 5", "theta": -0.35, "se": 0.28,
      "mastery_pct": 41.2, "n_answers": 96, "trend_7d": 6.5 }
  ],
  "grammar_topics": [
    { "dimension_id": 12, "name": "Mệnh đề quan hệ", "theta": -0.6, "se": 0.4,
      "mastery_pct": 38.0, "n_answers": 24, "trend_7d": -2.1 }
  ],
  "updated_at": "2026-09-26T10:00:00Z"
}
```
- `trend_7d`: `mastery_pct` hiện tại trừ `mastery_pct` 7 ngày trước (điểm %). `null` nếu chưa có dữ liệu 7 ngày trước.
- Part/topic chưa làm câu nào thì **không** xuất hiện trong mảng.
- Người dùng chưa có dữ liệu: `200` với `overall: null`, `parts: []`, `grammar_topics: []`.

## 2. `GET /me/mastery/history?dimension=part&ids=5,7&days=30`: lịch sử theo thời gian
| Tham số | Bắt buộc | Mặc định |
|---|---|---|
| `dimension` | ✅ `part` \| `grammar_topic` | |
| `ids` | ❌ danh sách id, phân cách dấu phẩy | 3 chiều yếu nhất |
| `days` | ❌ | 30 |

```json
{
  "dimension": "part",
  "series": [
    { "dimension_id": 5, "name": "Part 5",
      "points": [
        { "t": "2026-09-01T10:00:00Z", "mastery_pct": 35.0, "n_answers": 20, "attempt_id": "uuid" },
        { "t": "2026-09-08T09:30:00Z", "mastery_pct": 41.2, "n_answers": 40, "attempt_id": "uuid" }
      ] }
  ]
}
```
Mỗi điểm là 1 snapshot sau 1 attempt, sắp tăng dần theo `t`.

## 3. `GET /me/prediction?target=750`: dự đoán điểm TOEIC có khoảng tin cậy

| Tham số | Bắt buộc | Mặc định |
|---|---|---|
| `target` | ❌ điểm mục tiêu (int, 10–990) | không truyền → `target_score`/`gap_to_target` trả `null` |

```json
{
  "method": "irt_expected",
  "confidence": "medium",
  "listening": { "point": 340, "low": 305, "high": 375, "n_answers": 96 },
  "reading":   { "point": 280, "low": 235, "high": 325, "n_answers": 88 },
  "total":     { "point": 620, "low": 560, "high": 690 },
  "wma_total": 585,
  "target_score": 750,
  "gap_to_target": 130,
  "n_answers": 214,
  "predicted_at": "2026-09-26T10:00:00Z"
}
```
- `confidence`: `none` (0 câu — chưa có dữ liệu) · `low` (< 30 câu) · `medium` (30–100) · `high` (> 100).
- **`n_answers = 0` (tổng cả 2 kỹ năng)**: `listening`/`reading`/`total`/`wma_total`/`target_score`/`gap_to_target` đều trả **`null`** (không tính ra một con số từ theta/se mặc định — nhìn như điểm thật nhưng vô nghĩa, đặc biệt nguy hiểm khi AI Coach đọc thẳng field này mà không qua UI đã tự ẩn trường hợp rỗng).
- **MỚI**: `listening`/`reading` mỗi cái có thêm `n_answers` riêng — nếu 1 trong 2 kỹ năng chưa làm câu nào (dù kỹ năng kia đã có, nên không rơi vào nhánh `n_answers=0` ở trên) thì kỹ năng đó trả `null` (thay vì suy ra điểm từ mặc định), và **`total` cũng `null`** theo (cộng nửa thật với nửa suy diễn thì "tổng" vô nghĩa). Frontend/AI Coach kiểm tra `listening === null` / `reading === null` để hiện "Chưa có dữ liệu Listening".
- `wma_total`: thuật toán cũ, để so sánh (E1). `null` nếu chưa có bài full/mini test.
- **Chốt (A quyết định):** `target_score`/`gap_to_target` lấy từ query param `?target=`, **không** để analytics-svc gọi sang `user-svc` lấy mục tiêu.
  - Có `target`: `target_score = target`, `gap_to_target = target - total.point`.
  - Không có `target` (ví dụ AI Coach gọi tool `get_score_prediction` mà chưa biết mục tiêu): cả hai trả `null`, không lỗi.
  - Lý do: `user-svc` không sửa/gọi chéo tuần này, và endpoint `GET /exam-goals/:examId` của user-svc không có xác thực nội bộ (`x-internal-secret`) — chỉ tin `x-user-id` do gateway gắn từ JWT, nên service khác gọi thẳng sẽ phải giả header đó. B đã có sẵn `targetScore` ở các trang gọi `/api/user-svc/exam-goals/1` (`journey/page.tsx`, `(dashboard)/page.tsx`, `GoalSettingForm.tsx`) nên chỉ cần nối `?target=` khi gọi `/me/prediction` từ trang "Năng lực của tôi".

## 4. `GET /me/attempts/{attempt_id}/report`: báo cáo sau bài làm
- Event chưa xử lý xong: **`202`** `{"status": "processing"}`. Frontend poll mỗi 1s, tối đa 10 lần.
- Attempt không thuộc user: `404`.

```json
{
  "status": "ready",
  "attempt_id": "uuid",
  "submitted_at": "2026-09-26T10:00:00Z",
  "summary": { "total": 10, "correct": 7, "accuracy": 70.0, "avg_time_seconds": 24.5 },
  "by_part": [ { "dimension_id": 5, "name": "Part 5", "total": 10, "correct": 7 } ],
  "by_grammar_topic": [ { "dimension_id": 12, "name": "Mệnh đề quan hệ", "total": 6, "correct": 4 } ],
  "mastery_changes": [
    { "dimension_type": "grammar_topic", "dimension_id": 12, "name": "Mệnh đề quan hệ",
      "before_pct": 41.0, "after_pct": 53.0, "delta": 12.0 }
  ],
  "errors": [
    { "question_id": "uuid", "part_id": 5, "grammar_topic_ids": [12],
      "is_correct": false, "time_spent_seconds": 4,
      "error_type": "guess_careless", "reason": "Trả lời trong 4s (< 50% thời gian trung vị của bạn ở Part 5: 22s)" }
  ],
  "error_distribution": { "knowledge_gap": 2, "guess_careless": 1, "slip": 0, "slow_correct": 1 },
  "recurring": [ { "dimension_id": 12, "name": "Mệnh đề quan hệ", "wrong_in_last_10": 4 } ]
}
```
- `errors` gồm các câu sai và câu `slow_correct`.
- `error_type` ∈ `knowledge_gap` · `guess_careless` · `slip` · `slow_correct` (quy tắc §4 R của kế hoạch tổng).
- `mastery_changes` sắp theo `|delta|` giảm dần.

## 5. `GET /me/error-profile?days=30`: hồ sơ lỗi
```json
{
  "days": 30,
  "total_errors": 40,
  "distribution": { "knowledge_gap": 0.45, "guess_careless": 0.20, "slip": 0.20, "slow_correct": 0.15 },
  "by_part": [ { "dimension_id": 5, "name": "Part 5", "knowledge_gap": 8, "guess_careless": 3, "slip": 2, "slow_correct": 1 } ],
  "recurring": [ { "dimension_id": 12, "name": "Mệnh đề quan hệ", "wrong_in_last_10": 4 } ]
}
```
`distribution` là tỉ lệ 0–1, tổng bằng 1. `total_errors = 0` thì `distribution` gồm toàn số 0.

## 6. `GET /me/next-actions`: học gì tiếp
```json
{
  "actions": [
    { "rank": 1,
      "type": "targeted_practice",
      "dimension_type": "grammar_topic", "dimension_id": 12, "name": "Mệnh đề quan hệ",
      "part_id": 5,
      "mastery_pct": 38.0, "priority": 0.71,
      "reasons": ["Đúng 38% (24 câu)", "Sai lặp lại 4 lần trong 10 câu gần nhất"],
      "suggested": { "n_questions": 10, "difficulty": "easy", "target_b": -0.4 } }
  ],
  "generated_at": "2026-09-26T10:00:00Z"
}
```
- Tối đa 3 action. `type` hiện chỉ có `targeted_practice` (sau này có thể thêm `vocab_review`, `full_test`).
- `suggested.difficulty` đã được map từ `target_b` sang `easy|medium|hard`, frontend truyền thẳng vào `generate-targeted`.
- `reasons[]` là câu tiếng Việt sinh từ số liệu thật, **không** do LLM viết.

## 7. `POST /admin/recompute` (nội bộ)
- Header `x-internal-secret: <INTERNAL_SECRET>`. Body `{"user_id": "uuid"}` hoặc `{}` (tất cả user).
- Replay `answer_events` theo `submitted_at`, tính lại mastery/calibration/history.
- Response: `{"users": 5, "answers": 1240, "duration_ms": 850}`.

## 8. Endpoint bổ sung (giai đoạn hoàn thiện trước demo)
Định nghĩa ở [adaptive-path.md](adaptive-path.md), cùng quy ước với file này:
- **C1** `GET /internal/users/{user_id}/learning-profile` (nội bộ, `x-internal-secret`): gom `/me/mastery` + `/me/prediction` + `/me/next-actions` + `/me/strengths` cho ai-svc lập lộ trình.
- **C2** `GET /me/strengths`: điểm mạnh (mastery ≥ 70%, ≥ 20 câu, SE ≤ 0.5).
- **C9** `GET /me/prediction/history?days=`: điểm dự đoán tại mỗi attempt (P1).
- Consumer `attempt.submitted` sau khi commit gọi **C4** `practice-svc /learning-paths/internal/progress`. `/admin/recompute` (§7) **không** gọi C4.
