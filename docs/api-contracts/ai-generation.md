# Sinh nội dung bằng AI: lô sinh, lưu câu, duyệt (B ↔ A)

> **BẢN NHÁP**, 01/10/2026. Nghiệp vụ: [../phan_tich_sinh_bang_ai.md](../phan_tich_sinh_bang_ai.md).
> Giai đoạn 1 (câu lẻ P5 → P2 → P1, kèm phần nền). Các endpoint cũ giữ nguyên field cũ, **chỉ thêm**.

## 1. ai-svc `/generate/*`

Mọi endpoint dưới đây yêu cầu JWT có vai trò `admin` hoặc `content_manager`; thiếu thì `403`.

### `POST /api/ai-svc/generate/question` (202)
```jsonc
{
  // field cũ giữ nguyên: exam_id, part_id, part_code, count, difficulty, grammar_topic_ids, vocab_topic_ids,
  // question_format_ids, style_notes, questions_per_passage, passage_type_id, passage_format, audio_config, image_config
  "pool": "practice",          // MỚI: practice | exam. Thiếu = practice (trang Kho luyện tập hiện chưa gửi)
  "source_page": "practice_pool", // MỚI, tùy chọn: practice_pool | exam_pool | test_builder | bank | overview
  "test_id": null,             // MỚI, tùy chọn: đề đang ráp (sinh từ trình dựng đề)
  "question_format": "grammar",// MỚI, tùy chọn. P5: grammar | vocabulary. P2 (07/10): wh-question | yes-no-question | tag-negative-question | choice-question | request-suggestion | statement = sinh đúng 1 dạng (câu viết lệch dạng bị loại, cùng luật gắn nhãn của content-svc); bỏ trống = trộn dạng
  "rag_explanation": true      // MỚI: giải thích qua RAG có nguồn (mặc định bật)
}
// → { "job_id": "uuid", "status": "queued" }
```
- `requested_by` lấy từ JWT (`sub`), không nhận từ body.
- P1–P4: audio luôn được tạo (Part 1/2 bắt buộc có audio theo chuẩn đề), `audio_config.enabled` bị bỏ qua.
- **Nhóm câu (giai đoạn 2, từ 03/10):** `count` = số nhóm. Cỡ nhóm theo chuẩn đề: P3 / P4 = 3, P6 = 4, P7 đôi / ba = 5 (bỏ qua `questions_per_passage`); chỉ P7 bài đơn lấy `questions_per_passage` (2–4). Mỗi nhóm là một đơn vị: kiểm cả nhóm, kiểm trùng theo nhóm, `rag_explanation` = **1 lượt cho cả nhóm**, nguồn ghi theo từng câu.
- **P6:** đoạn văn chứa `{{1}}…{{4}}`, `content` của câu để rỗng, mỗi câu đúng 1 dạng `grammar | vocabulary | sentence-insertion` (đúng 1 câu chèn câu mỗi nhóm); câu thiếu chủ đề lấy chủ đề bối cảnh chung của nhóm.
- **P7:** bài đơn (`passage_format: single`, 2–4 câu) có tối đa 1 câu chèn câu, văn bản đánh dấu `[1]…[4]`, phương án giữ đúng thứ tự `[1]`→`[4]`; chuỗi tin nhắn / trò chuyện có đúng 1 câu hàm ý trích nguyên văn. Bài đôi / ba (5 câu) gửi `passage.documents[{type, content, translation}]`, `content` / `translation` nối bằng `

---

` như seed, có ít nhất 1 câu `cross-reference`.
- **P3 / P4:** transcript P3 dùng nhãn `M:` / `W:` / `M2:` / `W2:` (2–3 người), P4 không nhãn, giọng đọc theo `speaker_gender` do AI trả. Request thêm `with_graphic` (mặc định `false`): mỗi nhóm kèm 1 hình (bảng, biểu đồ cột / đường / tròn, sơ đồ vị trí: dãy khu vực, mặt bằng phòng, bản đồ phố; ai-svc chọn ngẫu nhiên kiểu hình cho từng nhóm; sơ đồ vị trí do ai-svc bày sẵn bố cục, AI chỉ đặt tên ô) do ai-svc vẽ SVG đen trắng từ dữ liệu AI trả, lưu MinIO `graphics/`, gán `passage.imageUrl`; đúng 1 câu "Look at the graphic." có 4 phương án lấy nguyên văn từ hình.

### `GET /api/ai-svc/generate/jobs` (MỚI)
Query: `pool`, `status` (`queued|processing|done|failed|cancelled`), `test_id`, `batch_id`, `limit` (mặc định 20, tối đa 100). Mỗi lô trả thêm `batch_id`.

### `POST /api/ai-svc/generate/batch` (MỚI, 202): đợt nhiều lô cho một đề đang ráp
```jsonc
{ "test_id": "uuid", "lots": [ /* 1–40 body như POST /generate/question */ ] }
// → { "batch_id": "uuid", "job_ids": ["uuid", …] }
```
Các lô chung `batch_id`, gắn `test_id`, `source_page = test_builder`. Trình dựng đề dựng `lots` từ `missing` của `GET /tests/:id/builder` (chia Dễ / Vừa / Khó 30 / 50 / 20, mỗi lô ≤ 20; bỏ Part 1 vì cần ảnh).
```jsonc
[{
  "job_id": "uuid", "job_type": "generate_question", "status": "done",
  "created_at": "…", "finished_at": "…", "requested_by": "uuid",
  "pool": "practice", "source_page": "practice_pool", "test_id": null,
  "request": { "part_code": "P5", "count": 6, "difficulty": "hard", "grammar_topic_ids": [2], "question_format": "grammar",
               "questions_per_passage": 3, "passage_format": "single" },
  "result": { "requested": 6, "created": 5, "rejected": 1, "llm_calls": 8 },
  "error": null
}]
```

### `GET /api/ai-svc/generate/job/{id}`
Giữ field cũ (`job_id`, `job_type`, `status`, `created_at`, `finished_at`, `created_question_ids`, `error_message`, `vocabulary_data`, `vocabulary_list_data`), thêm:
```jsonc
{
  "pool": "practice", "source_page": "practice_pool", "test_id": null, "requested_by": "uuid",
  "request": { /* như /jobs */ },
  "result": { "requested": 6, "created": 5, "rejected": 1, "llm_calls": 8, "models": ["gemini-2.5-flash"] },
  "rejected": [
    { "stage": "check",     "reasons": ["Hai đáp án trùng nhau: (B) và (D)."], "preview": "The new scheduling software is far more ------- …" },
    { "stage": "duplicate", "reasons": ["Giống 0,93 với P5-0087."],          "preview": "…" },
    { "stage": "save",      "reasons": ["Câu Part 5 cần chỗ trống (-------)."], "preview": "…" }
  ],
  "duplicates": [ { "question_id": "uuid", "similar_code": "P5-0087", "similarity": 0.88 } ]
}
```
- `stage`: `check` = kiểm tra trong ai-svc; `duplicate` = quá giống câu đã có (≥ 0,92, bị loại); `save` = bộ kiểm tra chuẩn đề ở content-svc từ chối.
- `duplicates`: câu **đã lưu** nhưng giống câu khác 0,85–0,92, để người duyệt xem.

### `POST /api/ai-svc/generate/job/{id}/refill` (MỚI, 202)
Sinh bù: tạo lô mới cùng yêu cầu, `count` = `requested − created` của lô gốc (câu lẻ: số câu; nhóm: số nhóm). Lô gốc chưa xong hoặc không hụt → `400`. → `{ "job_id": "uuid", "status": "queued" }`.

### `POST /api/ai-svc/generate/job/{id}/cancel`
Như cũ, thêm kiểm vai trò.

### `GET /api/ai-svc/generate/photos?query=&page=` (MỚI): ảnh Part 1 từ Unsplash
Key (`UNSPLASH_ACCESS_KEY`) giữ ở server. Chưa cấu hình / key sai / hết lượt → `503` kèm câu đọc được.
```jsonc
{ "total": 1200, "remaining": "47", "results": [{
  "id": "abc", "url": "https://images.unsplash.com/…",   // hotlink, KHÔNG tải về lưu lại
  "thumb": "https://images.unsplash.com/…&w=400", "alt": "…",
  "download_location": "https://api.unsplash.com/photos/abc/download?…",
  "credit": { "provider": "unsplash", "name": "Jane Doe",
              "profileUrl": "https://unsplash.com/@jane?utm_source=lexgo&utm_medium=referral",
              "sourceUrl": "https://unsplash.com/photos/abc?utm_source=lexgo&utm_medium=referral" } }] }
```
Đặt lô P1 bằng ảnh Unsplash: `image_config = { enabled: true, mode: "stock", image_url: url, credit, download_location }`. Khi lô chạy, ai-consumer gọi `download_location` (chỉ chấp nhận host `api.unsplash.com`); câu lưu `imageCredit`, trang làm bài hiện "Ảnh: Tên / Unsplash". Điều khoản: [Unsplash API Guidelines](https://help.unsplash.com/en/articles/2511245-unsplash-api-guidelines).

### `POST /api/ai-svc/generate/embeddings/backfill` (MỚI, admin)
Tạo embedding cho câu chưa có (để kiểm trùng). Query `limit` (mặc định 100). → `{ "embedded": 100, "remaining": 0 }`.

## 2. content-svc `questions`

### `POST /questions/batch` (nội bộ, `x-internal-secret`)
Thêm vào body:
```jsonc
{
  "pool": "practice",        // MỚI, bắt buộc: practice | exam (bỏ mặc định cứng practice)
  "createdBy": "uuid",       // MỚI, tùy chọn: người yêu cầu lô
  "sourceRef": "job-uuid",   // như cũ
  "questions": [{
    /* field cũ */
    "questionTypeCode": "fill-blank", // MỚI: single | group | fill-blank; questionTypeId thành tùy chọn
    "embedding": [0.01, …],  // MỚI, tùy chọn: 1536 số, để kiểm trùng về sau
    "passage": { /* field cũ */ "typeCode": "email", // MỚI, ưu tiên hơn typeId
                 "documents": [{ "type": "email", "content": "…", "translation": "…" }] } // MỚI
  }]
}
```
Hành vi mới:
- **Gửi mã, không gửi id** loại câu / loại đoạn văn: id khác nhau giữa các máy sau khi seed lại (máy B: `fill-blank` = 10, `email` = 31). `partId` và id chủ đề vẫn là id, ai-svc lấy từ danh mục.
- Kiểm thêm tầng 3 chuẩn đề (`contentIssues`): đáp án không trùng nhau, nội dung không chứa số câu.
- Câu lẻ chạy `structureIssues`; nhóm câu (cùng `passageGroupKey`) chạy `groupStructureIssues` cho **cả nhóm**. Vi phạm thì **không lưu** câu / cả nhóm đó.
- Mỗi câu lẻ / mỗi nhóm lưu trong một transaction.
- Response thêm `index` cho câu tạo được và `reasons` cho câu bị từ chối:
```jsonc
{ "created": [{ "id": "uuid", "index": 0 }], "failed": [{ "index": 3, "error": "…", "reasons": ["…"] }], "total": 6 }
```

### `POST /questions/internal/similar` (MỚI, nội bộ)
```jsonc
// body
{ "vector": [ … 1536 số ], "partId": 5, "limit": 3, "excludeIds": [] }
// → câu đã có embedding, sắp theo độ giống (1 − khoảng cách cosine)
[{ "id": "uuid", "code": "P5-0087", "content": "…", "similarity": 0.88 }]
```

### `GET /questions/internal/without-embedding?limit=` và `PATCH /questions/internal/embeddings` (MỚI, nội bộ)
Dùng cho backfill: lấy `{ id, partId, text }` của câu chưa có embedding; ghi `[{ id, embedding }]`.

### `GET /questions` thêm query `sourceRef`
Lọc câu theo lô (duyệt theo lô).

### `PATCH /questions/:id/review` thêm field
```jsonc
{ "status": "approved", "difficulty": "medium", "difficultyConfirmed": true }
```
- Câu `source = 'ai'` thuộc **kho đề**: duyệt (`approved`) mà không có `difficultyConfirmed: true` → `400 "Câu AI thuộc kho đề cần xác nhận độ khó trước khi duyệt."`.
- Có `difficulty` thì cập nhật độ khó; `difficultyConfirmed: true` ghi `difficulty_confirmed_by`, `difficulty_confirmed_at`.

### Bảng `questions` (migration)
`image_credit jsonb null` (`{ provider, name, profileUrl, sourceUrl }`): ghi công ảnh kho ảnh, trả trong DTO câu cho học viên (`/tests/:id`) và admin; batch nhận `imageCredit`; đổi ảnh khác trong trình soạn thì xóa ghi công.

`created_by uuid null`, `difficulty_confirmed_by uuid null`, `difficulty_confirmed_at timestamp null`. Trả trong `GET /questions/:id` và danh sách: `createdBy`, `difficultyConfirmedAt`.

## 3. content-svc `tests` (giai đoạn 3: ráp đề)

### `GET /tests/exam-coverage` (MỚI, admin / content_manager)
Độ phủ kho đề theo khung Full test. "Sẵn sàng" = kho đề, đã duyệt, chưa nằm trong đề đo nào chưa lưu trữ (đúng ứng viên của Tự lấp); "chờ duyệt" = kho đề đang chờ duyệt.
```jsonc
{ "fullTests": 0,
  "parts": [{ "code": "P3", "unit": "group", "perTest": 13, "available": 0, "pending": 2, "fullTests": 0,
              "missingForNext": 13, "graphic": { "perTest": 3, "available": 0, "pending": 1, "missingForNext": 3 } },
            { "code": "P7", …, "p7": { "single": {…}, "double": {…}, "triple": {…}, "unknownMulti": 0 } }] }
```

### `GET /tests/:id/builder` thêm `missing`
Phần còn thiếu so với khung, tách thành lô sinh: `[{ part, units, graphic?, p7Format?, questionsPerGroup? }]` (Full test: P3 3 nhóm có hình, P4 2; P7 10 bài đơn tổng 29 câu + 2 đôi + 3 ba).

### Tự lấp và cảnh báo đề đo
- `POST /tests/:id/autofill` với đề đo: không lấy câu đang nằm trong đề đo khác chưa lưu trữ.
- Trình dựng đề / publish-check của đề đo thêm cảnh báo (không chặn): dùng chung câu với đề đo khác; cặp câu quá giống nhau trong đề (embedding ≥ 0,9); độ khó lệch (một mức > 60%, hoặc Dễ / Khó < 10%).

### `POST /tests/:id/release` (MỚI, admin / content_manager)
Body: `{ "recreate"?: "parts" | "skills" }`. Chỉ đề đo đã lưu trữ (khác → 400). Câu không còn trong đề đo nào khác chuyển sang kho luyện (nhóm câu đi cùng nhau); `parts` tạo mỗi Part một đề luyện, `skills` tạo Mini Nghe + Mini Đọc, đều là bản nháp.
```jsonc
{ "released": 200, "moved": 141, "kept": 59, "keptIn": ["Lexgo Mini 1"], "created": [{ "id": "uuid", "title": "Lexgo Test 1 · Part 5" }] }
```
