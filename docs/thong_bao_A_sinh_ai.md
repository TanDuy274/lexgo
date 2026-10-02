# Gửi A: các thay đổi khi B làm lại "Sinh nội dung bằng AI"

> Cập nhật 02/10/2026 · B. Đặc tả: [phan_tich_sinh_bang_ai.md](phan_tich_sinh_bang_ai.md) · Hợp đồng API: [api-contracts/ai-generation.md](api-contracts/ai-generation.md).
> Đã xong **giai đoạn 1: câu lẻ (P5, P2, P1)**. Giai đoạn 2 (nhóm câu) và 3 (đề) chưa bắt đầu.

## 1. Pull về cần làm
1. **content-svc** có 2 migration mới (không tự chạy khi khởi động): `cd apps/content-svc && npm run migration:run`.
2. **`.env`** thêm (không bắt buộc, trống thì chỉ tắt tìm ảnh Unsplash):
   ```
   UNSPLASH_ACCESS_KEY=
   UNSPLASH_APP_NAME=lexgo
   ```
   rồi `docker compose up -d ai-svc ai-consumer` (`restart` không nạp lại `.env`).
3. **Build lại 3 service của A** vì có `.dockerignore` mới: `docker compose up -d --build -V user-svc practice-svc api-gateway`.
4. ai-svc tự thêm cột cho bảng `ai_generation_jobs` khi khởi động, không cần làm gì.

## 2. B đã sửa trong vùng của A
| Chỗ | Thay đổi | Vì sao |
|---|---|---|
| `apps/{user-svc,practice-svc,api-gateway}/.dockerignore` (mới, chép từ `content-svc`) | Không chép `node_modules`, `dist`, `.env*` vào image | Lỗi `user-svc` MODULE_NOT_FOUND sau khi kéo PR #70: `COPY . .` chép `node_modules` trên máy (còn `@nestjs/microservices` 11.2.5) đè lên bản `npm ci` trong image (11.2.1) |
| `env.example` | Thêm `UNSPLASH_ACCESS_KEY`, `UNSPLASH_APP_NAME` | Ảnh Part 1 lấy từ Unsplash. `docker-compose.yml` không đổi (ai-svc đã đọc `env_file: .env`) |
| `content-svc tests/tests.service.ts` | `_toPublicQuestionDto` thêm `imageCredit` (1 dòng) | Điều khoản Unsplash bắt hiện ghi công tác giả cùng ảnh khi học viên làm bài |
| `web-admin practice-pool.tsx` (Kho luyện tập) | Bỏ phần tự gọi `/generate/question` + lưu lô trong localStorage, thay bằng component chung: danh sách lô lấy từ server, form sinh P1 (tải ảnh hoặc tìm Unsplash) mở trong Sheet. Hộp xác nhận "Sinh bù tất cả" ghi số lượt AI ước tính. Bố cục và chỉ tiêu (`LOT_TARGET`) giữ nguyên | Một bộ sinh, một danh sách lô cho cả 2 kho; rời trang lô vẫn chạy |

## 3. Đổi API / hành vi (vùng của B, A chỉ cần biết)
**content-svc `questions`**
- Bảng `questions` thêm: `created_by`, `difficulty_confirmed_by`, `difficulty_confirmed_at`, `image_credit` (jsonb).
- `POST /questions/batch`:
  - **`pool` bắt buộc** (`exam` | `practice`), không còn mặc định `practice`;
  - nhận `questionTypeCode` / `passage.typeCode` (id loại khác nhau giữa các máy sau khi seed lại), `createdBy`, `embedding`, `imageCredit`, `passage.documents[]`;
  - mỗi câu lẻ hoặc cả nhóm là 1 đơn vị, chạy bộ kiểm tra chuẩn đề chung; đơn vị lỗi **bị loại**, response trả `rejected: [{ index, reasons[] }]`.
- Endpoint nội bộ mới (header `x-internal-secret`): `POST internal/similar`, `GET internal/without-embedding`, `PATCH internal/embeddings` (kiểm trùng bằng pgvector).
- `GET /questions` lọc thêm `sourceRef` (duyệt theo lô).
- `PATCH /questions/:id/review`: câu **AI thuộc kho đề** chỉ duyệt được khi gửi `difficultyConfirmed: true`. Độ khó AI gán là giá trị khởi đầu cho `b`, nên người duyệt phải chốt.

**ai-svc `/generate/*`**
- Chỉ `admin` / `content_manager` gọi được (học viên 403).
- `POST /generate/question` thêm `pool` (thiếu thì coi là `practice`), `source_page`, `test_id`, `question_format`, `rag_explanation` (mặc định bật).
- Mới: `GET /generate/jobs` (danh sách lô), `POST /job/{id}/refill` (sinh bù câu thiếu, lần hai trả 409), `GET /photos` (tìm ảnh Unsplash), `POST /embeddings/backfill`.
- Mỗi lô: kiểm từng câu, kiểm trùng với ngân hàng (cosine ≥ 0,92 loại, 0,85–0,92 gắn cờ cho người duyệt), giải thích qua RAG có nguồn, tự tạo embedding cho 20 câu cũ còn thiếu. Lỗi hiện câu đọc được, bản kỹ thuật lưu riêng.
- Câu mẫu đưa cho AI chỉ lấy câu soạn tay (`source=manual`), không lấy dữ liệu ETS mẫu.
- Part 1: AI nhận ảnh đã chuyển đen trắng, câu có từ chỉ màu bị loại.

**web-admin**
- Menu thêm nhóm **"Kho câu"**: Kho đề thi (mới), Kho luyện tập. Hai trang cũ `questions/generate-ai`, `passages/generate-ai` chuyển hướng về Kho đề thi.
- Ngân hàng: lọc theo lô, nút "Sinh bằng AI", "Trả lại" bắt nhập lý do, câu AI kho đề hiện "· chưa chốt" độ khó.

**web-client**
- Ảnh Part 1 hiện đen trắng như đề in, kèm dòng "Ảnh: tác giả / Unsplash".

## 4. Cần A quyết
**Lộ đề trong dữ liệu seed.** 7 đề luyện Part, Mini Listening / Reading 1 và Lexgo Mini 1 dùng lại đúng câu của Lexgo Test 1. Cả 200 câu đang ở kho đề, nên học viên luyện trước chính câu của đề đo năng lực. Seed 27/09 tạo trước khi có tách kho.

Đề xuất của B: coi câu ETS mẫu là "đề đã phát hành", chuyển sang kho luyện. Đề đo năng lực ráp sau từ câu AI kho đề đã duyệt (giai đoạn 3).

## 5. Việc sau (B báo trước khi đụng vào)
| Giai đoạn | Việc | Vùng của A bị đụng |
|---|---|---|
| 2. Nhóm câu | Khuôn P6 / P7 / P3 / P4, ảnh minh họa P3/P4 | Gần như không |
| 3. Đề | Tự lấp đề đo không lấy câu đã nằm trong đề đo khác đang publish; `GET /tests/exam-coverage`; `POST /tests/:id/release` (công bố đề cũ → câu sang kho luyện) | `tests.service.ts`, `test-autofill.ts` (**file A hay sửa**) |
| 3. Đề | `GET /admin/question-calibration` ở analytics-svc (cờ "chưa hiệu chỉnh") | analytics-svc: A làm, hoặc cho B làm |
