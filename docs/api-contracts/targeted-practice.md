# content-svc: tạo bài luyện mục tiêu (A → B)

> **BẢN NHÁP, chờ A duyệt.** Chỉ **thêm** field vào endpoint hiện có (`tests.controller.ts:115`), không đổi field cũ.

`POST /api/content-svc/tests/generate-targeted` (JWT)

```jsonc
// Request
{
  "topicId": 12,                 // hiện có
  "topicType": "grammar",        // hiện có: grammar | vocab | part
  "topicName": "Mệnh đề quan hệ",// hiện có
  "limit": 10,                   // hiện có, mặc định 20
  "difficulty": "easy",          // MỚI, tùy chọn: easy | medium | hard
  "excludeQuestionIds": ["uuid"] // MỚI, tùy chọn: bỏ qua câu vừa làm
}
// Response (giữ nguyên dạng hiện tại)
{ "testId": "uuid" }
```

**Hành vi mới:**
- **Kho luyện** = câu `questions.pool = 'practice'` đã duyệt. Mỗi câu thuộc đúng một kho: `exam` dùng cho đề đo năng lực (Full test + Mini test `mixed` do admin soạn, trang Thi thử, `mode=exam`, dùng cho chẩn đoán + dự đoán điểm), `practice` dùng cho đề luyện và bài luyện điểm yếu. Đề đo không bị lộ qua bài luyện. Quy tắc nằm ở `content-svc/src/modules/tests/question-pool.ts`; `available_question_count` ở analytics-svc (next-actions) đếm cùng kho này.
- **Khi admin soạn đề:** đề đo chỉ nhận câu `exam`, đề luyện chỉ nhận câu `practice` (thêm sai kho → `400`, builder / publish-check chặn publish; bảng chọn câu `GET /questions?excludeTestId=` tự lọc đúng kho). Câu AI sinh ra mặc định `practice`, câu soạn tay / dữ liệu mẫu mặc định `exam`.
- **Đổi kho** `PATCH /questions/pool {questionIds, pool}` (admin, content_manager; câu trong nhóm thì cả nhóm đổi cùng): sang `practice` khi câu không còn trong đề đo chưa lưu trữ; sang `exam` khi câu chưa từng nằm trong đề luyện (học viên có thể đã thấy).
- **Nhóm câu** (P3, P4, P6, P7) lấy trọn nhóm, giữ thứ tự, không vượt `limit` (vd. `limit = 10` với P3 → 9 câu = 3 hội thoại). Nhóm chỉ được lấy khi mọi câu của nhóm đã duyệt. Có câu trong `excludeQuestionIds` thì bỏ cả nhóm.
- `topicType = grammar` chỉ lấy câu lẻ (Part 5): một chỗ trống Part 6 kéo theo cả đoạn văn với các câu chủ đề khác.
- Có `difficulty`: ưu tiên câu đúng độ khó. Thiếu thì bù độ khó lân cận (easy ↔ medium ↔ hard).
- `tests.difficulty` = `difficulty` được yêu cầu (hiện luôn là `medium`).
- Không đủ câu (kể cả sau khi bù): trả những câu có. `0` câu thì `404 {"message": "Chưa có câu hỏi cho chủ đề này"}`.
- Không truyền field mới thì chạy y như cũ, nên frontend gọi trước khi A làm xong vẫn không vỡ.

Frontend mở bài: `/exam/{testId}?mode=practice&scope=targeted`.
