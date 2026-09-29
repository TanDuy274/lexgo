# Tổng quan admin: số liệu học viên (C10)

> **B soạn và đã làm** (`apps/analytics-svc/app/routers/admin_overview.py`, được người dùng cho phép sửa vùng của A), **chờ A review**. Sau khi chốt thì đóng băng, chỉ được thêm field.
> Dùng cho khối "Học viên" và "Học viên yếu ở đâu" ở trang Tổng quan admin (artboard `V2Overview`).

## Vì sao cần endpoint mới
`GET /users/platform/summary` hiện đọc các bảng cũ nên số không dùng được:
- `totalAttempts` cộng số lượt của mọi dòng `user_skill_stats` (Part, chủ đề, từ vựng) nên đếm trùng: trả 8.115 trong khi thực tế khoảng 40 bài / 2.500 câu.
- `dailyTrend` đếm số lần ghi `score_predictions`, không phải số bài nộp (recompute làm tăng vọt một ngày).
- `averageScore` lấy dự đoán WMA cũ, `weakestParts` lấy `accuracy` cũ, lệch với mastery trang học viên đang hiện.

## C10. `GET /admin/overview` (analytics-svc, JWT, chỉ `admin`)
Gateway: `/api/analytics-svc/admin/overview`. Không phải admin → `403`.

Query `topics` (tùy chọn): `weakest` (mặc định, trang Tổng quan) hoặc `all` (trang Kho luyện tập: mọi chủ đề đã có câu trả lời, không lọc số câu, không giới hạn số dòng). Giá trị khác → `422`.

```json
{
  "learners": 6,
  "active_7d": 2,
  "attempts_total": 41,
  "attempts_7d": 5,
  "answers_total": 2530,
  "daily": [ { "date": "2026-09-16", "attempts": 0 }, { "date": "2026-09-29", "attempts": 3 } ],
  "prediction": { "avg_total": 690, "n_learners": 5 },
  "parts": [
    { "part_id": 5, "name": "Part 5", "avg_mastery_pct": 58.2, "learners": 6, "n_answers": 610 }
  ],
  "grammar_topics": [
    { "topic_id": 2, "name": "Từ loại", "avg_mastery_pct": 51.4, "learners": 6, "n_answers": 390 }
  ],
  "generated_at": "2026-09-29T10:00:00Z"
}
```

| Field | Cách tính |
|---|---|
| `learners` | Số user có ít nhất 1 dòng `answer_events` |
| `active_7d` | Số user có `answer_events` trong 7 ngày gần nhất (theo thời điểm nộp bài) |
| `attempts_total`, `attempts_7d` | Số `attempt_id` khác nhau trong `answer_events` (toàn bộ / 7 ngày gần nhất); bài nộp không có câu trả lời không được tính |
| `answers_total` | Số dòng `answer_events` |
| `daily` | 14 ngày gần nhất, đủ cả ngày không có bài (`attempts = 0`): số `attempt_id` khác nhau theo ngày nộp. Thêm sau cho biểu đồ nhỏ ở Tổng quan |
| `prediction.avg_total` | Trung bình `total.point` của `/me/prediction` (cùng hàm tính) trên các user có `total`; không ai có thì `null`. `n_learners` = số user được tính |
| `parts` | 7 Part, sắp theo `avg_mastery_pct` tăng dần; mỗi Part = trung bình `mastery_pct` trên các user có mastery Part đó (từ `skill_mastery`, cùng công thức `/me/mastery`) |
| `grammar_topics` | `topics=weakest`: tối đa 5 chủ đề yếu nhất, cùng cách tính, bỏ chủ đề có dưới 20 câu trả lời toàn hệ thống. `topics=all`: mọi chủ đề có câu trả lời, sắp tăng dần |

- Chưa có dữ liệu: `200` với các số bằng 0, `prediction.avg_total = null`, `parts = []`, `grammar_topics = []`.
- Không cần tính theo thời gian thực; tính mỗi lần gọi là đủ cho quy mô demo.

## Phía B (web-admin) dùng thế nào
- Khối "Học viên": `active_7d / learners` · `attempts_7d` kèm cột `daily` · `prediction.avg_total`.
- Khối "Học viên yếu ở đâu": gộp `parts` và `grammar_topics`, 4 dòng yếu nhất, mỗi dòng nút "Thêm câu".
- Endpoint chưa có (`404`): khối hiện "Chưa có số liệu học viên", **không** rơi về `/users/platform/summary` hay số mẫu.
