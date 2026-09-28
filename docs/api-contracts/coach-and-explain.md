# ai-svc: AI Coach & RAG giải thích (B, nội bộ)

## 1. `POST /api/ai-svc/coach/chat` (JWT)
```jsonc
// Request: gửi toàn bộ hội thoại (server không lưu phiên)
{ "messages": [
    { "role": "user", "content": "Hôm nay tôi nên học gì?" }
] }

// Response
{
  "reply": "Bạn nên ưu tiên **Mệnh đề quan hệ**: đúng 38% trên 24 câu và sai lặp lại 4 lần gần đây…",
  "tool_trace": [
    { "tool": "get_next_actions", "args": {}, "ok": true, "duration_ms": 120 },
    { "tool": "create_targeted_practice",
      "args": { "topic_type": "grammar", "topic_id": 12, "difficulty": "easy", "n": 10 },
      "ok": true, "duration_ms": 340 }
  ],
  "actions": [
    { "type": "open_practice", "test_id": "uuid", "label": "Luyện 10 câu Mệnh đề quan hệ",
      "href": "/exam/uuid?mode=practice&scope=targeted", "recommendation_id": "uuid" }
  ],
  "fallback": false
}
```
- Tối đa **4 vòng** tool-calling. Quá số vòng thì trả lời với dữ liệu đã có.
- LLM lỗi/timeout: `fallback: true`, `reply` sinh bằng template từ `/me/next-actions`.
- Mỗi action có `recommendation_id` (dòng trong `ai_svc.recommendation_logs`).

**Tools** (gọi analytics-svc bằng bearer token của người dùng):

| Tool | Tham số | Gọi tới |
|---|---|---|
| `get_skill_mastery` | – | `GET /me/mastery` |
| `get_error_profile` | `days?` | `GET /me/error-profile` |
| `get_next_actions` | – | `GET /me/next-actions` |
| `get_score_prediction` | – | `GET /me/prediction` |
| `create_targeted_practice` | `topic_type`, `topic_id`, `topic_name`, `difficulty?`, `n?` | content-svc `generate-targeted` |

## 2. `POST /api/ai-svc/coach/recommendations/{id}/accept` (JWT)
Người học bấm mở bài luyện, set `was_accepted = true`. Response `204`.

## 3. `POST /explain-question` (nội bộ, content-svc → ai-svc): thêm field
```jsonc
// Request: thêm
{ "use_rag": true }            // mặc định true; false = LLM thuần (phục vụ E2)
// Response: thêm
{ "ai_explanation": "…", "model_used": "gemini-3.6-flash-rag",
  "sources": [ { "id": "uuid", "title": "Mệnh đề quan hệ who/whom" } ] }
```
content-svc nối `"\n\n**Nguồn tham chiếu:** …"` vào cuối `ai_explanation` trước khi cache (không thêm cột).
