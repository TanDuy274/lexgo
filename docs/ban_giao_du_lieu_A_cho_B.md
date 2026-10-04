# Bàn giao dữ liệu A → B (03/10/2026)

Máy A đã hoàn thiện ngân hàng câu, đề đo và nghe chép. Tài liệu này để B nhận DB của A **mà không mất 108 câu AI đang có trên máy B**, rồi làm tiếp phần còn lại.

## 1. Đã chốt

| Việc | Chốt |
|---|---|
| Kho đề (đề đo) | **Lexgo Test 1, 2, 3** (Full test, 600 câu ETS) + **Lexgo Mini 2** (58 câu). **Không release Test 1.** |
| Lexgo Mini 1 | **Đã lưu trữ** (trùng 59 câu với Test 1). |
| Bài chẩn đoán lộ trình | Lexgo Mini 2 (Mini `mixed` xuất bản duy nhất, `path_planner` tự chọn). |
| Đề Đậu (`data/final_test_1.json`) | Part 6/7 không có văn bản tiếng Anh → bỏ. Part 1–5 (130 câu) chia: 41 câu vào Mini 2 (kho đề), 89 câu thành đề luyện "Luyện Part 1 · Mô tả tranh", "Part 2/3/4 · Bộ 2", "Part 5 · Bộ 6" (kho luyện). Transcript Part 3/4 chép từ audio bằng Gemini, đối chiếu với bản dịch gốc. |
| Mini 2 | P1–P5 từ đề Đậu + P6 2 nhóm, P7 3 nhóm **câu AI kho đề** (sinh bằng "AI lấp phần thiếu" trên máy A, A đã duyệt và xác nhận độ khó). |
| Nghe chép | Chỉ lấy đề luyện / câu kho luyện (không bao giờ hiện transcript đề đo). |
| Persona | B làm theo hướng đã thống nhất (hành vi giống thật, vẫn ghi rõ mô phỏng). Dữ liệu người học trên máy A **đã reset**. |

Hiện trạng DB máy A: 956 câu (226 câu AI), 21 đề xuất bản, 109 bài nghe chép; không câu nào thiếu độ khó, giải thích, bản dịch, transcript.

## 2. Nhận DB của A (làm đúng thứ tự)

**Bước 1 (máy B, TRƯỚC khi khôi phục):** giữ lại nội dung của B.
```bash
git pull                                    # code mới: bank:export / bank:import, seed:partial…
cd apps/content-svc && npm install
# Đổi tên Mini AI của B "Lexgo Mini 2" → "Lexgo Mini 3" trong web-admin (trùng tên Mini 2 của A)
npm run bank:export -- --out ../../data/bank-B   # 108 câu AI + đề của B + media
```

**Bước 2:** nhận từ A
- file `toeic_db_20261003_2031_ban_giao.dump` (hoặc bản mới hơn A gửi kèm);
- thư mục `data/` (gồm `data/bank/` xuất `--all-media`: audio / ảnh của mọi đề, khoảng 300 MB).

**Bước 3:** khôi phục dump của A rồi bù media
```bash
docker compose exec -T postgres pg_restore -U toeic -d toeic_db --clean --if-exists --no-owner < toeic_db_..._ban_giao.dump
cd apps/content-svc && npm run migration:run
npm run seed:taxonomy                       # dump tạo trước PR #74 → cập nhật tên loại announcement / notice
docker compose restart content-svc practice-svc user-svc analytics-svc ai-svc ai-consumer
npm run bank:import                         # data/bank của A: DB có sẵn → chỉ upload media còn thiếu
```

**Bước 4:** nhập lại nội dung của B
```bash
npm run bank:import -- ../../data/bank-B --dry-run   # xem trước
npm run bank:import -- ../../data/bank-B
```
Câu giữ nguyên UUID; mã hiển thị trùng (P5-0031…) thì được cấp mã mới. Câu mẫu trong đề của B khớp theo `source_ref` nên không bị nhân đôi.

Từ đây hai máy dùng chung id. Về sau: ai sinh / sửa nội dung thì `bank:export`, máy kia `bank:import` (xem README → "Đồng bộ nội dung giữa các máy"). Không khôi phục dump đè lên máy đang có nội dung chưa xuất.

## 3. Việc còn lại của B

1. Duyệt 59 câu AI kho đề (Mini 3) + 49 câu AI kho luyện P1–P4 (sau khi nhập ở bước 4). Mini 3 và Mini 2 không được dùng chung câu (tự lấp của B đã chặn).
2. Câu kho luyện mới vào đề luyện / xuất bản xong → chạy lại nghe chép:
   `docker compose exec ai-consumer python scripts/build_dictation.py`
3. ~~Persona~~ **A đã làm (04/10)**, xem mục 6.
4. Lỗi phát hiện ở `apps/ai-svc/app/consumers/job_consumer.py` (dòng ~340): đặt `job.status = "processing"` mà không kiểm tra lô đã bị huỷ → huỷ lô đang chờ trong hàng đợi không có tác dụng, lô vẫn chạy và ghi đè trạng thái. Đề xuất thêm `if job.status == "cancelled": return` trước dòng đó. (Máy A xử lý tạm bằng cách xoá tin đã huỷ trong RabbitMQ.)

## 4. A đã đụng vào vùng của B

Chỉ thêm, không đổi logic cũ (trừ mục cuối):
- `apps/ai-svc/scripts/`: `build_dictation.py`, `fill_translations.py`, `fill_transcripts.py` (file mới).
- `apps/content-svc/src/modules/questions/`: `question-translations.controller.ts`, `question-translations.service.ts`, `dto/apply-translations.dto.ts` (endpoint nội bộ bổ sung bản dịch / transcript, chỉ điền chỗ trống) + đăng ký trong `questions.module.ts`.
- `scripts/dev/reset-learner-data.sql`: thêm xoá `content_svc.dictation_progress` và xoá mềm đề sinh riêng cho học viên (`is_ai_generated`).

## 5. Lưu ý

- Hạn mức Gemini free (khoảng 20 lượt / ngày / model) gần hết ở máy A hôm 03/10. Các script bổ sung (`fill_*`, `build_dictation`) chạy lại được, chỉ làm phần còn thiếu.
- `npm run seed:content` không còn tạo đề luyện / Mini từ câu đề mẫu (tránh lộ đề đo); máy mới dựng bằng seed thì chạy thêm `seed:partial` và `bank:import`.
- Lexgo Test 3: nguồn đóng khung từng văn bản thay vì ngăn bằng `<hr>` và dùng `<h2>` làm tiêu đề, nên bản nạp cũ dồn bộ đôi/ba P7-0045…0049 thành 1 văn bản (lỗi chặn "Part 7 cần 2 bộ đôi + 3 bộ ba") và dính tiêu đề vào câu sau. Đã sửa seed. Máy đã nạp chỉ cần `git pull` rồi `cd apps/content-svc && npm run seed:content`: file đã nạp vẫn bỏ qua, nhưng bài đọc mẫu được dựng lại (log `🔧 Dựng lại văn bản cho 7 bài đọc`), giữ bản dịch; bài admin đã sửa chữ thì không đụng. Không cần `--reset`.

## 6. Cập nhật 04/10: persona + lỗi trùng câu

**Lỗi B báo** ("Luyện Part 5 · Hoàn thành câu · Bộ 3" có 2 câu nằm chung với đề khác): P5-0150 và P5-0032 cũng nằm trong **Mini Reading 2**. Gốc rộng hơn: `rebuild_practice_sets.py` (29/09) tự lấp Mini Reading 2 / Mini Listening 2 sau các đề luyện Part, mà autofill đề luyện được phép dùng lại câu (chọn câu ít đề dùng nhất), nên hai Mini này lấy lại toàn bộ câu của đề luyện Part.
- **Chốt (04/10 tối): lưu trữ Mini Reading 2 và Mini Listening 2 trên cả hai máy.** Không lượt làm bài / task lộ trình nào dùng hai đề này; Luyện Listening / Reading đã có đề luyện thay thế. Bản sửa tạm (`fix_mini_reading_2_p5.sql`, thay 15 câu Part 5 của Mini Reading 2) đã bỏ: 15 câu thay thế P5-0156…0173 nằm trong "Part 5 · Bộ 7" của B. Máy A đã đổi lại 15 câu cũ trước khi nhập dữ liệu của B, nên Mini Reading 2 hai máy giống nhau.
- Lưu ý chung: `bank:import` chỉ thêm câu vào đề đã có và không đổi trạng thái đề → sửa / lưu trữ đề đã có thì mỗi máy tự làm, đồng bộ bằng import không được.

**Persona** (`scripts/seed_personas/seed_personas.py`) đã viết lại theo mục 3 cũ: 5 người (Nguyễn Thị Lan, Trần Quang Minh, Lê Văn Hùng, Phạm Hoài An, Đỗ Ngọc Mai; email `*@sim.lexgo.local`, mật khẩu `Sim@123456`), 41 bài / 2.068 câu trả lời trong 4 tuần, giờ học theo giờ VN (tối / trưa / sáng sớm / khuya, có tuần nghỉ). Thi thử đầu Test 1, cuối Test 2 / 3; Mini 2 là bài chẩn đoán. Hùng nộp sớm 2 bài và bỏ học từ ngày 16; Mai mới vào, 23 câu. Không dùng Mini Nghe / Đọc 2 (trùng câu). Mục tiêu đặt cao hơn điểm hiện tại: Lan 750, Minh 900, Hùng 600, An 850, Mai 500, nên mỗi người có 1 lộ trình `active`. Script cập nhật luôn tên hiển thị và ngày tạo tài khoản của persona (user-svc chưa có API sửa hồ sơ).

Máy B, sau khi `git pull`:
```bash
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < scripts/dev/reset-learner-data.sql
python3 scripts/seed_personas/seed_personas.py
```
Persona đã có mục tiêu cũ thì lộ trình ghi "Đổi mục tiêu …"; muốn ghi "Lập lộ trình …" thì xoá `user_svc.user_exam_goals` của tài khoản `@sim.lexgo.local` trước khi chạy.

**Máy A đã nhận dữ liệu B (04/10 tối):** `data/bank-B-20261004` → `bank:import`: 172 câu, 7 đề (5 đề luyện mới, Lexgo Mini 3 nháp, Mini AI thử 1 lưu trữ), 36 bài nghe chép; `migration:run` 4 migration từ vựng; `fill_vocab_details.py` (102 từ) + `fill_vocab_audio.py` (103 file). Sau khi nhập: không câu nào nằm chung giữa các đề chưa lưu trữ, không đề nào sai kho. Backup trước khi nhập: `backups/toeic_db_20261004_2116_truoc_nhap_bank_B.dump`.
