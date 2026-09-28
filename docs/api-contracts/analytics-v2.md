# analytics-svc v2: API năng lực người học (A → B)

> **Đã chốt (A duyệt).** Muốn đổi thì cả hai cùng đồng ý và chỉ thêm field, không đổi hay xóa field.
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
| Tham số | Bắt buộc | Ghi chú |
|---|---|---|
| `target` | ❌ int | Điểm mục tiêu của người học. Frontend lấy từ `user-svc` `exam-goals` (`targetScore`); AI Coach lấy từ `context.target_score` trong request chat |

```json
{
  "method": "irt_expected",
  "confidence": "medium",
  "listening": { "point": 340, "low": 305, "high": 375 },
  "reading":   { "point": 280, "low": 235, "high": 325 },
  "total":     { "point": 620, "low": 560, "high": 690 },
  "wma_total": 585,
  "target_score": 750,
  "gap_to_target": 130,
  "n_answers": 214,
  "predicted_at": "2026-09-26T10:00:00Z"
}
```
- `confidence`: `low` (< 30 câu) · `medium` (30–100) · `high` (> 100).
- `wma_total`: thuật toán cũ, để so sánh (E1). `null` nếu chưa có bài full/mini test.
- ✅ **Đã chốt 26/09:** `target_score` lấy từ query param `?target=<int>` (optional). Có `target` thì `target_score = target`, `gap_to_target = target − total.point`. Không có `target` thì cả hai là `null`. analytics-svc **không** gọi user-svc.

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
- Chỉ gợi ý chủ đề có **ít nhất 3 câu** trong ngân hàng. `suggested.n_questions` là số câu thật sự lấy được (tối đa 10), nên nút "Luyện N câu" hiện đúng số câu của bài luyện.

## 7. `POST /admin/recompute` (nội bộ)
- Header `x-internal-secret: <INTERNAL_SECRET>`. Body `{"user_id": "uuid"}` hoặc `{}` (tất cả user).
- Replay `answer_events` theo `submitted_at`, tính lại mastery/calibration/history.
- Response: `{"users": 5, "answers": 1240, "duration_ms": 850}`.
