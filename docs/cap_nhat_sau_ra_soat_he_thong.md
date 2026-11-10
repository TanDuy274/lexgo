# Cập nhật máy sau đợt rà soát hệ thống (09–10/11/2026)

Áp dụng khi kéo nhánh `chore/system-audit` (gồm cả RBAC theo quyền của `feat/rbac-permissions`) về `main`. Chi tiết thay đổi: SRS B.6, `docs/thiet_ke_db_schema_toeic_v4.md`.

## Những gì đổi trên DB

| Service | Thay đổi | Cách áp dụng |
|---|---|---|
| user-svc | `SeedPermissions` (bảng `permissions`, `role_permissions`, ma trận mặc định), `DropAiMaintainPermission` | migration TypeORM |
| content-svc | `QuestionAiChoiceExplanations` (cột `questions.ai_choice_explanations`), `DropUnusedVocabularyLinks` (bỏ bảng `question_vocabulary`, cột `vocabulary.embedding`) | migration TypeORM |
| practice-svc | `DropUnusedPathColumns` (bỏ `attempts.learning_path_task_id`, `learning_paths.ai_prompt_reference`) | migration TypeORM |
| analytics-svc, ai-svc | bỏ bảng `user_format_stats`, `ai_error_analyses`, `learning_roadmaps`, cột `user_skill_stats.insight` | SQL tay `scripts/dev/drop_unused_tables.sql` |

Migration có bước DROP → **luôn sao lưu trước**.

## Những gì đổi ở cấu hình

- `INTERNAL_SECRET`: code của mọi service **không còn giá trị mặc định**. Thiếu biến thì route nội bộ trả 401 và lời gọi nội bộ bị từ chối. Docker Compose dev vẫn truyền mặc định, nên chỉ ảnh hưởng khi chạy service ngoài Docker (`uvicorn`, `npm run start:dev`): phải đặt `INTERNAL_SECRET` giống `.env`.
- Route nội bộ sai / thiếu secret giờ đều trả **401** (trước đây `/explain-question`, `/translate-choices` của ai-svc trả 403).
- `LLM_PROVIDER` mặc định là `gemini` ở cả code lẫn compose (trước compose mặc định `openai`). `.env` tạo từ `env.example` đã có `LLM_PROVIDER=gemini` nên không đổi gì; kiểm tra bằng `grep LLM_PROVIDER .env`.
- ai-svc / ai-consumer (dev) nhận `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` từ `MINIO_ROOT_*`. ai-svc đọc được cả `MINIO_PUBLIC_URL` (tên chung với content-svc) lẫn tên cũ `MINIO_PUBLIC_BASE_URL`.
- Biến mới (tùy chọn) trong `env.example`: `VOCAB_REMINDER_ENABLED` (mặc định `true`). Gateway bỏ biến cũ `FE_URL`, chỉ dùng `APP_PUBLIC_URL`.

---

## A. Máy demo (VM Ubuntu, CD tự động)

`scripts/deploy/deploy.sh` đã tự chạy migration TypeORM của 3 service trước khi bật stack. Phần còn lại làm tay:

1. **Trước khi merge vào `main`**, sao lưu DB trên server:
   ```bash
   cd ~/toeic-ai-platform && mkdir -p backups
   docker exec toeic_postgres pg_dump -U toeic -d toeic_db -Fc > backups/truoc_ra_soat_$(date +%Y%m%d).dump
   ```
2. Kiểm tra `.env` trên server có `INTERNAL_SECRET` (prod compose đã bắt buộc) và `LLM_PROVIDER=gemini`.
3. Merge PR → CI xanh → job **Deploy** chạy. Xem log job: bước migration phải in tên 5 migration ở bảng trên.
4. Sau khi deploy xong, xóa bảng / cột Python không dùng:
   ```bash
   cd ~/toeic-ai-platform
   docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T postgres \
     sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < scripts/dev/drop_unused_tables.sql
   ```
5. Kiểm tra nhanh trên https://lexgo.phantanduy.io.vn:
   - Đăng nhập admin → **Hệ thống → Phân quyền** hiện ma trận vai trò–quyền. Phiên đăng nhập cũ (token chưa có claim `permissions`) tự làm mới sau 401, không cần đăng nhập lại.
   - Làm 1 bài → trang kết quả có thẻ "Từ vựng trong các câu bạn làm sai"; mở giải thích một câu sai (gọi ai-svc qua content-svc, kiểm secret nội bộ).
   - `/analytics` có thẻ Điểm mạnh.
   - Admin tạo / sửa 1 mục kho tri thức (content-svc gọi ai-svc `/rag/embed`).

Nếu lỗi: khôi phục bằng `pg_restore --clean` từ file ở bước 1 rồi chạy `service-roles.sh` (xem `docs/deploy_ubuntu.md`), revert commit trên `main`.

## B. Máy dev (A, B)

1. `git pull` trên `main`.
2. Sao lưu: `docker exec toeic_postgres pg_dump -U toeic -d toeic_db -Fc > backups/truoc_ra_soat.dump`
3. Dựng lại stack (compose đổi biến của ai-svc, ai-consumer, user-svc):
   ```bash
   docker compose up -d --build
   ```
4. Migration, chạy trong container để bảng thuộc đúng user DB:
   ```bash
   docker compose exec user-svc npm run migration:run
   docker compose exec content-svc npm run migration:run
   docker compose exec practice-svc npm run migration:run
   ```
5. SQL tay cho service Python:
   ```bash
   docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < scripts/dev/drop_unused_tables.sql
   ```
6. Khởi động lại worker sinh nội dung (nạp code mới): `docker compose restart ai-consumer`.
7. Kiểm tra entity khớp DB (mỗi service phải báo "No changes"):
   ```bash
   cd apps/content-svc && npx typeorm-ts-node-commonjs migration:generate -d data-source.ts --dr /tmp/x
   ```
   (làm tương tự ở `apps/user-svc`, `apps/practice-svc`; cần `.env.local` trỏ `localhost:5432`).
