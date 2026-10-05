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

Query `days` (tùy chọn, thêm 05/10): 7–90, mặc định 14. Quyết định độ dài `daily`, khoảng tính `by_mode` và kỳ so sánh `period`. Ngoài khoảng → `422`.

**Ngày theo giờ Việt Nam (UTC+7).** `submitted_at` lưu giờ UTC; `daily` chia ngày theo giờ VN, và kỳ `period` / `by_mode` là đúng `days` ngày lịch đó (từ 0h giờ VN của ngày đầu tới hiện tại), nên `period.attempts` / `answers` bằng tổng các ngày trong `daily`. `period.previous` là `days` ngày lịch ngay trước. `active_7d` / `attempts_7d` giữ nghĩa cũ (7 × 24 giờ tới hiện tại).

```json
{
  "learners": 6,
  "active_7d": 2,
  "attempts_total": 41,
  "attempts_7d": 5,
  "answers_total": 2530,
  "daily": [ { "date": "2026-09-29", "attempts": 3, "learners": 2, "answers": 120, "accuracy_pct": 71.7 } ],
  "period": {
    "days": 30, "active": 6, "attempts": 42, "answers": 2076, "accuracy_pct": 70.0, "new_learners": 6,
    "previous": { "active": 0, "attempts": 0, "answers": 0, "accuracy_pct": null, "new_learners": 0 }
  },
  "by_mode": [ { "mode": "practice", "attempts": 30 }, { "mode": "exam", "attempts": 12 } ],
  "prediction": {
    "avg_total": 690, "n_learners": 5, "avg_listening": 352, "avg_reading": 332,
    "distribution": [ { "from": 600, "to": 695, "learners": 2 } ]
  },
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
| `daily` | `days` ngày gần nhất (mặc định 14), đủ cả ngày không có bài (`attempts = 0`): số `attempt_id` khác nhau theo ngày nộp. Thêm 05/10: `learners` (user khác nhau), `answers` (số câu trả lời), `accuracy_pct` (% đúng, `null` khi không có câu nào) |
| `period` | Thêm 05/10. `days` ngày gần nhất: `active` (user có câu trả lời), `attempts`, `answers`, `accuracy_pct`, `new_learners` (user có câu trả lời **đầu tiên** trong kỳ). `previous`: cùng các số cho `days` ngày ngay trước đó, để hiện mức tăng / giảm |
| `by_mode` | Thêm 05/10. Số `attempt_id` khác nhau trong kỳ theo `answer_events.mode` (`exam` / `practice` / `review`; `null` → `unknown`), nhiều nhất trước |
| `prediction.avg_total` | Trung bình `total.point` của `/me/prediction` (cùng hàm tính) trên các user có `total`; không ai có thì `null`. `n_learners` = số user được tính |
| `prediction.avg_listening`, `avg_reading` | Thêm 05/10. Trung bình `listening.point` / `reading.point` trên các user có điểm kỹ năng đó; không ai có thì `null` |
| `prediction.distribution` | Thêm 05/10. 10 khoảng 100 điểm (`from` 0, 100, … 900; `to` = `from + 95`), số user có `total.point` trong khoảng; đủ 10 khoảng kể cả khoảng 0 user |
| `parts` | 7 Part, sắp theo `avg_mastery_pct` tăng dần; mỗi Part = trung bình `mastery_pct` trên các user có mastery Part đó (từ `skill_mastery`, cùng công thức `/me/mastery`) |
| `grammar_topics` | `topics=weakest`: tối đa 5 chủ đề yếu nhất, cùng cách tính, bỏ chủ đề có dưới 20 câu trả lời toàn hệ thống. `topics=all`: mọi chủ đề có câu trả lời, sắp tăng dần |

- Chưa có dữ liệu: `200` với các số bằng 0, `prediction.avg_total = null`, `parts = []`, `grammar_topics = []`.
- Không cần tính theo thời gian thực; tính mỗi lần gọi là đủ cho quy mô demo.

## Nguồn khác của trang Tổng quan (thêm 05/10)
- **user-svc `GET /users/admin/stats?days=`** (JWT, chỉ `admin`; gateway `/api/user-svc/users/admin/stats`): `{ days, total, active, locked, newUsers, newUsersPrev, byRole: [{ role, users }], daily: [{ date, users }] }`. Không tính tài khoản đã xóa. Cùng quy tắc ngày giờ VN như C10: `newUsers` = tổng `daily` (`days` ngày lịch tới hôm nay), `newUsersPrev` = `days` ngày lịch ngay trước.
- **ai-svc `GET /generate/jobs/summary?days=`** (mặc định 7): thêm `period: { days, total, done, failed, running, cancelled, by_type: [{ job_type, total, failed }] }` đếm job tạo trong kỳ; `failed_7d` / `stuck` giữ nguyên nghĩa.
- Dùng lại có sẵn: ai-svc `coach/recommendations/stats` (FR-20), `assist/label-feedback/stats`, `generate/status`; content-svc `questions/stats` (và `?pool=practice` để tách kho), `tests?status=…&limit=1`, `vocabulary/admin/stats`.
- `content_manager` nhận `403` từ C10, user-svc stats và coach stats: trang ẩn các khối đó, không báo lỗi.

## Phía B (web-admin) dùng thế nào
- Bộ chọn 7 / 30 / 90 ngày gửi `days`; hàng chỉ số dùng `period` so với `period.previous`, sparkline từ `daily`. Kỳ trước bằng 0 (hoặc `accuracy_pct = null`) thì ghi "Chưa có số liệu kỳ trước", không hiện +N / +100%.
- "Hoạt động học tập": cột `daily.attempts` (tooltip: `learners`, `answers`, `accuracy_pct`), `by_mode`.
- "Năng lực theo Part": đủ 7 `parts`; "Điểm dự đoán": `prediction.*` kèm `distribution`; "Chủ đề ngữ pháp yếu nhất": `grammar_topics` + Part dưới 50%, mỗi dòng nút "Thêm câu".
- Endpoint chưa có (`404`): khối hiện "Chưa có số liệu học viên", **không** rơi về `/users/platform/summary` hay số mẫu.
