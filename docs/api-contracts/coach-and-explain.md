# ai-svc: AI Coach & RAG giải thích (B, nội bộ)

## 1. Một lượt Coach: `POST /api/ai-svc/coach/runs` + `GET /api/ai-svc/coach/runs/{id}` (JWT)
Trang Coach dùng dạng **run** để hiện từng bước Coach đang làm (gateway đệm cả response nên không stream được):
`POST /runs` trả `202 { id, status: "running" }`, client thăm dò `GET /runs/{id}` (~0,8 s/lần) tới khi
`status = "done"`. Run giữ trong Redis 10 phút, chỉ chủ run đọc được.
(11/10) Hội thoại **lưu phía server** (mục 1b): gửi `conversation_id` + câu hỏi, server lấy lịch sử từ DB.
`POST /api/ai-svc/coach/chat` nhận cùng request và trả thẳng `ChatResponse` (bộ đánh giá E3, client không cần hiện bước).

```jsonc
// Request: chỉ cần câu hỏi cuối; có conversation_id thì lịch sử (6 tin gần nhất) lấy từ DB
{ "messages": [ { "role": "user", "content": "Hôm nay tôi nên học gì?" } ],
  "conversation_id": "uuid",        // bỏ trống = server tạo cuộc mới (title = câu hỏi, hoặc "Về bài <đề>" nếu có attempt_id)
  "save": true,                     // false: không lưu (script đánh giá E3), gửi đủ messages như trước
  "context": {
    "target_score": 750, "target_date": "2026-12-01",
    "attempt_id": "uuid",             // hỏi về một bài (nút "Hỏi Coach về bài này" ở trang kết quả)
    "last_seen": "2026-09-25T10:00:00Z" // bản tin: lần mở Coach trước
  },
  "fresh": false,  // nút "Hỏi lại": bỏ qua cache; trong cuộc trò chuyện thì thay câu trả lời cuối
  "brief": false } // true = bản tin hôm nay (messages được để trống; last_seen bỏ trống = server lấy từ bản tin hôm trước)

// POST /runs → 202 { "id": "…", "status": "running", "conversation_id": "uuid" | null }

// GET /runs/{id}
{ "id": "…", "status": "running" | "done",
  "steps": [ // tool_trace tới thời điểm hiện tại; bước đang chạy có running = true
    { "tool": "get_learning_path", "args": {}, "ok": true, "duration_ms": 420,
      "summary": "nhiệm vụ: Từ loại, đang 37%", "running": false },
    { "tool": "get_recent_mistakes", "args": { "topic_id": 2 }, "ok": false, "duration_ms": 0,
      "summary": "", "running": true } ],
  "result": null,  // ChatResponse khi xong
  "conversation_id": "uuid" | null }

// ChatResponse
{
  "reply": "Hôm nay bạn nên luyện **Từ loại** (đang 37%, mục tiêu 40%)…",
  "tool_trace": [ /* như steps */ ],
  "actions": [
    { "type": "open_link", "label": "Luyện 10 câu Từ loại",
      "href": "/practice/targeted?type=grammar&id=2&name=T%E1%BB%AB+lo%E1%BA%A1i&n=10&difficulty=easy",
      "test_id": null, "recommendation_id": "uuid",
      "meta": { "topic": "Từ loại", "n": 10, "difficulty": "Dễ", "minutes": 6, "from_path": true } },
    { "type": "path_updated", "label": "Xem lộ trình mới", "href": "/journey",
      "meta": { "note": "Đang lập lại lộ trình…" } }
  ],
  "fallback": false,
  "model_used": "gemini-3.6-flash"
}
```
- Chuỗi suy luận nhiều bước: tối đa **4 lần gọi tool** (đếm từng lần, kể cả gọi song song; lần thừa trả `skipped`) rồi
  1 vòng trả lời; vòng 1 bắt buộc gọi tool (`app/services/coach_loop.py`, có test).
- (11/10) Hậu kiểm: câu trả lời vượt giới hạn từ quá 15% (150; câu "vì sao / làm sao" 220; bản tin 90) hoặc có bảng /
  tiêu đề → cùng provider viết gọn lại một lần; "67 %" → "67%". Cache câu trả lời trong Redis (`coach:cache:*`).
- `actions.type`: `open_practice` (bài Coach vừa tạo), `open_link` (nhiệm vụ lộ trình / gợi ý / chủ đề yếu của bài),
  `path_updated` (vừa lập lại lộ trình). `meta` dùng để vẽ thẻ.
- Gemini lỗi / hết lượt → chạy lại cả lượt bằng provider dự phòng (Groq `COACH_FALLBACK_*`, bỏ qua Gemini 5 phút);
  cả hai lỗi → `fallback: true`, `reply` dựng từ số liệu đã lấy (báo cáo bài / lỗi / điểm / nhiệm vụ lộ trình / next-actions).
- Mọi action (trừ `path_updated`) có `recommendation_id`: một dòng `ai_svc.recommendation_logs` kèm `source`
  (`coach_created` | `path_task` | `next_action` | `attempt_weak` | `focus_topic` | `vocab`), `dimension_type`, `dimension_id`.
  `focus_topic` (11/10): lượt đã xem câu sai của một Part / chủ đề / dạng câu → nút luyện đúng chủ đề đó.
- (thêm 05/10) `href` mở bài làm (`/exam/…`, `/practice/targeted?…`) có thêm `rec=<recommendation_id>`; link khác
  (vd. `/journey`) thì không.

**Tools** (gọi bằng bearer token của người dùng):

| Tool | Tham số | Gọi tới |
|---|---|---|
| `get_learning_path` | – | practice-svc `GET /learning-paths/current` (+ `x-user-id`) |
| `update_learning_path` | – | `path_planner.build_and_save_plan` (reason `manual`, chung giới hạn 60 s với C6) |
| `get_skill_mastery` | – | `GET /me/mastery` (Part, chủ đề ngữ pháp, `listening_formats`) |
| `get_error_profile` | `days?` | `GET /me/error-profile` |
| `get_next_actions` | – | `GET /me/next-actions` |
| `get_score_prediction` | – | `GET /me/prediction` |
| `get_recent_attempts` | `limit?` | practice-svc `GET /attempts` |
| `get_recent_mistakes` | `part?`, `topic_id?`, `format_id?`, `limit?` | practice-svc + content-svc `for-tagging` + `/me/attempts/{id}/report` |
| `get_attempt_report` | – (bài trong `context.attempt_id`, không có thì bài gần nhất) | `GET /me/attempts/{id}/report` |
| `search_study_tips` | `query`, `part?` | content-svc `internal/knowledge-base/search` |
| `create_targeted_practice` | `topic_type` (`part` / `grammar` / `format`), `topic_id`, `topic_name`, `difficulty?`, `n?` | content-svc `generate-targeted` |
| `get_vocabulary_status` | – | content-svc `GET /vocabulary/my-stats`, `/vocabulary/due`, `/vocabulary-sets` (bộ đang học, bộ của bài đang hỏi, bộ nên bắt đầu) |

## 1b. Cuộc trò chuyện (lưu phía server, 11/10) — JWT, chỉ thấy cuộc của chính mình (người khác: `404`)
Bảng `ai_svc.coach_conversations` (xoá mềm `deleted_at`), `coach_messages` (`reply` JSONB = ChatResponse đầy đủ),
`coach_briefs` (một bản tin / người / ngày). Tạo bằng `create_all`.
- `GET /api/ai-svc/coach/conversations?limit=30` → `[{ id, title, updated_at, n_messages, last_message }]` (mới nhất trước).
- `GET /api/ai-svc/coach/conversations/{id}` → `{ id, title, attempt_id, messages: [{ id, role, content, reply, created_at }] }`.
- `PATCH /api/ai-svc/coach/conversations/{id}` `{ title }` · `DELETE /api/ai-svc/coach/conversations/{id}` → `204`.
- `POST /api/ai-svc/coach/conversations/import` `{ turns: [{ role, content, reply? }] }` (≤ 40): chuyển hội thoại cũ
  trong localStorage lên server; `409` nếu người học đã có cuộc nào.
- `GET /api/ai-svc/coach/brief/today` → `{ reply: ChatResponse | null }` (không gọi LLM). `POST /runs { brief }` khi đã
  có bản tin hôm nay (và không `fresh`) trả luôn run `done`.

## 2. Gợi ý (FR-20)
- `POST /api/ai-svc/coach/recommendations/{id}/accept` (JWT): người học bấm thẻ / nút, set `was_accepted = true`. `204`.
- `GET /api/ai-svc/coach/recommendations/stats` (JWT, admin):
  `{ total, accepted, accept_rate, completed, complete_rate, by_source: [{ source, total, accepted, accept_rate, completed, complete_rate }] }`.
  `completed` / `complete_rate` thêm 05/10.

**Tầng 2: làm xong (thêm 05/10).** "Bấm theo" chỉ cho biết người học có quan tâm; "làm xong" = nộp bài mở từ gợi ý.
1. web-client: `/practice/targeted` giữ `rec` khi chuyển sang `/exam/{id}`; trang làm bài gửi `recommendationId` trong
   `POST /practice-svc/attempts/submit` (field tùy chọn).
2. practice-svc: lưu bài xong thì gọi (fire-and-forget, lỗi mạng / 5xx thử lại 1 lần sau 5 s)
   `POST ai-svc /coach/internal/recommendations/{id}/completed`, header `x-internal-secret`,
   body `{ "user_id": "uuid", "attempt_id": "uuid" }`.
3. ai-svc: gợi ý phải thuộc đúng `user_id` (không thì `404`, sai secret `401`); ghi `completed_at`,
   `completed_attempt_id` cho lần nộp đầu (nộp lại không đổi) và set `was_accepted = true`. `204`.
Gợi ý đã làm xong luôn được tính là đã bấm theo, nên `completed ≤ accepted`.

## 3. `POST /explain-question` (nội bộ, content-svc → ai-svc): thêm field
```jsonc
// Request: thêm
{ "use_rag": true }            // mặc định true; false = LLM thuần (phục vụ E2)
// Response: thêm
{ "ai_explanation": "…", "model_used": "gemini-3.6-flash-rag",
  "sources": [ { "id": "uuid", "title": "Mệnh đề quan hệ who/whom" } ] }
```
content-svc nối `"\n\n**Nguồn tham chiếu:** …"` vào cuối `ai_explanation` trước khi cache (không thêm cột).
