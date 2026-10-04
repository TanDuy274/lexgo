# Đề học viên đã làm (practice-svc → content-svc)

Dùng để mở bộ từ vựng lấy từ đề đo cho học viên đã làm đề đó (chốt A–B 04/10/2026). Chặn ở content-svc, không chỉ ẩn ở giao diện.

## `GET /attempts/internal/user/{userId}/completed-tests?testIds=a,b,c`
- Gọi trong mạng docker: `http://practice-svc:3003` (content-svc đọc `PRACTICE_SVC_URL`). Header `x-internal-secret: <INTERNAL_SECRET>`; thiếu / sai → `401`.
- `userId` không phải UUID → `400`. Id trong `testIds` không phải UUID thì bị bỏ qua.
- Một lần gọi cho cả danh sách đề (màn danh sách bộ), không cần gọi từng đề.

```json
{ "completed": ["70604ea4-3856-4b04-9a5f-6c4ed9733563"] }
```
- `completed` ⊆ `testIds`: đề mà user có ít nhất một lượt `submitted`, **mọi mode / scope**, kể cả nộp sớm hay chỉ làm phần Listening của Full test (đã thấy đề). Không truyền `testIds` → `[]`.
- Admin xem trước đề không tạo lượt làm bài: content-svc tự cho admin / content_manager bỏ qua bước kiểm tra theo role.
- Gọi lỗi (timeout, 5xx) → content-svc coi như **chưa làm** (khoá bộ từ), không mở.
