# ai-svc: AI Coach & RAG giải thích (B, nội bộ)

## 1. Một lượt Coach: `POST /api/ai-svc/coach/runs` + `GET /api/ai-svc/coach/runs/{id}` (JWT)
Trang Coach dùng dạng **run** để hiện từng bước Coach đang làm (gateway đệm cả response nên không stream được):
`POST /runs` trả `202 { id, status: "running" }`, client thăm dò `GET /runs/{id}` (~0,8 s/lần) tới khi
`status = "done"`. Run giữ trong bộ nhớ ai-svc 10 phút, chỉ chủ run đọc được.
`POST /api/ai-svc/coach/chat` nhận cùng request và trả thẳng `ChatResponse` (bộ đánh giá E3, client không cần hiện bước).

```jsonc
// Request: gửi toàn bộ hội thoại (server không lưu phiên)
{ "messages": [ { "role": "user", "content": "Hôm nay tôi nên học gì?" } ],
  "context": {
    "target_score": 750, "target_date": "2026-12-01",
    "attempt_id": "uuid",             // hỏi về một bài (nút "Hỏi Coach về bài này" ở trang kết quả)
    "last_seen": "2026-09-25T10:00:00Z" // bản tin: lần mở Coach trước
  },
  "fresh": false,  // nút "Hỏi lại": bỏ qua cache
  "brief": false } // true = bản tin hôm nay (messages được để trống)

// GET /runs/{id}
{ "id": "…", "status": "running" | "done",
  "steps": [ // tool_trace tới thời điểm hiện tại; bước đang chạy có running = true
    { "tool": "get_learning_path", "args": {}, "ok": true, "duration_ms": 420,
      "summary": "nhiệm vụ: Từ loại, đang 37%", "running": false },
    { "tool": "get_recent_mistakes", "args": { "topic_id": 2 }, "ok": false, "duration_ms": 0,
      "summary": "", "running": true } ],
  "result": null } // ChatResponse khi xong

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
- Chuỗi suy luận nhiều bước: tối đa **4 vòng tool** + 1 vòng trả lời; vòng 1 bắt buộc gọi tool, vòng cuối không gửi tool.
- `actions.type`: `open_practice` (bài Coach vừa tạo), `open_link` (nhiệm vụ lộ trình / gợi ý / chủ đề yếu của bài),
  `path_updated` (vừa lập lại lộ trình). `meta` dùng để vẽ thẻ.
- Gemini lỗi / hết lượt → chạy lại cả lượt bằng provider dự phòng (Groq `COACH_FALLBACK_*`, bỏ qua Gemini 5 phút);
  cả hai lỗi → `fallback: true`, `reply` dựng từ số liệu đã lấy (báo cáo bài / lỗi / điểm / nhiệm vụ lộ trình / next-actions).
- Mọi action (trừ `path_updated`) có `recommendation_id`: một dòng `ai_svc.recommendation_logs` kèm `source`
  (`coach_created` | `path_task` | `next_action` | `attempt_weak`), `dimension_type`, `dimension_id`.
- (thêm 05/10) `href` mở bài làm (`/exam/…`, `/practice/targeted?…`) có thêm `rec=<recommendation_id>`; link khác
  (vd. `/journey`) thì không.

**Tools** (gọi bằng bearer token của người dùng):

| Tool | Tham số | Gọi tới |
|---|---|---|
| `get_learning_path` | – | practice-svc `GET /learning-paths/current` (+ `x-user-id`) |
| `update_learning_path` | – | `path_planner.build_and_save_plan` (reason `manual`, chung giới hạn 60 s với C6) |
| `get_skill_mastery` | – | `GET /me/mastery` |
| `get_error_profile` | `days?` | `GET /me/error-profile` |
| `get_next_actions` | – | `GET /me/next-actions` |
| `get_score_prediction` | – | `GET /me/prediction` |
| `get_recent_attempts` | `limit?` | practice-svc `GET /attempts` |
| `get_recent_mistakes` | `part?`, `topic_id?`, `limit?` | practice-svc + content-svc `for-tagging` + `/me/attempts/{id}/report` |
| `get_attempt_report` | – (bài trong `context.attempt_id`, không có thì bài gần nhất) | `GET /me/attempts/{id}/report` |
| `search_study_tips` | `query`, `part?` | content-svc `internal/knowledge-base/search` |
| `create_targeted_practice` | `topic_type`, `topic_id`, `topic_name`, `difficulty?`, `n?` | content-svc `generate-targeted` |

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
