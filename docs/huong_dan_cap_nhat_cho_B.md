# Cập nhật cho B sau đợt rà soát của A (04–05/10)

> A đã rà toàn hệ thống và sửa một loạt lỗi, trong đó có một số chỗ thuộc vùng code của B. File này gồm 4 phần:
> **(1)** việc B phải làm trên máy mình để chạy được code mới,
> **(2)** các thay đổi trong vùng code của B (nhờ B review),
> **(3)** quy ước mới khi viết code / script,
> **(4)** các việc còn mở cần B quyết hoặc làm tiếp.

---

## 1. Cập nhật máy của B (làm theo đúng thứ tự)

Stack đang chạy và DB có dữ liệu thì cần chạy đủ các bước; máy dựng mới từ volume trống thì chỉ cần bước 1, 2 và 4.

1. **Kéo code mới:** `git pull` trên `main` (sau khi PR của A được merge).
2. **`.env`:** không bắt buộc thêm gì, các biến mới đều có giá trị mặc định cho dev. Nên kiểm tra:
   - `E2_API_KEY` (key Groq) đã có chưa: giờ đây là provider LLM dự phòng cho **mọi** tính năng AI, không chỉ Coach.
   - Muốn đặt mật khẩu riêng cho user DB của từng service thì thêm `USER_SVC_DB_PASSWORD`, `CONTENT_SVC_DB_PASSWORD`, `PRACTICE_SVC_DB_PASSWORD`, `ANALYTICS_SVC_DB_PASSWORD`, `AI_SVC_DB_PASSWORD` (chỉ chữ + số), xem `env.example`.
3. **Sao lưu DB** trước khi đổi gì:
   ```bash
   mkdir -p backups   # thư mục đã gitignore
   docker exec toeic_postgres pg_dump -U toeic -d toeic_db -Fc > backups/truoc_cap_nhat.dump
   ```
4. **Dựng lại stack:**
   ```bash
   docker compose up -d postgres                                  # nhận mount + biến mới
   docker compose exec postgres bash /opt/lexgo/service-roles.sh  # tạo user DB riêng cho từng service
   docker compose up -d --build                                   # ai-svc cần build lại (thêm thư viện redis)
   ```
   Lệnh thứ hai in ra bảng 5 schema, cột `tables_not_owned_by_service` phải bằng 0 hết.
5. **Migration của practice-svc** (thêm cột vào `attempt_answers`). Chạy trong container để bảng thuộc đúng user:
   ```bash
   docker compose exec practice-svc npm run migration:run
   ```
6. **Điền dữ liệu cho bài làm cũ và tính lại điểm** (cần content-svc đang chạy):
   ```bash
   docker compose exec practice-svc npm run backfill:answer-facts
   docker compose exec practice-svc npm run rescore:attempts            # xem trước
   docker compose exec practice-svc npm run rescore:attempts -- --apply # ghi
   ```
7. **Kiểm tra nhanh:**
   - Đăng nhập một persona, mở Dashboard, Journey, Lịch sử, trang kết quả một bài: không lỗi.
   - Làm và nộp một bài luyện ngắn.
   - Hỏi AI Coach một câu.
   - Xem log, không có `permission denied`: `docker compose logs --since 10m | grep -i "permission denied"`.

**Từ giờ về sau:** mỗi lần **khôi phục dump** (của mình hay của A), hoặc chạy migration bằng user `toeic` từ máy host, thì chạy lại:
```bash
docker compose exec postgres bash /opt/lexgo/service-roles.sh
```
Không chạy lại thì service báo `permission denied`, vì dump mang chủ sở hữu cũ là `toeic`.

---

## 2. Thay đổi trong vùng code của B (nhờ B review)

| File | Thay đổi | Lý do |
|---|---|---|
| `apps/web-admin/app/login/page.tsx` | Trang login chỉ tự chuyển vào dashboard khi phiên refresh được có role admin / content_manager | Admin và client dùng chung cookie (cùng host): trước đây có phiên học viên thì trang login admin vẫn đẩy vào dashboard rồi bị đá ra lại |
| `apps/web-client/app/exam/[examId]/page.tsx` | Nộp lỗi thì ở lại trang, hiện thông báo, bấm Nộp bài lại được. Bài làm lưu nháp trên máy (localStorage, theo tài khoản + đề + mode + scope), F5 thì khôi phục. Cảnh báo trước khi đóng tab khi đang thi. Hết giờ chỉ tự nộp 1 lần | Trước đây nộp lỗi thì chuyển sang `/analytics` và mất cả bài 2 tiếng |
| `apps/web-client/components/practice/HistorySheet.tsx` | Bài không có điểm tổng thì hiện "x/y câu"; làm 1 kỹ năng thì nhãn "Điểm Nghe" / "Điểm Đọc" | practice-svc chỉ ghi điểm tổng khi bài có cả Nghe lẫn Đọc |
| `apps/ai-svc/app/routers/coach.py` | Lượt chạy Coach (`/coach/runs`) lưu ở Redis (TTL 10 phút) thay vì bộ nhớ tiến trình. Coach đọc thêm `LLM_PRIMARY` | Scale hay restart ai-svc trước đây làm lượt hỏi báo 404 |
| `apps/ai-svc/app/core/llm_client.py`, `config.py` | Gemini hết lượt / quá tải (hoặc thử quá `LLM_BUDGET` = 20 giây) thì gọi provider dự phòng (Groq, `COACH_FALLBACK_*` / `E2_API_KEY`). Sau một lần lỗi thì đi thẳng dự phòng trong 5 phút. Yêu cầu có ảnh (Part 1) không dự phòng | Gemini free hết 20 lượt/ngày/model, Coach từng mất 54 giây, các tính năng AI khác lỗi hẳn |
| `apps/ai-svc/requirements.txt` | Thêm `redis==5.0.8` | Cho Coach run |

**Công tắc cho hôm demo:** đặt `LLM_PRIMARY=fallback` trong `.env`, rồi `docker compose up -d ai-svc ai-consumer` (không dùng `restart`, vì `restart` không đọc lại `.env`). Coach và AI giải thích sẽ trả lời trong vài giây. Nên đọc thử vài câu trả lời tiếng Việt của Groq trước.

---

## 3. Quy ước mới khi viết code / script

1. **Không viết SQL sang schema của service khác.** Mỗi service giờ có user DB riêng (`infra/postgres/service-roles.sql`), query chéo schema báo `permission denied`. Cần dữ liệu của service khác thì:
   - dùng API nội bộ có sẵn: dữ liệu câu hỏi ở [`docs/api-contracts/content-internal.md`](api-contracts/content-internal.md), `POST /internal/grading`, `POST /internal/questions/pools`, `GET /internal/questions/practice-pool-counts`, `GET /vocabulary/internal/users/{id}/summary`;
   - hoặc thêm endpoint `internal/...` ở service sở hữu dữ liệu, có guard `x-internal-secret`.

   Script quản trị chạy bằng `psql -U toeic` (như `seed_personas.py`, `reset-learner-data.sql`) vẫn chạy như cũ.
2. **`GET /content-svc/questions` và `/questions/:id`** chỉ còn cho admin / content_manager hoặc gọi nội bộ có `x-internal-secret`. Ẩn danh và học viên bị 403 (trước đây ai cũng liệt kê được cả kho đề đo). Script của B gọi 2 route này thì phải gửi secret; các script `fill_*` đang dùng route `internal/...` nên không bị ảnh hưởng.
3. **`/api/user-svc/auth/*` bị chặn ở gateway.** Đăng nhập / đăng ký / refresh dùng `/api/auth/*`. Route `google-login` của user-svc bắt buộc secret (trước đây gọi qua gateway là đăng nhập được thành bất kỳ email nào, kể cả admin).
4. **Access token hết hạn sau 15 phút** (trước đây không có hạn). Web tự refresh. Script chạy lâu mà chỉ đăng nhập 1 lần thì phải đăng nhập lại hoặc gọi `/api/auth/refresh`.
5. **Nộp bài cần content-svc đang chạy:** practice-svc lấy dữ liệu chấm từ content-svc **trước** khi lưu; content-svc không trả lời thì trả 503 và chưa lưu gì (trang làm đề giữ bài để nộp lại).
6. **Event `attempt.submitted`** có thêm field `pool` cho từng câu ([hợp đồng](api-contracts/attempt-submitted-event.md)). Script seed persona không cần đổi: thiếu `pool` thì analytics tự hỏi content-svc. Message analytics xử lý lỗi nằm ở queue `attempt.submitted.failed`, xem / chạy lại: `docker compose exec analytics-svc python -m app.consumers.replay_failed [--apply]`.
7. **Điểm quy đổi của Mini / làm theo phần** giờ tính theo số câu của đề trong phạm vi bài (Mini 23/31 câu nghe tính như 74/100), không còn tra như đề 100 câu. Ví dụ bài chẩn đoán của Lan đổi từ 190 thành 650. Bài chỉ có 1 kỹ năng thì không có điểm tổng.

---

## 4. Việc còn mở trong vùng của B

| Việc | Ghi chú |
|---|---|
| **Quyết:** có giữ chế độ "luyện tập" cho Full test (đề đo) không? | Ở chế độ này đáp án hiện ngay sau khi chọn, nên học viên luôn xem được đáp án đề đo. A chưa khoá `answer-key` vì khoá thì hỏng tính năng này mà vẫn không chặn được. Muốn đề đo không lộ thì bỏ chế độ luyện cho Full test ở `StartTestDialog`. |
| (Tùy chọn) Tách phiên đăng nhập admin / client | Hiện dùng chung cookie vì cùng host. Cách tách: gateway set cookie riêng khi `portal=admin` và đọc theo header `x-admin-request`, web-admin đọc cookie mới. Demo có thể dùng cửa sổ ẩn danh. |
| (Tùy chọn) Nhãn điểm Mini trên Journey | Journey hiện "X điểm" cho bài thi `scope=full`, kể cả Mini. Điểm Mini là ước lượng từ khoảng 58 câu, có thể ghi "ước tính". |
| (Tùy chọn) Coach khi ai-svc restart giữa lượt | Lượt đang chạy nằm ở trạng thái `running` tới khi hết hạn, trang Coach báo quá thời gian sau 3 phút. Có thể rút ngắn thời gian chờ hoặc hiện thông báo dễ hiểu hơn. |
