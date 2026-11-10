# TOEIC AI Platform

Nền tảng luyện thi TOEIC ứng dụng AI Agent & Learning Analytics — đồ án tốt nghiệp.

## Cấu trúc project

```
apps/
  web-client/        # Frontend học viên - Next.js + TypeScript + TailwindCSS
  web-admin/          # Frontend quản trị - Next.js + TypeScript + TailwindCSS
  api-gateway/       # API Gateway - NestJS
  user-svc/          # User & Auth - NestJS
  content-svc/       # Content/Question Bank - NestJS
  practice-svc/      # Practice/Attempt - NestJS
  analytics-svc/      # Learning Analytics - Python FastAPI
  ai-svc/            # AI Agent / RAG - Python FastAPI
infra/
  postgres/init.sql   # Tạo schema + extension pgvector khi Postgres khởi động lần đầu
  postgres/service-roles.sql  # Mỗi service một user DB, chỉ có quyền trên schema của mình
docs/                 # SRS, DDD, ERD, thiết kế DB schema
```

## Bắt đầu (dev local)

1. Clone repo, `cd toeic-ai-platform`
2. `cp env.example .env` rồi điền giá trị thật (đặc biệt `LLM_API_KEY`, `E2_API_KEY` cho LLM dự phòng)
3. `docker compose up -d --build`
4. Traefik dashboard: http://localhost:8080
5. RabbitMQ UI: http://localhost:15672
6. MinIO Console: http://localhost:9001

Mỗi service NestJS/FastAPI có `package.json`/`requirements.txt` RIÊNG — không dùng chung node_modules/venv giữa các service.

## Quản lý Database & Migrations (TypeORM)

Mỗi microservice quản lý một Schema độc lập trong cùng một Database PostgreSQL, và kết nối bằng **user DB riêng** (`user_svc`, `content_svc`, `practice_svc`, `analytics_svc`, `ai_svc`, mật khẩu `*_SVC_DB_PASSWORD` trong `.env`). User của service sở hữu schema của mình và không có quyền gì trên schema khác: query sang schema service khác báo `permission denied`. Dữ liệu của service khác lấy qua API nội bộ (vd. `docs/api-contracts/content-internal.md`) hoặc event. User quản trị `POSTGRES_USER` vẫn là superuser, dùng cho backup và script quản trị.

- Volume mới: `infra/postgres/service-roles.sql` tự chạy lúc Postgres khởi tạo.
- DB tạo từ trước khi có user riêng, **sau khi khôi phục dump** (dump mang chủ sở hữu cũ), hoặc sau khi đổi mật khẩu:
  ```bash
  docker compose exec postgres bash /opt/lexgo/service-roles.sh
  ```
  Git Bash trên Windows đổi `/opt/...` thành đường dẫn Windows: thêm `MSYS_NO_PATHCONV=1` trước lệnh (PowerShell không cần).

Các lệnh migration (user-svc, content-svc, practice-svc) chạy bên trong thư mục của từng service.

### 1. Reset Database (Khi DB bị lỗi / rác)
Nếu database bị lỗi trạng thái hoặc migration bị xung đột (ví dụ: lỗi "Enum already exists"), cách sạch nhất là xóa Schema đi tạo lại. Mở công cụ quản lý DB (DBeaver, TablePlus) và chạy:
```sql
DROP SCHEMA IF EXISTS user_svc CASCADE;
DROP SCHEMA IF EXISTS practice_svc CASCADE;
DROP SCHEMA IF EXISTS content_svc CASCADE;
```
Sau đó chạy `docker compose exec postgres bash /opt/lexgo/service-roles.sh`: script tạo lại schema còn thiếu và giao cho đúng user.
*(Lưu ý: Lệnh này xóa toàn bộ dữ liệu, chỉ dùng ở môi trường Dev).*

### 2. Chạy (Apply) Migrations
Sau khi Schema đã sẵn sàng (hoặc reset), lần lượt vào từng service để chạy migration tạo bảng:

```bash
# 1. Chạy migration cho user-svc
cd apps/user-svc
npm run migration:run

# 2. Chạy migration cho content-svc
cd ../content-svc
npm run migration:run

# 3. Chạy migration cho practice-svc
cd ../practice-svc
npm run migration:run
```

### 3. Tạo (Generate) Migrations mới khi đổi Entity
Khi bạn sửa code trong các file `*.entity.ts`, bạn cần sinh file migration mới:
```bash
# Bắt buộc phải cd vào đúng service cần tạo
cd apps/user-svc

# Sinh migration có tên mô tả (npm run migration:generate luôn ghi <timestamp>-init.ts)
npx typeorm-ts-node-commonjs migration:generate -d data-source.ts src/database/migrations/AddFooColumn
```
Entity khai báo đủ tên FK / index / CHECK của các migration viết tay, nên khi chưa đổi entity lệnh trên phải báo "No changes". Thử trước mà không ghi file: thêm `--dr` (dry run).

**Lưu ý quan trọng về file `data-source.ts`**: 
File `data-source.ts` ở thư mục gốc của mỗi service được dùng cho CLI của TypeORM. Hãy đảm bảo thuộc tính `schema: '...'` trong file này được cấu hình đúng với tên service (VD: `schema: 'practice_svc'`) để tránh việc bảng `migrations` bị tạo nhầm sang schema của service khác.

Cách gọn nhất là chạy migration trong container, khi đó CLI dùng sẵn user của service: `docker compose exec practice-svc npm run migration:run`. Chạy trên máy host thì CLI đọc `DATABASE_URL` trong `.env.local` của service (trỏ `localhost:5432`). Nên dùng user của chính service, vd. `postgresql://practice_svc:practice_svc_pass@localhost:5432/toeic_db`. Nếu chạy migration bằng user quản trị thì chạy lại `service-roles.sh` để bảng mới thuộc về user của service.

### 4. Dữ liệu chấm bài lưu kèm (practice-svc)
Lúc chấm, practice-svc lấy đáp án và dữ liệu câu hỏi từ content-svc (`POST /internal/grading`) rồi lưu kèm Part, kỹ năng, chủ đề, kho vào `attempt_answers`. Báo cáo bài làm và dashboard chỉ đọc bảng của practice-svc. Với dữ liệu cũ hoặc sau khi đổi cách quy đổi điểm (cần content-svc đang chạy):
```bash
docker compose exec practice-svc npm run backfill:answer-facts         # điền dữ liệu câu hỏi còn trống (-- --all: làm lại hết)
docker compose exec practice-svc npm run rescore:attempts              # xem điểm quy đổi sẽ đổi ra sao
docker compose exec practice-svc npm run rescore:attempts -- --apply   # ghi
```
Message `attempt.submitted` mà analytics-svc xử lý lỗi được giữ ở queue `attempt.submitted.failed`; xem / chạy lại: `docker compose exec analytics-svc python -m app.consumers.replay_failed [--apply]`.

### 5. Schema của service Python (analytics-svc, ai-svc)
Không có migration: lúc khởi động service gọi `create_all` (chỉ tạo bảng còn thiếu) và thêm các cột khai báo trong `ADDED_COLUMNS` (`app/core/database.py`). Bảng / cột đã bỏ khỏi model vẫn nằm lại trên DB cũ, xóa bằng SQL tay (chạy một lần trên mỗi máy, chạy lại không sao):
```bash
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < scripts/dev/drop_unused_tables.sql
```

## Cấu trúc dữ liệu Mock Test (Data Seeding)

Để tự động chèn dữ liệu đề thi vào Database và upload hình ảnh/âm thanh lên MinIO, project cung cấp sẵn script Seeder trong thư mục `apps/content-svc`. Đầu tiên, bạn cần chuẩn bị thư mục `data/` (đã được bỏ qua bằng `.gitignore`) nằm ở thư mục gốc của dự án với cấu trúc:

```text
data/
  ├── final_test_1.json      # File JSON chứa cấu trúc đề thi
  ├── final_test_2.json      # (Tùy chọn) Đề thi thứ 2
  └── media/
      ├── test_1/            # Thư mục chứa toàn bộ mp3, webp, jpg của test 1
      │   ├── 1.mp3
      │   └── 98-100.webp
      └── test_2/            # Media của test 2
```

### Cách viết cấu trúc file JSON (`final_test_1.json`)
File JSON cần tuân thủ cấu trúc phân cấp: `Test -> Parts -> Passages (nếu có) -> Questions -> Choices`.

```json
{
  "examCode": "TOEIC_LR",
  "testTitle": "Tên Đề Thi",
  "testType": "full_test",
  "parts": [
    {
      "partCode": "part_1",
      "questions": [
        {
          "questionNo": 1,
          "content": "Nội dung câu hỏi...",
          "audioUrl": "downloads/media/1.mp3",  // Lưu ý: Script sẽ tự tách lấy đúng tên file (1.mp3) để tìm trong thư mục media của bạn.
          "imageUrl": "downloads/media/1.webp",
          "explanation": "Giải thích đáp án...",
          "choices": [
            { "label": "A", "content": "Nội dung A", "isCorrect": true },
            { "label": "B", "content": "Nội dung B", "isCorrect": false }
          ]
        }
      ]
    },
    {
      "partCode": "part_3",
      "passages": [
        {
          "title": "Nội dung cuộc hội thoại...",
          "audioUrl": "downloads/media/31-33.mp3",
          "questions": [
             // Khai báo câu hỏi thuộc đoạn văn ở đây, cấu trúc giống part 1
          ]
        }
      ]
    }
  ]
}
```

### Chạy Script Seeder
Để đẩy dữ liệu vào Database Postgres và MinIO, hãy làm theo các bước sau trong terminal:

Script nạp **chuẩn hóa** dữ liệu về quy ước nội dung (`docs/chuan_de_toeic_lr.md` §4b): HTML → Markdown, chỗ trống Part 6 `{{1}}…{{4}}`, Part 7 tách văn bản, transcript `W:/M:`. Sau đó script tạo bộ đề chuẩn gồm 1 Full test, 7 đề luyện Part và 3 Mini test. Câu nạp vào được gắn nguồn `mock`.

```bash
# 1. Xóa dữ liệu người học cũ (lượt làm bài, analytics, lộ trình), vì các bảng này trỏ tới id câu cũ
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < scripts/dev/reset-learner-data.sql

cd apps/content-svc
# 2. Danh mục (idempotent) + audio dùng chung (intro Listening, directions Part 1–4 → bucket MinIO `media`)
npm run seed:taxonomy
npm run seed:media

# 3. Nạp các đề mẫu làm Full test kho đề (đề đo): mọi data/final_<id>.json + data/media/<id>/.
#    Nạp thêm, không xóa: đề đã nạp thì bỏ qua, giữ câu AI và dữ liệu người học. File nguồn thiếu
#    (không có id câu, đoạn không có văn bản / transcript tiếng Anh) thì bỏ qua kèm lý do.
#    KHÔNG tạo đề luyện / Mini từ câu đề mẫu (tránh lộ đề đo); đề luyện, Mini do admin sinh bằng AI.
npm run seed:content
# Chỉ một số file: npm run seed:content -- <json> [<mediaDir>] …
# Đề thiếu (data/final_test_1.json: không có văn bản Part 6/7, transcript Part 3/4): chỉ lấy Part 1–5,
# chia Mini đề đo nháp "Lexgo Mini 2" (kho đề) + đề luyện (kho luyện); transcript lấy từ mock-labels.json
npm run seed:partial
# Làm lại từ đầu (xóa ngân hàng + đề, giữ taxonomy, từ vựng, kho tri thức): thêm --reset (chạy bước 1 trước)

#    Nhãn (độ khó, chủ đề, dạng câu), giải thích và bản dịch còn thiếu được áp từ
#    src/database/seeds/mock-labels.json, nên máy nào nạp cũng ra cùng dữ liệu, không cần gọi LLM.
```

Chỉ khi thêm đề nguồn mới (câu chưa có trong file nhãn): điền nhãn, giải thích và bản dịch thiếu bằng LLM (gom nhiều câu mỗi lần gọi; key free giới hạn lượt/ngày theo model, hết lượt thì chạy lại hôm sau, script chỉ làm phần còn thiếu), rồi xuất lại file nhãn để commit:

```bash
docker compose exec ai-svc python scripts/fill_bank_labels.py [--model gemini-3.1-flash-lite]   # nhãn + giải thích
docker compose exec ai-svc python scripts/fill_translations.py --dry-run                        # đếm phần thiếu
docker compose exec ai-svc python scripts/fill_transcripts.py                                   # transcript bài nghe chỉ có audio (seed:partial)
docker compose exec ai-svc python scripts/fill_translations.py                                  # bản dịch
cd apps/content-svc && npm run seed:export-labels
```

`npm run seed:clean` xóa **toàn bộ** bucket MinIO và cả taxonomy. Chỉ dùng khi muốn làm lại từ con số 0.

### Đồng bộ nội dung giữa các máy
Câu AI, đề do admin ráp và bài nghe chép chỉ nằm trong DB của máy tạo ra chúng. Không chép đè DB của nhau; xuất / nhập phần đó (giữ nguyên UUID, khớp câu mẫu theo `source_ref`):

```bash
cd apps/content-svc
npm run bank:export                 # → data/bank/ (bank.json + media/), máy vừa sinh / sửa nội dung
npm run bank:import                 # máy kia: chưa có thì thêm, có rồi thì bỏ qua (chạy lại được)
npm run bank:import -- --dry-run    # xem trước
```
- Máy mới dựng bằng seed: `seed:taxonomy` → `seed:content` → `seed:partial` → `bank:import`.
- Bàn giao bằng `pg_dump` (dump không có file MinIO): máy gửi chạy `npm run bank:export -- --all-media`, máy nhận khôi phục dump, chạy `docker compose exec postgres bash /opt/lexgo/service-roles.sh` (giao lại bảng cho user của từng service), rồi `bank:import` để upload media còn thiếu.
- `data/` (gồm `data/bank/`) gitignore, chia sẻ ngoài git. Không sửa cùng một câu trên hai máy.
- Bản xuất có cả từ vựng kho chung (kèm audio Mỹ / Anh) và bộ từ hệ thống. Nhập: từ trùng `word|loại từ` với từ đã có thì dùng lại từ đó; bộ đã có chỉ được bổ sung từ còn thiếu, không đổi trạng thái (nháp / xuất bản); bộ của đề khớp đề theo id, không có thì theo tên đề.
- `bank:import` chỉ thêm, không gỡ, không đổi trạng thái đề / bộ đã có: sửa câu hay lưu trữ đề đã có thì mỗi máy tự làm. Trước khi nhập thật, chạy `--dry-run` và kiểm dòng "câu bổ sung vào đề đã có" phải bằng 0.

### Persona mô phỏng (dữ liệu demo analytics)
5 người học **mô phỏng**, email `*@sim.lexgo.local`, mật khẩu `Sim@123456`:
- Lan: yếu Part 5 / từ loại, tiến bộ nhanh;
- Minh: giỏi nhưng Part 7 chậm;
- Hùng: làm nhanh, hay đoán;
- An: chững lại;
- Mai: người mới, ít dữ liệu.

Mỗi người làm 2–8 bài trong 4 tuần gần nhất. Đáp án sinh theo mô hình 3PL, bài nộp qua API thật của practice-svc với ngày nộp lùi về quá khứ. Sau đó script gọi `/admin/recompute` của analytics-svc. Script chỉ dùng thư viện chuẩn Python và chạy trên máy host khi stack đang chạy:

```bash
python scripts/seed_personas/seed_personas.py --dry-run   # chỉ mô phỏng, in thống kê
python scripts/seed_personas/seed_personas.py             # tạo tài khoản + nộp bài + recompute
```

Persona đã có bài làm thì script bỏ qua. Muốn làm lại thì chạy `scripts/dev/reset-learner-data.sql` trước. θ_true và b_true (khóa theo id câu nguồn) được ghi ra `scripts/seed_personas/out/theta_true.json` để dùng cho E1.
