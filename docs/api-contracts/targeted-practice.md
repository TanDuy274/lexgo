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
- Có `difficulty`: ưu tiên câu đúng độ khó. Thiếu thì bù độ khó lân cận (easy ↔ medium ↔ hard).
- `tests.difficulty` = `difficulty` được yêu cầu (hiện luôn là `medium`).
- Không đủ câu (kể cả sau khi bù): trả những câu có. `0` câu thì `404 {"message": "Chưa có câu hỏi cho chủ đề này"}`.
- Không truyền field mới thì chạy y như cũ, nên frontend gọi trước khi A làm xong vẫn không vỡ.

Frontend mở bài: `/exam/{testId}?mode=practice&scope=targeted`.
