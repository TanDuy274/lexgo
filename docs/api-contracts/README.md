# Hợp đồng API giữa A (Analytics & Practice) và B (Client & AI)

> **Trạng thái: BẢN NHÁP, chờ A duyệt.** Sau khi chốt thì đóng băng. Muốn thay đổi thì cả hai cùng đồng ý và **chỉ được thêm field**, không đổi tên, không xóa, không đổi kiểu.

| File | Bên cung cấp → bên dùng | Dùng cho |
|---|---|---|
| [analytics-v2.md](analytics-v2.md) | A → B | Trang "Năng lực của tôi", báo cáo sau bài, "Học gì tiếp", AI Coach tools |
| [targeted-practice.md](targeted-practice.md) | A → B | Nút "Luyện 10 câu", tool `create_targeted_practice` |
| [attempt-submitted-event.md](attempt-submitted-event.md) | A → B | Script seed persona publish đúng định dạng event |
| [coach-and-explain.md](coach-and-explain.md) | B (nội bộ) | AI Coach, RAG `use_rag` / `sources` |
| [adaptive-path.md](adaptive-path.md) | A ↔ B | **Giai đoạn hoàn thiện trước demo:** lộ trình thích ứng (C1–C9), `/me/strengths`, `/me/prediction/history`, event `exam_goal.created` thêm field |
| [ai-generation.md](ai-generation.md) | B ↔ A | Sinh nội dung AI: lô sinh, `/questions/batch` có kiểm tra chuẩn đề, kiểm trùng, duyệt câu kho đề |
| [completed-tests.md](completed-tests.md) | A → B | content-svc mở bộ từ vựng của đề đo khi học viên đã làm đề |
| [content-internal.md](content-internal.md) | content-svc → practice-svc, analytics-svc | Dữ liệu chấm bài, kho của câu, số câu kho luyện, tóm tắt từ vựng (thay cho đọc thẳng schema `content_svc`) |

## Quy ước chung
- JSON dùng **snake_case** cho analytics-svc (FastAPI) và **camelCase** cho các service NestJS, giữ đúng thói quen hiện tại của từng service.
- Phần trăm dùng số thực 0–100, làm tròn 1 chữ số. Thời gian dùng ISO 8601 UTC.
- `dimension_type`: `"part"` (id 1–7) hoặc `"grammar_topic"` (id = `content_svc.grammar_topics.id`).
- Lỗi: `401` thiếu/sai token · `404` không có dữ liệu · `422` sai tham số. Body lỗi: `{"detail": "..."}`.
