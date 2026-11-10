# Phạm vi web-admin (bản chốt)

> 26/09/2026. **Tài liệu duy nhất về admin** (đã thay và xóa các bản nháp `nghiep_vu_admin`, `danh_gia_admin`, `de_xuat_admin` ngày 28/09).
> Căn cứ: code web-admin hiện có (13 trang), các API mà web-client thực sự gọi, dữ liệu thật trong DB, đề tài và SRS.

## 0. Admin để làm gì

Admin chỉ có một nhiệm vụ: **tạo ra dữ liệu sạch để client dùng được.** Mọi tính năng không phục vụ nhiệm vụ này đều nằm ngoài phạm vi.

## 1. Client cần gì, hiện đang thiếu gì

| Màn hình client | Cần dữ liệu gì | Admin tạo ở đâu | Hiện trạng DB |
|---|---|---|---|
| Thi thử (`/practice/full-test`) | Đề `full_test` / `mini_test` đã publish, có thời lượng, đủ Part, câu nghe có audio | Đề thi | Lexgo Test 1 **chưa có thời lượng và skill** (null). Không có đề `mini_test` nào |
| Luyện Listening / Reading (`/practice/[skill]`) | Đề `part_practice` có `skill` = listening hoặc reading | Đề thi | Chỉ có 1 đề ("Mini Test"). Đề này **gắn nhãn sai**: ghi `reading` nhưng chứa Part 1–2 là phần nghe → **trang Luyện Listening trống** |
| Luyện điểm yếu (`/practice/targeted`) | Câu **approved** có nhãn Part + chủ đề ngữ pháp/từ vựng + độ khó | Ngân hàng câu hỏi | **0/200 câu có nhãn chủ đề và độ khó** → chỉ luyện được theo Part |
| Năng lực, dự đoán (analytics của A) | `grammarTopicIds` của từng câu, đi theo event nộp bài | Ngân hàng câu hỏi | Chưa có nhãn → mastery theo chủ đề trống |
| Xem lại câu sai + giải thích | `explanation` (hoặc AI giải thích), transcript, bản dịch | Ngân hàng câu hỏi | 30 câu thiếu giải thích (toàn bộ ở Part 1–2) |
| Từ vựng (`/library/vocab`, ôn tập) | Bộ từ hệ thống; từ đã duyệt, có nghĩa, ví dụ, audio | Từ vựng | 2 bộ (5 và 17 từ), 25 từ đang chờ duyệt |
| AI giải thích / AI Coach | Kho tri thức cho RAG | Kho tri thức | API trả **500**, **không kiểm quyền** |

→ **Ưu tiên số 1:** nhãn câu hỏi, loại và skill của đề, thời lượng đề, giải thích. Đây là các thứ client đang thiếu thật. Giao diện đẹp chưa phải ưu tiên.

## 2. Menu và phạm vi chốt: 8 mục

| Mục | So với v1 | Làm gì |
|---|---|---|
| **Tổng quan** | Gộp Dashboard + Analytics | Số liệu thật: nội dung (tổng câu, thiếu nhãn, thiếu giải thích, chờ duyệt) và học viên (lấy từ analytics). Có danh sách "Cần xử lý" dẫn tới đúng bộ lọc. Bỏ mọi số giả |
| **Ngân hàng câu hỏi** | Gộp Questions + Passages | Tab Part 1–7. Part 1/2/5: mỗi dòng là một câu. Part 3/4/6/7: mỗi dòng là một nhóm câu. Lọc theo trạng thái (**có "Chờ duyệt"**), thiếu nhãn, thiếu giải thích. Thao tác hàng loạt: gán nhãn, duyệt, AI gợi ý nhãn, AI viết giải thích |
| **Đề thi** | Giữ, sửa | Chọn loại đề → hệ thống kiểm tra khung Part. `skill` tự suy ra từ các câu, không cho nhập tay. Chỉ publish được khi qua bộ kiểm tra ở §3.2 |
| **Từ vựng** | Giữ | 3 tab: Từ (có lọc "Chờ duyệt"), Bộ từ, Chủ đề |
| **Sinh bằng AI** | Gộp 3 trang sinh | Một trang, chọn loại: câu lẻ / nhóm câu / từ vựng. Kết quả hiện ngay để duyệt. Cuối trang có danh sách job gần đây (trạng thái, lỗi, chạy lại) |
| **Kho tri thức** | Giữ | Sửa lỗi 500, thêm guard kiểm quyền |
| **Người dùng** | Giữ | Danh sách, đổi vai trò, khóa tài khoản |
| **Phân loại** | Giữ | Part, chủ đề ngữ pháp, chủ đề từ vựng, dạng câu |

**Bỏ:**
- Trang Cài đặt: toàn dữ liệu giả.
- Analytics riêng: đã gộp vào Tổng quan.
- Tên cứng "Mai Anh" ở chân sidebar: thay bằng người đang đăng nhập.

**Không tạo thêm trang** "Chờ duyệt" hay "Lịch sử AI" riêng. Chờ duyệt là một bộ lọc trong Ngân hàng và Từ vựng; số lượng chờ duyệt hiện trên menu và ở Tổng quan. Job AI nằm ngay trong trang Sinh bằng AI. Như vậy vẫn đáp ứng yêu cầu "duyệt câu hỏi AI sinh" của đề tài mà ít trang hơn.

**Vai trò:** chỉ giữ 2 vai trò đang có. `admin` làm được tất cả. `content_manager` soạn nội dung, tạo và publish đề, nhưng **không duyệt câu hỏi** và không quản lý Người dùng. Không thêm vai trò reviewer. Đây là ma trận mặc định; từ 09/11 admin chỉnh được việc vai trò nào có quyền nào ở **Hệ thống → Phân quyền** (`docs/auth/AUTH_DESIGN.md` §10.1).

## 3. Quy tắc nghiệp vụ để dữ liệu sạch

Phần này quan trọng nhất. Mỗi quy tắc được kiểm ở **backend**; form chỉ báo lỗi sớm cho người dùng.

### 3.1 Câu hỏi

| Part | Bắt buộc |
|---|---|
| 1 | Ảnh + audio + 4 đáp án |
| 2 | Audio + 3 đáp án |
| 3, 4 | Thuộc một nhóm có audio; mỗi nhóm 3 câu; 4 đáp án |
| 5 | Câu có chỗ trống `-------`; 4 đáp án |
| 6 | Thuộc một đoạn văn; mỗi đoạn 4 câu; 4 đáp án |
| 7 | Thuộc một đoạn văn (đơn, đôi hoặc ba); mỗi nhóm 2–5 câu; 4 đáp án |

- **Đúng 1 đáp án đúng.**
- **Trạng thái:** `draft` → `pending` → `approved` / `rejected` (thêm `draft` ngày 27/09, xem §9). Câu mới, kể cả câu AI sinh, đều vào `pending`. **Client chỉ thấy câu `approved`.**
- **Muốn duyệt (`approved`) phải có:**
  - độ khó;
  - với Part 5/6: ít nhất 1 chủ đề ngữ pháp hoặc từ vựng;
  - giải thích đã được người duyệt (cột `explanation`). Nút "AI viết giải thích" giúp làm nhanh. Bản `ai_explanation` do học viên bấm sinh ra chỉ là cache, không được tính.
- **Câu đang nằm trong một đề đã publish:** không xóa được. Được sửa chính tả; không được sửa đáp án. Lý do: cơ chế phiên bản chưa hoạt động, nếu đổi đáp án sẽ làm sai kết quả của các bài đã nộp.

### 3.2 Đề thi

| Loại | Khung | Thời lượng | `skill` |
|---|---|---|---|
| `full_test` | Đủ 200 câu: P1 6 · P2 25 · P3 39 · P4 30 · P5 30 · P6 16 · P7 54 | 120 phút | `mixed` |
| `mini_test` | Tự chọn Part, giữ đúng thứ tự Part | Tự tính theo số câu, admin sửa được | Tự suy ra |
| `part_practice` | Chỉ **1 Part** | Tự tính | Tự suy ra (P1–4 là listening, P5–7 là reading) |

**Chỉ publish được khi:**
- đúng khung của loại đề;
- mọi câu đều `approved`;
- mọi câu nghe có audio;
- thời lượng > 0.

**Đã publish rồi thì không sửa danh sách câu nữa, chỉ lưu trữ (archive).** Muốn đổi câu thì nhân bản đề ra bản mới.

**Audio:** dùng nguyên audio gốc (đã đủ khung TOEIC, xem Phụ lục A). **Không ghép, không cắt.** Tắt luồng tự ghép khi publish, vì nó làm câu bị đọc trùng. Khung chuẩn cho câu nghe do AI sinh để ở phần hướng phát triển (§6).

### 3.3 Từ vựng
- **Muốn duyệt phải có:** từ, từ loại, nghĩa tiếng Việt, câu ví dụ, chủ đề, CEFR. Audio được sinh tự động.
- **Bộ từ hệ thống** chỉ chứa từ đã duyệt.

### 3.4 Chung
- **Xóa là xóa mềm.** Mọi danh sách và số đếm đều không tính bản ghi đã xóa.
- **Mọi con số** trên admin phải lấy từ API. Chưa có dữ liệu thì ghi "Chưa có dữ liệu".

## 4. AI trong admin: chỉ 4 việc

| Việc | Hiện trạng | Phục vụ client ở đâu |
|---|---|---|
| Sinh câu lẻ / nhóm câu | Có sẵn, chỉ gộp giao diện | Thêm nội dung cho ngân hàng |
| Sinh / trích từ vựng | Có sẵn | Bộ từ |
| **AI gợi ý nhãn** (trong form + chọn nhiều câu) | Mới; backend `apply-labels` đã viết | Luyện điểm yếu, mastery |
| **AI viết giải thích** (RAG) | Mới; dùng lại `explain.py` | Xem lại câu sai |

Hệ thống ghi lại người duyệt **giữ nguyên hay sửa** nhãn AI, từ đó ra tỉ lệ để đưa vào báo cáo; không cần gắn tay 50 câu. Nút "Sinh câu cho Part/chủ đề yếu" ở Tổng quan chỉ là một liên kết mở trang Sinh bằng AI với lựa chọn điền sẵn, gần như không tốn công.

## 5. Giao diện

- Dùng design system Lexgo đã duyệt: sidebar sáng, font Be Vietnam Pro + Manrope, một kiểu nhãn trạng thái, dòng bảng cao 40px.
- **3 mẫu trang:**
  - **Danh sách:** Ngân hàng, Đề thi, Từ vựng, Người dùng, Kho tri thức, Phân loại.
  - **Soạn:** form câu, form nhóm câu, trình tạo đề, Sinh bằng AI.
  - **Tổng quan.**
- **Bảng trên canvas "Admin v2" còn dùng được:** 1–2 (Ngân hàng), 3–4 (form + AI), 5 (Tổng quan), 7 (Sinh bằng AI), 8 (Đề thi, cần bổ sung bộ kiểm tra publish).
- **Bảng không dùng nữa:**
  - 6: Chờ duyệt thành bộ lọc;
  - 8b: không ghép audio;
  - 9: Lịch sử AI gộp vào trang Sinh bằng AI.

## 6. Ngoài phạm vi (hướng phát triển)
- Ghép audio theo khung TOEIC cho câu nghe AI sinh ở chế độ thi (kho clip "Number N" + client phát nối tiếp); công cụ cắt audio.
- Duyệt từ vựng theo độ tin cậy của AI (tab "Cần xem / AI chắc chắn"); cần AI trả về điểm tin cậy.
- Lịch sử phiên bản câu hỏi, item analysis, phát hiện câu trùng bằng pgvector, vai trò reviewer, audit log.

## 7. Cần báo A (content-svc module tests, analytics)
1. `generate-from-questions` tạo đề `type: 'mini'`, giá trị này không có trong enum (phải là `mini_test`).
2. `generateTargeted` nhận diện skill bằng `[1,2,3,4].includes(part.id)`, trong khi id Part thật là 31, 32… → nhận sai listening/reading.
3. Tắt luồng tự ghép audio khi publish, vì nó đọc trùng lời dẫn và câu hỏi trên audio gốc.
4. Thêm bộ kiểm tra publish (§3.2) và cho `skill` tự suy ra từ câu. Việc này nằm trong module tests; B chỉ làm giao diện.
5. `platform/summary` chưa kiểm quyền.
6. Các điểm đã báo trước đó: prediction khi chưa có dữ liệu, lộ `isCorrect`, `question_revision_id` luôn null.

## 8. Thứ tự làm
1. **Sửa dữ liệu hiện có** (đi qua admin hoặc script một lần):
   - Lexgo Test 1: thời lượng 120, skill `mixed`.
   - "Mini Test": đổi sang `mini_test`.
   - Tạo 7 đề `part_practice` (mỗi Part 1 đề) từ các câu đang có → trang Luyện Listening / Reading có nội dung.
2. **Sửa lỗi:** bỏ số giả, vá quyền Kho tri thức, sửa chân sidebar.
3. **Nền giao diện + menu 8 mục.**
4. **Ngân hàng câu hỏi:** gộp danh sách, form, AI gợi ý nhãn, AI viết giải thích, bộ lọc Chờ duyệt → gắn nhãn cho 200 câu và viết đủ giải thích.
5. **Đề thi:** chọn loại, kiểm tra khung, kiểm tra trước khi publish (phần backend nhờ A).
6. **Tổng quan** và **Sinh bằng AI**.
7. **Từ vựng:** áp giao diện, duyệt 25 từ đang chờ.

## 9. Chốt ngày 27/09: tự tạo đề đúng cấu trúc (thay cho việc vá dữ liệu mock)

Dữ liệu hiện có là bản mock lấy từ dauenglish, tức nội dung đề ETS và có bản quyền. Hệ thống chuyển sang **tự tạo nội dung**.

**Nguyên tắc**
- Khung đề TOEIC (số Part, số câu, loại câu, thời lượng) là định dạng công khai, được dùng làm khung. Câu hỏi, đoạn văn, audio, ảnh, lời hướng dẫn của ETS thì không dùng.
- Nội dung không chứa số câu. Số câu, dòng "Questions X–Y refer to the following …" và "Number N" do hệ thống ghép theo vị trí trong đề.

**Quyết định**
1. **Dữ liệu mock: giữ lại, gắn nhãn nguồn `mock`.** Chỉ dùng để chạy thử và demo, không bỏ công vá (không điền số gốc, không sửa tiêu đề). Sau này có công tắc để ẩn mock với học viên.
2. **Ảnh Part 1:** admin tải ảnh lên (ảnh tự chụp hoặc ảnh giấy phép mở). Việc AI viết câu mô tả từ ảnh làm trong đợt này; AI tạo ảnh để ở hướng phát triển.
3. **Audio phần Nghe:** client phát nối tiếp các đoạn: intro/hướng dẫn tự viết (TTS) → "Number N" / "Questions X–Y…" (kho clip TTS sinh sẵn) → nội dung → câu hỏi → khoảng lặng 5/8/12 giây. Không ghép audio phía server.

**Việc cần làm (theo thứ tự)**
1. Nguồn (`mock | ai | manual | import`) và mã câu/nhóm (`P7-0012`).
2. Trình tạo đề theo khung: tính ô trống từ chuẩn của từng Part; mỗi ô lấp bằng cách chọn từ ngân hàng, sinh bằng AI hoặc soạn tay.
3. AI sinh đúng cấu trúc ô: hội thoại 3 người, có bảng/hình, đoạn đôi/ba; câu Part 1 viết từ ảnh.
4. Client: tiêu đề nhóm và phần mở đầu audio ghép theo vị trí trong đề; lời hướng dẫn riêng bằng TTS.

## Phụ lục A. Đo audio nguồn trong `data/` (ffmpeg silencedetect, 26/09)
| File | Dài | Khoảng lặng | Kết luận |
|---|---|---|---|
| `intro/intro.mp3` | 24 giây | — | Lời mở đầu phần Listening |
| `directions/directions_part1.mp3` | 66 giây | 2 chỗ | Directions + câu ví dụ, đúng khung thật |
| `directions_part2/3/4.mp3` | 28–30 giây | — | Directions |
| Câu Part 1 / Part 2 | 25 / 19 giây | 4,8 giây ở cuối | Đã có số câu, đáp án và khoảng trả lời |
| Nhóm Part 3 (`32-34`) | 75 giây | 35 giây hội thoại, rồi 8,1 / 8,1 / 7,9 giây | Đã có lời dẫn, bài nghe, phần đọc câu hỏi và khoảng trả lời |
| Nhóm Part 3 có bảng (`62-64`) | 80 giây | 8,1 / 12,2 / 7,8 giây | Câu có bảng được 12 giây, đúng khung thật |
| Nhóm Part 4 (`71-73`) | 80 giây | 8,1 / 8,2 / 7,8 giây | Như Part 3 |

→ Audio của 200 câu mẫu đã là audio TOEIC hoàn chỉnh, cắt sẵn theo câu / bài, nên không cần công cụ cắt và **không được ghép thêm** lời dẫn hay câu hỏi (sẽ bị đọc trùng).

