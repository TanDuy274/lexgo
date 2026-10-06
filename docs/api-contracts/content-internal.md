# content-svc: API nội bộ cho dữ liệu câu hỏi

> Thay cho việc practice-svc / analytics-svc đọc thẳng schema `content_svc`: mỗi service chỉ đọc và ghi schema của mình, dữ liệu nội dung lấy qua các endpoint dưới đây.
> Quy ước chung: [README.md](README.md). Mọi endpoint **bắt buộc** header `X-Internal-Secret: $INTERNAL_SECRET`; sai hoặc thiếu → `401`. Gateway gỡ header này khỏi request của client, nên các endpoint chỉ gọi được từ trong mạng Docker (`http://content-svc:3002`).

| Endpoint | Bên gọi | Dùng để |
|---|---|---|
| `POST /internal/grading` | practice-svc | Chấm bài, quy đổi điểm, lưu kèm Part / chủ đề của câu trả lời |
| `POST /internal/questions/pools` | analytics-svc | Câu nào thuộc kho đề đo (chỉ tính lần đầu gặp câu đề đo) |
| `GET /internal/questions/practice-pool-counts` | analytics-svc | Số câu có sẵn trong kho luyện (không gợi ý luyện chủ đề thiếu câu) |
| `GET /vocabulary/internal/users/{userId}/summary` | practice-svc | Số liệu từ vựng trên dashboard |

---

## `POST /internal/grading`
```jsonc
// Request
{ "testId": "uuid",            // tùy chọn: kèm thì trả thêm khối "test"
  "questionIds": ["uuid", …] } // tối đa 500
// Response 200
{
  "test": {                     // null nếu không gửi testId hoặc đề không tồn tại
    "id": "uuid",
    "examId": 1,                // khóa bảng quy đổi điểm (practice_svc.score_conversion_tables)
    "partCounts": [ { "part": 5, "skill": "reading", "n": 30 } ]   // số câu của đề theo Part, kể cả câu bỏ trống
  },
  "questions": {
    "<questionId>": {
      "part": 5, "skill": "reading", "pool": "exam", "difficulty": "medium",
      "grammarTopicIds": [3, 7], "vocabTopicIds": [2, 5],
      "formatIds": [3],                // thêm 06/10: dạng câu (question_formats), cho năng lực Listening theo dạng câu
      "vocabTopicId": 2,               // = vocabTopicIds[0], giữ cho event attempt.submitted
      "revisionId": "uuid | null",     // phiên bản dùng để chấm (null: câu nạp từ đề mẫu, chưa có revision)
      "correctLabel": "B",             // null: câu chưa có đáp án → không chấm
      "choiceLabels": { "<choiceId>": "A", … }
    }
  }
}
```
- Chấm theo **nhãn**: câu trả lời đúng khi `choiceLabels[selectedChoiceId] === correctLabel`.
- `correctLabel` lấy từ `choices_snapshot` của phiên bản hiện hành nếu có (FR-15: admin sửa đáp án giữa lúc học viên làm bài), không thì từ bảng `choices`.
- Không lọc câu đã xóa: lượt làm bài cũ vẫn chấm / tính lại được.
- `part` là số Part 1–7 (tách từ `parts.code`), không phải `parts.id`.

## `POST /internal/questions/pools`
```jsonc
{ "ids": ["uuid", …] }   // tối đa 5000
// 200
{ "exam": ["uuid", …] }  // các id thuộc kho đề đo (pool = 'exam'); id không có hoặc thuộc kho luyện thì không trả
```

## `GET /internal/questions/practice-pool-counts`
```jsonc
// 200
{ "byPart": { "1": 14, "5": 168, … },          // khóa: số Part 1–7
  "byGrammarTopic": { "3": 25, … },             // khóa: grammar_topic_id; chỉ đếm câu lẻ (Part 5)
  "byListeningFormat": { "3": 17, … } }         // thêm 06/10, khóa: format_id; số câu Part 3–4 đúng dạng trong kho luyện
```
Cùng điều kiện "kho luyện" với bài luyện sinh riêng (`practicePoolSql` trong `tests/question-pool.ts`): câu `practice` đã duyệt, chưa xóa; câu thuộc đoạn văn chỉ tính khi cả nhóm đã duyệt.

## `GET /vocabulary/internal/users/{userId}/summary`
```jsonc
// 200 — cùng số với GET /vocabulary/my-stats của học viên đó
{ "total": 40, "mastered": 5, "reviewing": 12, "learning": 23, "dueCount": 8, "reviewedToday": 3 }
```
