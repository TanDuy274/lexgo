# Chuẩn đề TOEIC Listening & Reading của Lexgo

> 27/09/2026. **Chuẩn dùng chung cho soạn đề, AI sinh đề, import đề và bộ kiểm tra publish.**
> Gốc: file `toeic-lr-structure.md` do người dùng cung cấp. Đã kiểm chứng lại (§1), chỉnh sửa, và ánh xạ sang mô hình dữ liệu của Lexgo (§4).
> Chỉ dùng **định dạng** đề (số Part, số câu, loại câu, thời lượng), vì đây là thông tin công khai. Không dùng nội dung đề ETS.

## 1. Kiểm chứng file gốc

| Nội dung | Đánh giá | Ghi chú |
|---|---|---|
| 200 câu, 120 phút; Nghe ~45 phút (1–100), Đọc 75 phút (101–200) | ✅ Đúng | |
| Điểm 5–495 mỗi kỹ năng, tổng 10–990, không trừ điểm câu sai | ✅ Đúng | |
| Part 1: 6 câu, 4 câu mô tả không in; Part 2: 25 câu, 3 đáp án | ✅ Đúng | |
| Part 3: 13 hội thoại × 3; hội thoại 3 người ~1–2; câu hàm ý ~2–3; 3 hội thoại cuối có graphic, mỗi hội thoại 1 câu | ✅ Đúng (phân bổ "thường gặp") | |
| Part 4: 10 bài nói × 3; 2 bài cuối có graphic | ✅ Đúng | |
| Part 6: 4 đoạn × 4 câu, mỗi đoạn đúng 1 câu chèn cả câu | ✅ Đúng | |
| Part 7 đơn: 29 câu / 10 bài, thường 4×2 + 3×3 + 3×4 | ✅ Đúng, nhưng có xê dịch | Dữ liệu mock hiện có chia 2,3,2,2,2,3,3,4,4,4, tổng vẫn là 29 câu / 10 bài. **Chỉ ràng buộc tổng**, không ràng buộc thứ tự chia |
| Part 7 nhiều bài: 176–185 đôi (2 bộ), 186–200 ba (3 bộ), mỗi bộ 5 câu | ✅ Đúng | |
| Khoảng lặng sau câu hỏi Part 3/4 ~8 giây | ✅ Đúng, **nhưng thiếu**: | Đo audio thật: câu có graphic ~12 giây; câu Part 1/2 ~5 giây (`pham_vi_admin.md` Phụ lục A) |
| Bảng quy đổi điểm của đề thật không công khai | ✅ Đúng | ETS quy đổi theo từng đề (equating) |
| "Bảng trong sách ETS lệch khoảng ±50" | ⚠️ Chưa kiểm chứng được | Không đưa con số này vào báo cáo; chỉ ghi "bảng quy đổi mang tính ước lượng" |
| "Format từ 2019" | ⚠️ Cần nói rõ | Định dạng mới ETS áp dụng từ 2016 (Nhật, Hàn), ở Việt Nam từ 06/2019 |
| Đề trước 2019 "không có graphic, hàm ý, 3 người, chèn câu, text chain" | ⚠️ Đúng nhưng thiếu | Đề cũ còn **khác số câu mỗi Part**: P1 10, P2 30, P3 30, P4 30, P5 40, P6 12, P7 48. Lexgo **chỉ hỗ trợ định dạng mới** |
| Mô hình có `Question.number`, `QuestionGroup.question_range` | ❌ Không hợp với Lexgo | Lexgo là ngân hàng dùng lại câu cho nhiều đề, nên số câu là **vị trí trong đề**, không lưu trong câu (§4) |
| `audio_url` toàn phần + `audio_start/audio_end` để cắt | ❌ Không dùng | Đã chốt không cắt audio (`pham_vi_admin.md` §9) |

## 2. Khung Full test (định dạng mới)

| Part | Số câu | Đơn vị | Đáp án | Bắt buộc | Thường gặp (cảnh báo, không chặn) |
|---|---|---|---|---|---|
| 1 | 6 | câu lẻ | 4 | ảnh + audio | có ảnh không người |
| 2 | 25 | câu lẻ | **3** | audio | |
| 3 | 39 | 13 nhóm × 3 | 4 | audio; `speaker_count` ∈ {2, 3} | 1–2 nhóm 3 người; 2–3 câu hàm ý; **3 nhóm cuối có graphic, mỗi nhóm 1 câu GRAPHIC** |
| 4 | 30 | 10 nhóm × 3 | 4 | audio; 1 người nói | 2–3 câu hàm ý; **2 nhóm cuối có graphic** |
| 5 | 30 | câu lẻ | 4 | câu có chỗ trống | trộn ngữ pháp / từ vựng |
| 6 | 16 | 4 nhóm × 4 | 4 | **mỗi nhóm đúng 1 câu SENTENCE_INSERTION** | |
| 7 đơn | 29 | 10 nhóm, 2–4 câu/nhóm, 1 văn bản | 4 | | ~2 câu hàm ý (text chain / online chat); ~2 câu chèn câu |
| 7 đôi | 10 | 2 nhóm × 5, **2 văn bản** | 4 | | 1–2 câu CROSS_REFERENCE mỗi bộ |
| 7 ba | 15 | 3 nhóm × 5, **3 văn bản** | 4 | | 1–2 câu CROSS_REFERENCE mỗi bộ |

- **Thứ tự trong đề:** Part 1 → 7. Trong Part 7 xếp: đơn → đôi → ba. Nhóm có graphic ở cuối Part 3/4.
- **Nhịp audio khi thi:** mỗi câu Part 1/2 có ~5 giây trả lời; Part 3/4 ~8 giây mỗi câu, câu graphic ~12 giây.
- **Hai mức ràng buộc:**
  - **Chặn:** vi phạm thì không publish được. Gồm số câu, cấu trúc nhóm, số đáp án, media bắt buộc, số văn bản của Part 7.
  - **Cảnh báo:** được publish nhưng hiện nhắc nhở. Gồm các phân bổ "thường gặp".

**Các loại đề khác** (khung suy ra từ khung Full):
- **Mini test:** chọn Part + số câu hoặc nhóm mỗi Part. Vẫn giữ cấu trúc nhóm, không cắt nhóm ra.
- **Luyện Part:** 1 Part, số lượng tùy ý.
- **Khung tùy chỉnh:** admin đặt số câu/nhóm cho từng Part.

Đề Mini và khung tùy chỉnh không có điểm quy đổi 10–990; chỉ hiện số câu đúng và %.

## 3. Danh mục chuẩn (taxonomy)

**Loại văn bản / bài nghe** (`passage_types`, có tên tiếng Anh để ghép "refer to the following …"):

| Nhóm | code → tiếng Anh |
|---|---|
| Part 3 | `conversation` → conversation (có hậu tố "with three speakers" khi 3 người; "and [graphic]" khi có graphic) |
| Part 4 | `announcement`, `advertisement`, `telephone-message`, `broadcast`, `talk`, `excerpt-from-meeting`, `tour-information`, `introduction`, `instructions` |
| Part 6/7 | `email`, `letter`, `memo`, `notice`, `article`, `advertisement`, `form`, `invoice`, `schedule`, `web-page`, `review`, `text-message-chain`, `online-chat`, `information`, `instructions`, `coupon` |
| Graphic (Part 3/4) | `table`, `map`, `list`, `schedule`, `chart`, `floor-plan`, `coupon`, `sign` |

**Dạng câu** (`question_formats`, đã seed):

| code | Tên | Part |
|---|---|---|
| `graphic` | Câu có graphic | 3, 4 |
| `implied-meaning` | Câu hàm ý (trích lời nói) | 3, 4, 7 |
| `sentence-insertion` | Chèn câu | 6, 7 |
| `cross-reference` | Nối thông tin nhiều văn bản | 7 đôi/ba |
| `not-true` | Câu NOT / điều không đúng | 3, 4, 7 |
| `grammar` | Ngữ pháp | 5, 6 |
| `vocabulary` | Từ vựng | 5, 6 |
| `main-idea`, `detail`, `inference` | Ý chính / mục đích, Chi tiết, Suy luận | 3, 4, 7 |
| `photo-one-person`, `photo-people`, `photo-scene` | Tranh một người, Tranh nhiều người, Tranh cảnh vật / đồ vật | 1 |
| `wh-question`, `yes-no-question`, `tag-negative-question`, `choice-question`, `request-suggestion`, `statement` | Câu hỏi Wh-, Yes/No, đuôi / phủ định, lựa chọn (A or B), Đề nghị / yêu cầu / gợi ý, Câu trần thuật | 2 |

Dạng câu Part 1/2 có `part_id` trong danh mục. Part 2 tự gắn theo câu chữ khi lưu câu (content-svc `modules/questions/listening-formats.ts`; câu cũ: `npm run label:p2-formats`); Part 1 do AI gắn theo tranh (lúc sinh câu, hoặc `ai-svc` `scripts/fill_bank_labels.py --formats P1 [--image]`).

Chủ đề ngữ pháp và chủ đề từ vựng giữ như hiện có; chúng dùng cho analytics và cho phần luyện điểm yếu.

## 4. Ánh xạ sang mô hình dữ liệu Lexgo

Lexgo dùng mô hình **ngân hàng + đề tham chiếu**, không dùng mô hình "đề chứa câu":

```
Ngân hàng                                   Đề
QuestionGroup (bảng passages)               Test ── test_questions (question_id, order_no)
  ├ documents[1..3]  (loại + nội dung)          số câu, dòng "Questions X–Y…", "Number N"
  ├ audio, transcript, graphic                  = sinh ra từ order_no
  ├ speaker_count, loại bài nghe
  └ Question[]  (đáp án, giải thích, dạng câu, chủ đề, độ khó)
Part 1/2/5: Question không có group
Section = suy ra từ Part (1–4 Nghe, 5–7 Đọc)
```

**Thay đổi so với dữ liệu ban đầu (đã làm, migration `AddSourceCodeAndGroupStructure`, `AddTestBlueprint`, `AddQuestionDraftAndReviewNote`):**

| Trước | Sau |
|---|---|
| Bộ đôi/ba Part 7 dồn chung một `content`; `format` null | Thêm danh sách văn bản `documents` (thứ tự, loại, nội dung) cho mỗi nhóm; `format` suy ra từ số văn bản |
| Không có số người nói, không có graphic riêng | Thêm `speaker_count`; graphic lưu thành ảnh của nhóm (`image_url`) và gắn dạng câu `graphic` cho câu dùng nó |
| `passage_types` 4 giá trị lộn xộn | Seed đủ danh mục §3 |
| `question_formats` rỗng | Seed đủ danh mục §3 |
| Nội dung chứa "Questions X–Y refer to…" | Nội dung mới không chứa số; dữ liệu mock giữ nguyên, gắn nguồn `mock` |
| Không có nguồn, không có mã | `source` (`mock / ai / manual / import`) + mã hiển thị `P7-0012` |
| Câu trong nhóm không có thứ tự riêng | `group_order` |
| Trạng thái chỉ có pending / approved / rejected | Thêm `draft` (lưu nháp); trả lại bắt buộc lý do (`review_note`) |
| Một bản dịch chung cho cả nhóm | Bản dịch theo từng văn bản (`documents[].translation`); bài nghe giữ một bản dịch transcript |

## 4b. Quy ước nội dung (trình soạn, AI sinh, import dùng chung)

| Nội dung | Quy ước |
|---|---|
| Số câu | Không bao giờ nằm trong nội dung; hệ thống ghép theo vị trí trong đề |
| Chỗ trống Part 5 | `-------` |
| Chỗ trống Part 6 | `{{1}}`…`{{4}}` theo thứ tự câu hỏi; khi hiển thị trong đề đổi thành số câu thật |
| Vị trí chèn câu Part 7 | `[1] [2] [3] [4]` |
| Transcript Part 3 | Mỗi lượt nói một dòng `W:` / `M:` / `W2:` / `M2:` (số người nói phải khớp `speaker_count`) |
| Định dạng chữ | Markdown giới hạn (đậm, xuống dòng, bảng). Dữ liệu mẫu còn HTML cũ, giữ nguyên cho tới khi client đọc được Markdown |
| Trạng thái | Nháp → Chờ duyệt (khi gửi duyệt, đủ cấu trúc) → Đã duyệt / Trả lại. Sửa câu đã duyệt chưa nằm trong đề publish thì quay về Chờ duyệt |

## 5. Bộ kiểm tra dùng chung (soạn tay, AI sinh, import)

| Tầng | Kiểm gì | Vi phạm thì |
|---|---|---|
| 1. Định dạng | File/JSON đúng schema: trường bắt buộc, kiểu dữ liệu, mã Part, mã loại/dạng thuộc danh mục §3 | Từ chối cả file, chỉ ra dòng lỗi |
| 2. Cấu trúc | Theo §2: số đáp án, đúng 1 đáp án đúng, media bắt buộc, số câu mỗi nhóm, số văn bản Part 7, 1 câu chèn câu mỗi nhóm Part 6, `speaker_count` | Từ chối câu hoặc nhóm đó |
| 3. Nội dung | Không chứa số câu kiểu "Questions 32…" / "Number 7"; đáp án không trùng nhau; câu Part 5 có chỗ trống; media tham chiếu có thật; không trùng câu đã có trong ngân hàng | Chặn hoặc cảnh báo tùy lỗi |
| 4. Khung đề | Chỉ khi tạo đề: đủ khung §2 cho loại đề đã chọn | Chặn publish (lỗi chặn) / nhắc (lỗi cảnh báo) |
| 5. Duyệt | Nhãn, độ khó, giải thích (quy tắc duyệt hiện có) | Không duyệt được |
