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
  "recurring": [ { "dimension_id": 12, "name": "Mệnh đề quan hệ", "wrong_in_last_10": 4 } ],
  "retake": { "repeated_questions": 120, "correct_first": 79, "correct_now": 86, "delta": 7 }
}
```
- `retake`: `null` nếu bài không có câu đề đo đã gặp. Có giá trị khi học viên làm lại đề đo (xem §9): `repeated_questions` câu đã gặp ở lượt trước, số câu đúng của chính các câu đó ở lần đầu (`correct_first`) và ở lượt này (`correct_now`), `delta = correct_now − correct_first` ("đúng thêm N câu so với lần đầu"). Các câu này **không** làm đổi `mastery_changes`; lượt chỉ toàn câu đã gặp thì `mastery_changes` rỗng.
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
      "part_id": 5, "skill": "reading",
      "mastery_pct": 38.0, "priority": 0.71,
      "reasons": ["Đúng 38% (24 câu)", "Sai lặp lại 4 lần trong 10 câu gần nhất"],
      "suggested": { "n_questions": 10, "difficulty": "easy", "target_b": -0.4 } }
  ],
  "generated_at": "2026-09-26T10:00:00Z"
}
```
- Tối đa 3 action. `type` hiện chỉ có `targeted_practice` (sau này có thể thêm `vocab_review`, `full_test`).
- `skill` (thêm 05/10): `listening` nếu `part_id` ≤ 4, ngược lại `reading` (chủ đề ngữ pháp lấy Part chiếm đa số của chủ đề).
- **Cân bằng Nghe / Đọc (05/10).** Xếp thuần theo `priority` thì Đọc luôn thắng (Đọc có thêm ~10 chủ đề ngữ pháp, mỗi chủ đề ít câu nên SE cao; Part nghe gom nhiều câu nên SE thấp): Part 1–4 xếp hạng 6–17, lộ trình không có chặng nghe nào. Cách chọn 3 action:
  1. Kỹ năng yếu hơn = điểm dự đoán Nghe / Đọc thấp hơn (`/me/prediction`); chưa có dự đoán thì so mastery trung bình các Part.
  2. Mỗi kỹ năng có action tốt nhất (priority cao nhất) còn dưới ngưỡng điểm mạnh 70% (`STRENGTH_RULE`) được 1 chỗ, kỹ năng yếu hơn trước.
  3. Chỗ còn lại: action dưới 70% của kỹ năng yếu hơn trước, rồi theo `priority`.
  4. `rank` xếp lại theo `priority`. Lộ trình (ai-svc) lấy chặng theo đúng thứ tự này nên luôn có chặng nghe khi Nghe còn yếu.
- `suggested.difficulty` đã được map từ `target_b` sang `easy|medium|hard`, frontend truyền thẳng vào `generate-targeted`.
- `reasons[]` là câu tiếng Việt sinh từ số liệu thật, **không** do LLM viết.

## 7. `POST /admin/recompute` (nội bộ)
- Header `x-internal-secret: <INTERNAL_SECRET>`. Body `{"user_id": "uuid"}` hoặc `{}` (tất cả user).
- Replay `answer_events` theo `submitted_at`, tính lại mastery/calibration/history.
- Response: `{"users": 5, "answers": 1240, "skipped_repeats": 0, "duration_ms": 850}`. `skipped_repeats`: số câu đề đo làm lại, không tính vào năng lực (§9).

## 8. Endpoint bổ sung (giai đoạn hoàn thiện trước demo)
Định nghĩa ở [adaptive-path.md](adaptive-path.md), cùng quy ước với file này:
- **C1** `GET /internal/users/{user_id}/learning-profile` (nội bộ, `x-internal-secret`): gom `/me/mastery` + `/me/prediction` + `/me/next-actions` + `/me/strengths` cho ai-svc lập lộ trình.
- **C2** `GET /me/strengths`: điểm mạnh (mastery ≥ 70%, ≥ 20 câu, SE ≤ 0.5).
- **C9** `GET /me/prediction/history?days=`: điểm dự đoán tại mỗi attempt (P1).
- Consumer `attempt.submitted` sau khi commit gọi **C4** `practice-svc /learning-paths/internal/progress`. `/admin/recompute` (§7) **không** gọi C4.

## 9. Chỉ tính lần đầu gặp câu đề đo (chốt A–B 04/10/2026)
θ, độ khó câu, điểm dự đoán và đánh giá E1 chỉ tính **lần đầu** học viên gặp mỗi câu của đề đo (Full test, Mini Nghe+Đọc). Làm lại đề đo là lượt luyện tập: bài vẫn được chấm điểm và lưu lịch sử, `answer_events` vẫn ghi (phân loại lỗi, thời gian), nhưng các câu đã gặp không cập nhật θ / độ khó, và lượt đó không ghi `score_predictions` (WMA). Lý do: học từ vựng của đề rồi làm lại đúng đề đó thì điểm bị thổi lên; năng lực tăng thật phải so trên đề khác (thi đầu và thi cuối khác đề).
- "Câu đề đo" = `content_svc.questions.pool = 'exam'` (chỉ nằm trong đề đo). "Đã gặp" = user đã có câu trả lời cho câu đó ở một lượt nộp trước.
- Tính theo câu, không theo lượt: lượt đầu chỉ làm Listening rồi làm lại cả đề thì phần Reading (lần đầu gặp) vẫn được tính.
- Consumer `attempt.submitted` và `/admin/recompute` dùng cùng quy tắc (`app/services/aggregates.py: repeated_exam_items`).

## 10. Chiều năng lực `listening_format`: Listening theo dạng câu (thêm 06/10)
- `skill_mastery.dimension_type = "listening_format"`, `dimension_id` = `content_svc.question_formats.id` (Chi tiết, Suy luận, Ý chính, Mục đích / Ý định, Câu có graphic, Câu hàm ý…). Câu trả lời Part 1–4 có nhãn dạng câu đóng góp. **Part 3 + 4 dùng chung bộ dạng câu (gộp)**; từ 07/10 Part 1 (Tranh một người / nhiều người / cảnh vật) và Part 2 (Wh-, Yes/No, đuôi / phủ định, lựa chọn, đề nghị, trần thuật) có bộ dạng câu riêng (`question_formats.part_id`, docs/chuan_de_toeic_lr.md §3).
- Cập nhật cùng cách với `grammar_topic` (θ/SE riêng, cùng b của câu), ở consumer và `/admin/recompute`; `compute_mean_b`, `wrong_in_last_n`… lọc qua `aggregates.dimension_filter`.
- Nguồn: `answer_events.format_ids` (event `formatIds`). Dữ liệu cũ: `python -m app.scripts.backfill_format_ids --apply --recompute`; sau khi đổi nhãn trong ngân hàng (vd. gắn dạng câu Part 1/2): thêm `--refresh` để đọc lại nhãn mọi câu Part 1–4.
- `/me/mastery` có thêm `listening_formats[]` (cùng dạng phần tử `parts`, tên kèm Part: "Suy luận (Part 3–4)", "Câu hỏi Wh- (Part 2)", xếp yếu trước).
- `/me/next-actions`: là ứng viên `skill = listening` như Part 1–4. `part_id` / trọng số `w_part` = Part có nhiều câu trả lời nhất của dạng đó; chỉ xét khi đã có **≥ 5 câu trả lời** (ít hơn thì SE cao đẩy lên đầu dù chưa đủ bằng chứng); số câu kho luyện lấy `byListeningFormat`; `suggested.n_questions = 9` với dạng Part 3/4 (bài luyện lấy trọn 3 nhóm, xem targeted-practice.md `topicType = format`), dạng Part 1/2 tối đa 10 câu lẻ.
- `/admin/recompute` sắp xếp câu trả lời theo `(submitted_at, attempt_id, created_at, id)`: trước 06/10 chỉ theo `submitted_at` nên câu cùng bài ra thứ tự tùy ý, mỗi lần tính lại cho kết quả khác.
