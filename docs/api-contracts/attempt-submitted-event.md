# Event `attempt.submitted` (practice-svc → analytics-svc) (A → B)

> **BẢN NHÁP, chờ A duyệt.** Queue `attempt.submitted` (durable). Script seed persona của B publish **đúng** định dạng này.

NestJS `ClientProxy.emit` bọc payload thành `{"pattern": "attempt.submitted", "data": {...}}`. Consumer chấp nhận cả dạng bọc và không bọc.

```jsonc
{
  "pattern": "attempt.submitted",
  "data": {
    "userId": "uuid",
    "attemptId": "uuid",                       // BẮT BUỘC: dùng để chống xử lý trùng (F2)
    "mode": "exam",                            // exam | practice | review
    "scope": "full",                           // full | listening | reading | parts-5 | targeted ...
    "submittedAt": "2026-09-01T10:00:00Z",     // MỚI (F8): seed back-date được lịch sử
    "totalTimeSpent": 1500,
    "scores": { "listeningScaled": 340, "readingScaled": 280, "totalScaled": 620 },  // có thể null
    "answers": [
      {
        "questionId": "uuid",
        "selectedChoiceId": "uuid",
        "isCorrect": true,
        "partId": 5,
        "grammarTopicId": 12,                  // GIỮ để không vỡ consumer cũ
        "grammarTopicIds": [12, 7],            // MỚI (F5): đủ mọi topic của câu
        "vocabTopicId": 3,                     // GIỮ để không vỡ consumer cũ
        "vocabTopicIds": [3, 9],               // MỚI 09/11: đủ mọi chủ đề từ vựng của câu
        "formatIds": [2, 3],                   // MỚI 06/10: dạng câu (content-svc /internal/grading formatIds)
        "difficulty": "medium",                // easy | medium | hard
        "pool": "exam",                        // MỚI: exam | practice — kho của câu lúc chấm (content-svc /internal/grading)
        "timeSpentSeconds": 21
      }
    ]
  }
}
```

**Quy tắc của consumer (A):**
- Ghi `ScorePrediction` **chỉ khi** `mode = "exam"` và `scope = "full"` (F1).
- Thiếu `submittedAt` thì dùng thời điểm nhận event.
- Thiếu `grammarTopicIds` thì dùng `[grammarTopicId]` nếu có.
- Thiếu `vocabTopicIds` thì dùng `[vocabTopicId]` nếu có.
- Thiếu `formatIds` (event cũ) thì coi là `[]`. analytics lưu vào `answer_events.format_ids`; câu Part 1–4 cập nhật thêm chiều `listening_format` (xem analytics-v2.md §10).
- Có `pool` thì dùng để biết câu thuộc kho đề đo (chỉ tính lần đầu gặp câu đề đo); thiếu (event cũ, script seed) thì hỏi content-svc `POST /internal/questions/pools`.
- `attemptId` đã xử lý thì bỏ qua (ack, không tính lại).

**Script seed (B):**
- Ghi `practice_svc.attempts` / `attempt_answers` với `started_at`/`submitted_at` back-date.
- Publish event này với cùng `attemptId`.
- Chỉ dùng `questionId` **có thật** trong `content_svc.questions` (approved), để `partId`/topic/difficulty khớp dữ liệu thật.
