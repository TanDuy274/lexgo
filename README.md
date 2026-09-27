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
docs/                 # SRS, DDD, ERD, thiết kế DB schema
```

## Bắt đầu (dev local)

1. Clone repo, `cd toeic-ai-platform`
2. `cp .env.example .env` rồi điền giá trị thật (đặc biệt `LLM_API_KEY`)
3. `docker compose up -d --build`
4. Traefik dashboard: http://localhost:8080
5. RabbitMQ UI: http://localhost:15672
6. MinIO Console: http://localhost:9001

Mỗi service NestJS/FastAPI có `package.json`/`requirements.txt` RIÊNG — không dùng chung node_modules/venv giữa các service.

## Quản lý Database & Migrations (TypeORM)

Mỗi microservice (`user-svc`, `content-svc`, `practice-svc`) quản lý một Schema độc lập trong cùng một Database PostgreSQL. Bạn phải thực thi các lệnh migration bên trong thư mục của từng service.

### 1. Reset Database (Khi DB bị lỗi / rác)
Nếu database bị lỗi trạng thái hoặc migration bị xung đột (ví dụ: lỗi "Enum already exists"), cách sạch nhất là xóa Schema đi tạo lại. Mở công cụ quản lý DB (DBeaver, TablePlus) và chạy:
```sql
DROP SCHEMA IF EXISTS user_svc CASCADE;
DROP SCHEMA IF EXISTS practice_svc CASCADE;
DROP SCHEMA IF EXISTS content_svc CASCADE;

CREATE SCHEMA user_svc;
CREATE SCHEMA practice_svc;
CREATE SCHEMA content_svc;
```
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

# Sinh ra file migration mới (thay 'update_xxx' bằng tên mô tả thay đổi)
npm run migration:generate -- -n update_xxx
```

**Lưu ý quan trọng về file `data-source.ts`**: 
File `data-source.ts` ở thư mục gốc của mỗi service được dùng cho CLI của TypeORM. Hãy đảm bảo thuộc tính `schema: '...'` trong file này được cấu hình đúng với tên service (VD: `schema: 'practice_svc'`) để tránh việc bảng `migrations` bị tạo nhầm sang schema của service khác.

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

# 3. Nạp lại ngân hàng + bộ đề. Mặc định đọc data/final_b7f26702-….json + data/media/b7f26702-…
#    --reset: xóa ngân hàng câu hỏi và đề cũ (giữ taxonomy, từ vựng, kho tri thức)
npm run seed:content -- --reset
# Bộ đề khác: npm run seed:content -- --reset <json> <mediaDir>

#    Nhãn (độ khó, chủ đề, dạng câu) + giải thích còn thiếu được áp từ src/database/seeds/mock-labels.json,
#    nên máy nào nạp cũng ra cùng dữ liệu, không cần gọi LLM.
```

Chỉ khi cần gắn lại nhãn (ví dụ đổi bộ đề nguồn): điền nhãn thiếu bằng LLM (gom nhiều câu mỗi lần gọi, khoảng 13 lần cho 200 câu; key free giới hạn lượt/ngày theo model), rồi xuất lại file nhãn để commit:

```bash
docker compose exec ai-svc python scripts/fill_bank_labels.py --dry-run --limit 10   # xem thử
docker compose exec ai-svc python scripts/fill_bank_labels.py [--model gemini-3.1-flash-lite]
cd apps/content-svc && npm run seed:export-labels
```

`npm run seed:clean` xóa **toàn bộ** bucket MinIO và cả taxonomy. Chỉ dùng khi muốn làm lại từ con số 0.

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
