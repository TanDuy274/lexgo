# Luồng Sinh Câu Hỏi / Passage Bằng AI — Tài Liệu Kỹ Thuật Chi Tiết

> **Phạm vi**: TOEIC Listening & Reading (Part 1 – 7)
> **Cập nhật lần cuối**: 2026-08-30
> **Tác giả**: AI-assisted (Antigravity)

---

## Mục lục

1. [Tổng quan kiến trúc](#1-tổng-quan-kiến-trúc)
2. [Luồng xử lý end-to-end](#2-luồng-xử-lý-end-to-end)
3. [Chi tiết theo từng Part](#3-chi-tiết-theo-từng-part)
4. [Xử lý Media (Audio & Image)](#4-xử-lý-media-audio--image)
5. [LLM Client & Cấu hình Provider](#5-llm-client--cấu-hình-provider)
6. [Cơ chế Chunking & Concurrent Generation](#6-cơ-chế-chunking--concurrent-generation)
7. [Validation & Error Handling](#7-validation--error-handling)
8. [Schemas (Pydantic)](#8-schemas-pydantic)
9. [Lưu trữ vào Database (Content-Svc)](#9-lưu-trữ-vào-database-content-svc)
10. [Web Admin UI — Giao diện kích hoạt](#10-web-admin-ui--giao-diện-kích-hoạt)
11. [Known Issues & Limitations](#11-known-issues--limitations)
12. [Mapping dữ liệu DB quan trọng](#12-mapping-dữ-liệu-db-quan-trọng)

---

## 1. Tổng quan kiến trúc

```
[Web Admin UI]
      |
      | POST /ai-svc/generate/question
      v
[API Gateway (Traefik)] --strip prefix-->  [ai-svc (FastAPI)]
                                                   |
                                              Ghi job vào DB (PostgreSQL / schema: ai_svc)
                                              Publish job_id -> RabbitMQ queue "ai.generation_jobs"
                                              Trả về job_id ngay (HTTP 202)
                                                   |
                                           +-------+
                                           | (Async)
                                           v
                                  [ai-consumer (Process riêng)]
                                           |
                                  1. Đọc job từ RabbitMQ
                                  2. Gọi generate_questions()
                                       +- Build prompt (system + user + few-shot)
                                       +- Gọi LLM (OpenAI / Gemini / Ollama)
                                       +- Validate output Pydantic
                                       +- TTS Audio (Azure Edge TTS) <- nếu cần
                                       +- Upload Audio lên MinIO
                                  3. Batch insert -> content-svc (nội bộ Docker)
                                  4. Cập nhật job.status = "done"
                                           |
                                           v
                              [content-svc] lưu vào PostgreSQL
                              (status: pending -> chờ Admin review/approve)
```

**Services liên quan:**

| Service | Stack | Port | Vai trò |
|---|---|---|---|
| `ai-svc` | FastAPI (Python) | 8000 | API nhận request, publish job |
| `ai-consumer` | Python process | — | Worker xử lý job bất đồng bộ |
| `content-svc` | NestJS (TypeScript) | 3002 | Lưu câu hỏi / passage vào DB |
| `api-gateway` | Traefik | 80 | Routing + strip prefix |
| `rabbitmq` | RabbitMQ | 5672 | Message queue cho ai-consumer |
| `minio` | MinIO | 9000 | Object storage cho audio / image |

---

## 2. Luồng xử lý end-to-end

### 2.1 Trigger từ Web Admin

1. Admin chọn Part, số lượng, độ khó, topic, passage format...
2. Web Admin gửi `POST /ai-svc/generate/question` với body `GenerateQuestionRequest`.
3. `ai-svc/routers/generate.py` → Tạo `AiGenerationJob` record trong DB với `status="queued"`, publish `{job_id, job_type}` vào RabbitMQ.
4. Trả về `{job_id, status: "queued"}` ngay (HTTP 202 Accepted).
5. Web Admin polling `GET /ai-svc/generate/job/{job_id}` để theo dõi progress.

### 2.2 Xử lý trong ai-consumer

File: `apps/ai-svc/app/consumers/job_consumer.py`

```
handle_message()
  +- handle_generate_question(job)
       +- GenerateQuestionRequest.model_validate(job.input_payload)
       +- generate_questions(request)          <- question_generator.py
       +- content_client.batch_create_questions(payload)
```

**Concurrency**: `prefetch_count=3` — ai-consumer xử lý tối đa 3 job song song.

### 2.3 Job status lifecycle

```
queued -> processing -> done
                     -> failed
                     -> cancelled  (nếu admin gửi POST /job/{id}/cancel)
```

---

## 3. Chi tiết theo từng Part

### Part 1 — Photographs (Mô tả ảnh)

| Thuộc tính | Giá trị |
|---|---|
| `PASSAGE_PARTS` | Không (không có passage) |
| `question_type_id` | 1 (single) |
| Số choices | 4 (A/B/C/D) |
| Transcript | Không |
| Audio | Có (câu hỏi + choices) |
| Image | Có (Admin upload URL, truyền vào LLM qua base64) |

**Prompt đặc biệt:**
- AI sinh 4 câu mô tả ảnh. Câu A là đúng (mô tả chính xác), B/C/D là nhiễu gần đúng.
- Câu đúng dùng present continuous (is/are + V-ing).
- Nội dung câu hỏi ghi vào `content` của câu hỏi (để TTS sau).

**Audio:**
- Thêm câu mào đầu: *"Look at the picture."*
- Đọc nội dung câu hỏi.
- Đọc từng đáp án A, B, C, D (dùng `generate_audio_with_pauses` với `pause_ms=1500`).
- Upload kết quả -> MinIO, lưu URL vào `question.audioUrl`.
- Image URL được lưu vào `question.imageUrl` (KHÔNG vào passage vì P1 không có passage).

**Tích hợp ảnh với LLM:**
- Image URL được tải về từ MinIO nội bộ (`localhost` -> `minio` trong Docker).
- Encode sang Base64 Data URI.
- Gửi kèm theo user message dạng `[{"type": "text", ...}, {"type": "image_url", "image_url": {"url": data_uri}}]`.

---

### Part 2 — Question-Response (Hỏi đáp ngắn)

| Thuộc tính | Giá trị |
|---|---|
| `PASSAGE_PARTS` | Không |
| `question_type_id` | 1 (single) |
| Số choices | **3** (A/B/C — khác với các Part khác là 4) |
| Transcript | Không |
| Audio | Có (nội dung câu hỏi) |
| Image | Không |

**Prompt đặc biệt:**
- AI sinh 1 câu hỏi + 3 câu trả lời. A là đúng, B/C là nhiễu.
- Nội dung câu hỏi ghi vào `content` (script để TTS).
- Không dùng passage.

**Audio:**
- Đọc nội dung câu hỏi (1 câu) bằng `generate_audio_from_text`.
- Upload -> MinIO.

> **Lưu ý validation**: `_validate_correct_answers()` enforce đúng 3 choices cho P2, sẽ raise nếu LLM trả về 4.

---

### Part 3 — Conversations (Hội thoại)

| Thuộc tính | Giá trị |
|---|---|
| `PASSAGE_PARTS` | Có |
| `question_type_id` | 2 (group) |
| Số choices | 4 |
| Passage format | N/A (luôn là `single`, type=`conversation`) |
| Audio | Có (multi-speaker dialogue) |
| Image | Không |

**Prompt đặc biệt:**
- AI sinh 1 đoạn hội thoại (~8-12 lượt, 2-3 người) + N câu hỏi.
- Script hội thoại ghi vào `transcript` (không phải `passage_content`).
- Format: `Man: [text]\nWoman: [text]\nMan: [text]...`
- `passage_content = null`, `passage_type_code = "conversation"`.

**Audio — `generate_dialogue_audio(transcript)`:**
- Parse từng dòng `Speaker: Text`.
- Phân tích speaker: nếu tên chứa "woman/female/girl/W/F" -> giọng nữ; "man/male/boy/M" -> giọng nam; không rõ -> xen kẽ.
- Pool giọng nam: `[en-US-GuyNeural, en-GB-RyanNeural, en-AU-WilliamNeural, en-US-ChristopherNeural]`.
- Pool giọng nữ: `[en-US-JennyNeural, en-GB-SoniaNeural, en-AU-NatashaNeural, en-US-AriaNeural]`.
- Sinh audio từng dòng riêng lẻ -> ghép lại bằng `pydub` với `pause=500ms`.
- Upload -> MinIO, URL lưu vào `passage.audioUrl`.

---

### Part 4 — Short Talks (Độc thoại ngắn)

| Thuộc tính | Giá trị |
|---|---|
| `PASSAGE_PARTS` | Có |
| `question_type_id` | 2 (group) |
| Số choices | 4 |
| Audio | Có (mono giọng) |
| Image | Không |

**Prompt đặc biệt:**
- AI sinh ~100-130 từ độc thoại + N câu hỏi.
- Script ghi vào `transcript`.
- `passage_type_code`: `monologue | talk | advertisement`.
- `passage_content = null`.

**Audio:**
- Gọi `generate_audio_from_text(transcript, voice=voice_male)` — đơn giản 1 giọng.
- Upload -> MinIO, URL lưu vào `passage.audioUrl`.

---

### Part 5 — Incomplete Sentences (Điền từ vào câu)

| Thuộc tính | Giá trị |
|---|---|
| `PASSAGE_PARTS` | Không |
| `question_type_id` | 3 (fill-blank) |
| Số choices | 4 |
| Transcript | Không |
| Audio | Không |
| Image | Không |

**Prompt đặc biệt:**
- Mỗi câu đơn hoàn chỉnh có 1 chỗ trống dùng **7 dấu gạch ngang** `-------`.
- `translation`: dịch **câu đã điền đáp án đúng** (không dịch câu có chỗ trống).
- `passage_content = null`, `transcript = null`.

**Validation đặc biệt:**
- `_validate_correct_answers()` kiểm tra `"-------"` phải có trong `q.content`.
- Nếu thiếu -> raise -> retry LLM.

---

### Part 6 — Text Completion (Hoàn thành đoạn văn)

| Thuộc tính | Giá trị |
|---|---|
| `PASSAGE_PARTS` | Có |
| `question_type_id` | 2 (group) |
| Số choices | 4 |
| Passage format | N/A (luôn `single`) |
| Audio | Không |
| Image | Không |

**Prompt đặc biệt:**
- AI sinh đoạn văn ngắn (~150-200 từ) với chỗ trống `____N____` (N=thứ tự câu hỏi).
- Số chỗ trống phải bằng đúng số câu hỏi yêu cầu.
- `passage_type_code`: `email | notice | article | advertisement | form | text`.
- Câu hỏi cuối thường yêu cầu chọn câu hoàn chỉnh phù hợp ngữ cảnh.

---

### Part 7 — Reading Comprehension (Đọc hiểu)

Đây là Part phức tạp nhất với 3 định dạng:

#### 7a. Đoạn đơn (Single Passage)

| Thuộc tính | Giá trị |
|---|---|
| `passage_format` | `single` |
| `passage_type_id` | Giữ nguyên từ request (email/article/...) |
| `format` field trong DB | `single` |
| Số câu hỏi/passage | 2-5 (Admin chọn) |

Đoạn văn ~200-350 từ, lưu toàn bộ vào `passage.content`.

#### 7b. Đoạn kép (Double Passage)

| Thuộc tính | Giá trị |
|---|---|
| `passage_format` | `double` |
| `passage_type_id` | `null` (nullable) |
| `format` field trong DB | `double` |
| Số câu hỏi/passage | 5 (mặc định) |

**Cách lưu trữ**: 2 văn bản được ghép chung trong `passage.content` bằng separator:

```html
<hr class="passage-divider" />
```

**Ví dụ nội dung trong DB:**

```
### Email
Dear Mr. Johnson,
I am writing to inquire...

<hr class="passage-divider" />

### Article
**Tech Giant Announces New Policy**
The company announced yesterday...
```

**UI Admin (Thủ công):**
- Form tự động hiện 2 ô RichTextEditor riêng biệt.
- Khi lưu: ghép `content1 + '<hr class="passage-divider" />' + content2`.
- Khi load lại: `split('<hr class="passage-divider" />')` để tách ra 2 ô.

#### 7c. Đoạn ba (Triple Passage)

Tương tự double, nhưng có 3 văn bản ngăn cách bởi 2 separators. UI hiện 3 ô RichTextEditor.

> **Điểm thiết kế quan trọng**: Với Double/Triple, cột `type_id` cho phép `NULL` trong DB vì không thể chỉ định 1 loại duy nhất cho passage đa thể loại. Trường `format` (single/double/triple) được thêm vào bảng `passages` qua DB migration `Init1788106981554`.

---

## 4. Xử lý Media (Audio & Image)

### 4.1 TTS Audio — Thư viện & Pipeline

**Thư viện chính**: `edge-tts` (Microsoft Azure Edge TTS — **miễn phí**, không cần API key)

**Thư viện phụ**: `pydub` (ghép file MP3) + `ffmpeg` (re-encode MP3 để fix duration header)

**File**: `apps/ai-svc/app/services/tts_service.py`

#### Hàm `generate_audio_from_text()` — 1 giọng đơn

```
edge_tts.Communicate(text, voice) -> temp.mp3
ffmpeg re-encode -> fixed.mp3  (fix Xing header cho Chrome/Safari)
minio_client.fput_object(bucket, key, fixed.mp3)
return public_url  # http://localhost:9000/content/{folder}/{uuid}.mp3
```

Dùng cho: P4 (mono talk), câu hỏi P2, câu hỏi P3/P4 (nếu cần).

#### Hàm `generate_audio_with_pauses()` — Nhiều đoạn + khoảng lặng

```
for part in parts:
    edge_tts -> segment.mp3
    AudioSegment.from_mp3(segment)

silence = AudioSegment.silent(duration=pause_ms)  # mặc định 1500ms
final = segments[0]
for i in 1..:
    final += silence + segments[i]
final.export(mp3) -> upload MinIO
```

Dùng cho: P1 (câu hỏi + từng choice), P2 khi cần.

#### Hàm `generate_dialogue_audio()` — Hội thoại đa giọng (P3)

```
Parse "Speaker: Text" từng dòng
Gán giọng theo giới tính (male/female pool, xen kẽ nếu không rõ)
edge_tts mỗi dòng -> riêng biệt
pydub ghép với pause=500ms giữa các câu
-> upload MinIO
```

### 4.2 Khi nào sinh Audio

| Part | Audio sinh cho | Hàm |
|---|---|---|
| P1 | Câu hỏi + Choices (pause 1500ms) | `generate_audio_with_pauses` |
| P2 | Câu hỏi (không đọc choices) | `generate_audio_from_text` |
| P3 | Transcript (dialogue) của passage | `generate_dialogue_audio` |
| P4 | Transcript (monologue) của passage | `generate_audio_from_text` |
| P5, P6, P7 | Không sinh audio | — |

**Điều kiện**: `request.audio_config.enabled = True`. Mặc định `False`.

**MinIO structure:**

```
content/                    <- bucket
  passages/                 <- transcript audio (P3/P4)
    {uuid}.mp3
  questions/                <- question audio (P1/P2)
    {uuid}.mp3
```

### 4.3 Image — Chỉ dành cho P1

**Upload**: Admin tự upload ảnh lên MinIO trước thông qua UI, nhận về URL:
```
http://localhost:9000/content/{object_key}
```

**Gửi cho LLM (Base64 Data URI):**
1. Thay `localhost` -> `minio` để dùng Docker internal hostname.
2. Download ảnh bằng `httpx.get(internal_url)`.
3. Encode: `base64.b64encode(response.content).decode('utf-8')`.
4. Build: `data:{content_type};base64,{base64_img}`.
5. Gắn vào user message multimodal.

**Lý do dùng Base64**: MinIO nội bộ Docker không accessible qua internet. LLM API cần URL public hoặc Base64. Base64 là giải pháp ổn định nhất.

**Lưu image URL trong DB**: `question.imageUrl` (vì P1 không có passage).

---

## 5. LLM Client & Cấu hình Provider

**File**: `apps/ai-svc/app/core/llm_client.py`

**Hỗ trợ 3 provider** (cấu hình qua `LLM_PROVIDER` trong `.env`):

| Provider | Model mặc định | Base URL |
|---|---|---|
| `openai` | `gpt-4o-mini` | `api.openai.com` (mặc định SDK) |
| `gemini` | `gemini-3.6-flash` | `generativelanguage.googleapis.com/v1beta/openai/` |
| `ollama` | `llama3.1` | `http://ollama:11434/v1` |

> Gemini được gọi qua **OpenAI-compatible API** — dùng `openai` Python SDK, chỉ đổi `base_url` và `model`. Không cần SDK riêng.

**Embedding:**

| Provider | Embed Model | Số chiều |
|---|---|---|
| `openai` | `text-embedding-3-small` | 1536 (mặc định) |
| `gemini` | `gemini-embedding-001` | **Ép về 1536** qua `output_dimensionality` (mặc định là 3072) |
| `ollama` | `nomic-embed-text` | — |

**Structured output**: `response_format={"type": "json_object"}` — buộc LLM trả về JSON hợp lệ. Output được parse bằng `GenerationOutputLLM.model_validate_json(raw)`.

---

## 6. Cơ chế Chunking & Concurrent Generation

### 6.1 Chunk Strategy

```python
if part_code in PASSAGE_PARTS:  # P3, P4, P6, P7
    # Mỗi chunk = 1 passage với N câu hỏi con
    chunks = [questions_per_passage] * count
    # Ví dụ: 3 passages, 5 câu/passage -> chunks = [5, 5, 5]
else:  # P1, P2, P5
    # Mỗi chunk = tối đa 5 câu hỏi độc lập
    CHUNK_SIZE = 5
    chunks = split(count, CHUNK_SIZE)
    # Ví dụ: 12 câu -> chunks = [5, 5, 2]
```

### 6.2 Concurrent với Semaphore

```python
sem = asyncio.Semaphore(2)  # Tối đa 2 LLM calls song song

async def _bounded_generate(task):
    async with sem:
        return await task

await asyncio.gather(*[_bounded_generate(t) for t in tasks])
```

Giới hạn 2 calls song song để tránh rate-limit (429) từ LLM provider.

### 6.3 Retry Logic

- Tối đa `MAX_RETRIES = 4` lần thử (5 lần tổng cộng).
- Nếu bị 429/rate_limit hoặc chứa "quota/resource_exhausted": **chờ 15 giây** rồi thử lại.
- Nếu lỗi khác (parse lỗi, validate lỗi): thử lại ngay.
- Sau 5 lần thất bại -> raise `ValueError`.

---

## 7. Validation & Error Handling

### 7.1 `_validate_correct_answers(output, part_code)`

Kiểm tra ngay sau khi parse LLM output, trước khi chấp nhận kết quả:

| Quy tắc | Điều kiện |
|---|---|
| Đúng 1 đáp án đúng | `is_correct=True` count == 1 cho mỗi câu |
| Số choices đúng | P2: 3 choices; còn lại: 4 choices |
| Chỗ trống P5 | `"-------"` phải có trong `q.content` |

Vi phạm -> raise `ValueError` -> trigger retry LLM.

### 7.2 Shuffle đáp án

Sau khi validate, đáp án được **shuffle ngẫu nhiên** và re-label A->B->C->D:

```python
random.shuffle(q.choices)
labels = ['A', 'B', 'C', 'D']
for idx, c in enumerate(q.choices):
    c.label = labels[idx]
```

Tránh bias (đáp án đúng không phải lúc nào cũng ở vị trí A như LLM thường sinh).

### 7.3 Cancellation Support

Consumer kiểm tra `job.status == "cancelled"` ở các điểm:
- Trước mỗi lần gọi LLM.
- Sau khi LLM trả về (trước khi insert DB).
- Trong vòng chờ retry khi rate-limit.

---

## 8. Schemas (Pydantic)

**File**: `apps/ai-svc/app/schemas/generation.py`

### Request từ Admin

```python
class GenerateQuestionRequest(BaseModel):
    exam_id: int                          # 1 = TOEIC
    part_id: int                          # 1-7
    part_code: str                        # "P1".."P7"
    count: int                            # số câu (P1/2/5) hoặc số passage (P3/4/6/7)
    difficulty: str                       # easy|medium|hard
    grammar_topic_ids: list[int]
    vocab_topic_ids: list[int]
    question_format_ids: list[int]
    style_notes: Optional[str]
    questions_per_passage: int            # 2-5, cho P6/P7
    passage_type_id: Optional[int]        # Nullable cho P7 double/triple
    passage_format: str                   # single|double|triple (chỉ P7)
    audio_config: AudioGenerationConfig
    image_config: ImageGenerationConfig
    requested_by: Optional[uuid.UUID]
```

### Structured Output từ LLM

```python
class GenerationOutputLLM(BaseModel):
    items: list[PassageWithQuestionsLLM]

class PassageWithQuestionsLLM(BaseModel):
    passage_content: Optional[str]        # nội dung đoạn văn
    passage_type_code: Optional[str]      # email|article|...
    transcript: Optional[str]             # script hội thoại/độc thoại
    questions: list[QuestionLLM]

class QuestionLLM(BaseModel):
    content: str                          # câu hỏi tiếng Anh
    translation: Optional[str]            # dịch tiếng Việt
    explanation: str                      # giải thích tiếng Việt, chi tiết
    difficulty: str
    choices: list[ChoiceLLM]              # 3 (P2) hoặc 4 (còn lại)
    grammar_topic_codes: list[str]
    vocab_topic_codes: list[str]
    question_format_codes: list[str]
```

---

## 9. Lưu trữ vào Database (Content-Svc)

**File**: `apps/ai-svc/app/services/content_client.py`

### 9.1 Few-shot retrieval (trước khi sinh)

```
GET /questions?partId={}&reviewStatus=approved&limit=3
```

Lấy tối đa 3 câu hỏi đã approved cùng part làm few-shot examples trong prompt. Cache trong process memory (không reset đến khi restart).

### 9.2 Taxonomy resolve (code -> ID)

```
GET /taxonomy/grammar-topics   -> map {code: id}
GET /taxonomy/vocab-topics     -> map {code: id}
GET /taxonomy/question-formats -> map {code: id}
```

Cache trong process memory. LLM sinh ra `code`, service resolve sang `id` để insert DB.

### 9.3 Batch insert

```
POST /questions/batch
{
  "questions": [
    {
      "partId": ...,
      "questionTypeId": ...,
      "content": ...,
      "choices": [...],
      "grammarTopicIds": [...],
      "vocabTopicIds": [...],
      "questionFormatIds": [...],
      "isAiGenerated": true,
      "passage": {              // Chỉ P3/P4/P6/P7
        "content": ...,
        "typeId": ...,          // null với P7 double/triple
        "format": ...,          // single|double|triple
        "transcript": ...,
        "audioUrl": ...,
        "imageUrl": ...,
        "partId": ...
      },
      "passageGroupKey": "item-0"  // Key để share 1 passage với nhiều câu
    },
    ...
  ]
}
```

### 9.4 passageGroupKey — Share Passage

Vì payload là list câu hỏi, nhưng N câu hỏi phải thuộc 1 passage:

- `passageGroupKey = "item-{index}"` (unique per LLM output item).
- Content-svc dùng `Map<groupKey, Passage>` trong transaction:
  - Lần đầu gặp key: tạo mới passage.
  - Các câu sau cùng key: reuse passage đó.
- Kết quả: tất cả câu hỏi trong group được gán cùng `passage_id`.

### 9.5 Schema bảng `passages` (hiện tại)

```sql
ALTER TABLE content_svc.passages
  ADD COLUMN format VARCHAR(20);  -- Thêm qua migration Init1788106981554

-- type_id đã được đổi thành nullable
ALTER TABLE content_svc.passages
  ALTER COLUMN type_id DROP NOT NULL;
```

**Columns đầy đủ:**

| Column | Type | Nullable | Mô tả |
|---|---|---|---|
| `id` | UUID | No | Primary key |
| `part_id` | UUID | No | FK -> parts |
| `type_id` | UUID | **Yes** | FK -> passage_types (null cho P7 double/triple) |
| `format` | VARCHAR(20) | Yes | single/double/triple (null cho non-P7) |
| `content` | TEXT | Yes | Nội dung văn bản |
| `translation` | TEXT | Yes | Bản dịch |
| `audio_url` | TEXT | Yes | URL audio trên MinIO |
| `transcript` | TEXT | Yes | Script cho P3/P4 |
| `image_url` | TEXT | Yes | URL ảnh trên MinIO |

---

## 10. Web Admin UI — Giao diện kích hoạt

**File**: `apps/web-admin/app/dashboard/content/passages/generate-ai/page.tsx`

### Các trường cấu hình theo Part

| Trường | P1 | P2 | P3 | P4 | P5 | P6 | P7 |
|---|---|---|---|---|---|---|---|
| Kỳ thi (exam) | v | v | v | v | v | v | v |
| Part | v | v | v | v | v | v | v |
| Độ khó | v | v | v | v | v | v | v |
| Số lượng | v | v | v | v | v | v | v |
| Số câu/passage | — | — | v | v | — | v | v |
| Loại đoạn văn | — | — | v | v | — | v | **Ẩn** |
| Định dạng passage | — | — | — | — | — | — | **Hiện** |
| Grammar topics | v | v | v | v | v | v | v |
| Vocab topics | v | v | v | v | v | v | v |
| Question format | v | v | v | v | v | v | v |
| Image URL | **v** | — | — | — | — | — | — |
| Audio config | v | v | v | v | — | — | — |

### Validation UI

Nút "Bắt đầu sinh" bị disable nếu:
- Chưa chọn Part.
- Chọn P7 nhưng chưa chọn Định dạng passage.

### Trang Manual Passage Form

**File**: `apps/web-admin/app/dashboard/content/passages/[id]/page.tsx`

- Chọn Part 7: ẩn Loại đoạn văn, hiện Định dạng (Single/Double/Triple).
- Single: 1 RichTextEditor.
- Double: 2 RichTextEditors ("Văn bản 1", "Văn bản 2").
- Triple: 3 RichTextEditors ("Văn bản 1", "Văn bản 2", "Văn bản 3").
- Ghép/tách theo separator `<hr class="passage-divider" />`.

---

## 11. Known Issues & Limitations

### 11.1 MinIO URL không accessible trong Docker container
- **Vấn đề**: LLM API không access được `http://localhost:9000` từ Docker.
- **Giải pháp**: Tải ảnh bằng `httpx` với URL internal (`localhost` -> `minio`), encode Base64.

### 11.2 LLM output không đảm bảo separator cho P7 Double/Triple
- **Vấn đề**: LLM có thể không chèn `<hr class="passage-divider" />` đúng vị trí.
- **Hiện trạng**: Prompt có từ "BẮT BUỘC" nhưng LLM không luôn tuân thủ.
- **Khuyến nghị**: Thêm post-processing: kiểm tra separator có trong output không; nếu thiếu thì retry.

### 11.3 Chưa có AI Image Generation
- `image_config.mode = "ai"` đã có trong schema nhưng chưa implement.
- Hiện tại chỉ hỗ trợ `mode = "upload"` (Admin tự upload).

### 11.4 Taxonomy cache không refresh
- Cache trong process memory, chỉ reset khi restart ai-consumer.
- Nếu thêm taxonomy mới mà không restart -> không resolve được code mới.
- **Khuyến nghị**: Thêm TTL hoặc invalidation endpoint.

### 11.5 P3 Speaker Detection đơn giản
- Chỉ phát hiện dựa trên keywords (woman/man).
- Nếu AI dùng tên riêng (Sarah, Thomas) -> không phân biệt giọng được.
- Prompt P3 enforce `Man: / Woman:` format nhưng cần verify thực tế.

### 11.6 Câu hỏi P3/P4 chưa có audio riêng
- Chỉ sinh audio cho transcript (passage), chưa sinh audio đọc câu hỏi.
- TOEIC thực tế: câu hỏi cũng được đọc trên băng.

### 11.7 Embedding chưa được sử dụng
- `llm_client.embed()` đã được implement nhưng chưa được gọi trong luồng sinh câu hỏi.
- Embedding có thể dùng cho tính năng tìm kiếm câu hỏi tương tự trong tương lai.

---

## 12. Mapping dữ liệu DB quan trọng

### Parts (`parts` table)

| ID | Code | Skill |
|---|---|---|
| 1 | P1 | Listening |
| 2 | P2 | Listening |
| 3 | P3 | Listening |
| 4 | P4 | Listening |
| 5 | P5 | Reading |
| 6 | P6 | Reading |
| 7 | P7 | Reading |

### Question Types (`question_types` table)

| ID | Code | Dùng cho |
|---|---|---|
| 1 | single | P1, P2, P5 |
| 2 | group | P3, P4, P6, P7 |
| 3 | fill-blank | P5 |

### Passage Types (`passage_types` table)

| ID | Code | Loại văn bản |
|---|---|---|
| 1 | conversation | Hội thoại (P3) |
| 2 | article | Bài báo/tạp chí |
| 3 | monologue | Độc thoại (P4) |
| 4 | email | Email |
| 5 | notice | Thông báo |
| 6 | advertisement | Quảng cáo |
| 7 | form | Form/biểu mẫu |
| 8 | talk | Bài phát biểu (P4) |
| 9 | text | Văn bản chung (default fallback) |

### Passage Format (field mới trong bảng `passages`)

| Giá trị | Ý nghĩa | type_id |
|---|---|---|
| `single` | 1 đoạn văn | Bình thường |
| `double` | 2 đoạn, separator `<hr class="passage-divider" />` | `null` |
| `triple` | 3 đoạn, 2 separators | `null` |
| `null` | Không phải P7 (P3/P4/P6) | Bình thường |

### Grammar Topic Codes (allowlist trong prompt)

```
tense, part-of-speech, conjunction, agreement, relative-clause,
conditional, passive, comparison, modal, inversion
```

### Vocab Topic Codes (allowlist trong prompt)

```
business, office, finance, travel, health, technology,
marketing, hr, logistics, legal, environment, dining
```

### Question Format Codes (allowlist trong prompt)

```
main-idea, detail, inference, vocabulary-in-context, purpose, not-stated,
grammar-tense, grammar-part-of-speech, grammar-conjunction
```

---

*Tài liệu này được viết dựa trên code thực tế tại thời điểm 2026-08-30. Nếu có thay đổi lớn về kiến trúc, hãy cập nhật file này.*
