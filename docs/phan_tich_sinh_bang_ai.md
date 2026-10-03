# Nghiệp vụ sinh nội dung bằng AI cho ngân hàng câu hỏi

> 01/10/2026 · B · Bản 5: viết lại thành đặc tả nghiệp vụ, đối chiếu với thực tiễn quản lý ngân hàng câu hỏi (§1), chia 3 giai đoạn **câu → nhóm câu → đề** (§5–§7). Hiện trạng và các lỗi đã phân tích ở bản trước chuyển xuống Phụ lục A.
>
> Căn cứ nội bộ: [SRS_ADD_toeic_platform_v2.md](SRS_ADD_toeic_platform_v2.md), yêu cầu đề tài (trích ở [phan_B_ui_va_ai.md](phan_B_ui_va_ai.md) §0), [chuan_de_toeic_lr.md](chuan_de_toeic_lr.md), code `content-svc` (`questions`, `tests/question-pool.ts`, `test-autofill.ts`), `ai-svc` (`generate`, `question_generator`, `job_consumer`).

## 1. Đối chiếu với thực tiễn

### 1.1 Khái niệm chuẩn và chỗ tương ứng trong Lexgo
| Khái niệm (tài liệu ngành) | Nghĩa | Lexgo | Khớp? |
|---|---|---|---|
| **Item bank** (ngân hàng câu hỏi) | Kho câu của một chương trình thi; câu được lấy ra để ráp đề | Ngân hàng câu hỏi (content-svc) | ✅ |
| **Item** (câu) | Một câu hỏi | Câu lẻ P1, P2, P5 | ✅ |
| **Testlet / item set** (nhóm câu) | Nhóm câu dùng chung một đoạn / bài nghe, **phải đi cùng nhau** khi ráp đề [5] | Nhóm câu P3, P4, P6, P7 (`passages`) | ✅ |
| **Test form** (đề) | Một đề cụ thể ráp từ ngân hàng | Đề thi (`tests`) | ✅ |
| **Blueprint** (khung đề) | Quy định số câu theo mảng nội dung để chọn câu cho đủ [3] | Khung đề §2 `chuan_de_toeic_lr.md` | ✅ |
| **Secure / operational pool** | Câu dùng cho đề tính điểm thật; phải bảo mật | **Kho đề** (`pool = exam`) | ✅ |
| **Practice / released items** | Câu luyện, câu đã công bố: **không bảo mật** [7] | **Kho luyện** (`pool = practice`) | ✅ |
| **Item life cycle** | new → pilot → active → retired [4][6] | Nháp → Chờ duyệt → Trả lại / Đã duyệt; đề có `archived` | 🟡 thiếu "pilot" và "retired" cho câu (§2.2) |
| **Metadata mỗi câu** | Tác giả, nguồn, trạng thái, lịch sử sửa, người duyệt, thống kê, tham số IRT, lịch sử sử dụng / phơi nhiễm [3] | `source`, `source_ref`, `code`, `review_status`, `review_note`, `question_revisions`, `difficulty`; `b` ở analytics | 🟡 thiếu người tạo khi AI sinh; lịch sử dùng chưa hiện rõ |
| **Automatic item generation (AIG)** | Từ câu mẫu ("parent") dựng **item model** (khuôn: phần nào được thay đổi), rồi máy sinh hàng loạt [1] | Prompt theo Part + câu mẫu few-shot | 🟡 có khuôn nhưng chưa tách thành đặc tả rõ; câu mẫu đang là dữ liệu ETS |
| **Automated test assembly (ATA)** | Chọn câu từ ngân hàng theo khung, giữ nhóm câu đi cùng, tránh câu "kỵ nhau", **không trùng câu giữa các đề song song** [5] | "Tự lấp" (`test-autofill.ts`) | 🟡 có khung và nhóm, nhưng **cho dùng lại câu** giữa các đề |

### 1.2 Các nguyên tắc rút ra (có nguồn)
1. **Câu sinh tự động vẫn phải được đánh giá chất lượng và độ khó**, thông thường bằng thử nghiệm (pilot / field test) hoặc ước lượng trước (precalibration) [1]. → Độ khó do AI gán chỉ là **giá trị tạm**.
2. **Câu sinh từ cùng một khuôn dễ giống nhau**, nên phải đo độ giống (Gierl & Lai dùng cosine similarity) [1]. → Kiểm trùng là bắt buộc, không phải tùy chọn.
3. **Duyệt nhiều mặt**: nội dung, biên tập, công bằng / nhạy cảm, độ khó phù hợp [2][3]; ghi lại người sửa và nội dung sửa [3].
4. **AI là công cụ cho người soạn, đặt trong luồng soạn của ngân hàng**, có người duyệt và sửa [8][9]. LLM tự chấm câu thường dễ dãi hơn chuyên gia, nên chỉ dùng để cảnh báo [10].
5. **Câu bảo mật phải kiểm soát phơi nhiễm**: theo dõi số lần dùng, ráp đề không trùng câu [5][11].
6. **Câu đã hết dùng cho thi (retired) được công bố làm tài liệu luyện**: ETS phát hành đề TOEFL đã "nghỉ hưu" thành đề luyện chính thức [12]; câu đã công bố không còn bảo mật [7]. → Đường đi hợp lệ là **đề → luyện**, không bao giờ **luyện → đề**.

### 1.3 Kết luận
- **Mô hình 2 kho của Lexgo đúng với thực tiễn; không cần đổi.** Quy tắc đổi kho trong `question-pool.ts` cũng khớp nguyên tắc 6: câu đề chuyển sang luyện được khi không còn trong đề đo nào; câu luyện đã lộ thì không chuyển sang đề.
- **Đề tài yêu cầu "sinh câu hỏi luyện tập phù hợp năng lực"** và SRS ghi AI Agent "sinh nội dung luyện tập". Vì vậy sinh câu phục vụ **cả hai kho**, trong đó kho luyện là chính.
- **Ba chỗ Lexgo cần bổ sung để đúng chuẩn**, và cả ba đều nằm trong kế hoạch dưới đây:
  - độ khó AI gán là giá trị tạm, phải được xác nhận / hiệu chỉnh (nguyên tắc 1);
  - kiểm trùng (nguyên tắc 2);
  - Tự lấp không trùng câu giữa các đề đo, kèm luồng công bố đề cũ thành đề luyện (nguyên tắc 5, 6).
- **Chỗ thiết kế riêng của Lexgo, không lấy từ nguồn nào:**
  - nơi đặt nút sinh trên giao diện (§4);
  - đơn vị "lô sinh" (§3.2).

## 2. Vòng đời và quy tắc

### 2.1 Vai trò (SRS A.1.2, FR-4, FR-24)
| Vai trò | Làm gì |
|---|---|
| Người soạn (`content_manager`, cả `admin`) | Đặt yêu cầu sinh, sửa câu, gửi duyệt, ráp đề |
| Người duyệt (`admin`) | Duyệt / trả lại theo §2.4; xác nhận độ khó câu kho đề; publish, lưu trữ, công bố đề |
| AI Agent (actor hệ thống) | Sinh theo khuôn, tự kiểm tra, loại câu lỗi, báo kết quả lô |
| Học viên | Chỉ gặp câu **đã duyệt**: câu kho luyện khi luyện; câu kho đề chỉ khi làm đề đo đã publish |

### 2.2 Vòng đời một câu
```
            ┌──────────── Trả lại (lý do) ◄────┐
            ▼                                   │
 [AI sinh / soạn tay / import] ─► Chờ duyệt ─► Duyệt ─► Đã duyệt ─┬─ kho luyện: dùng ngay cho luyện
            ▲  (qua bộ kiểm tra; lỗi chặn       (§2.4)             │
            │   thì bị loại, không vào đây)                        └─ kho đề: nằm chờ ─► vào đề đo publish ─► (đề lưu trữ) ─► công bố: chuyển sang kho luyện
            └─ Nháp (soạn tay)
```
- **Câu AI không đi qua Nháp**: ra khỏi bộ kiểm tra là ở trạng thái Chờ duyệt.
- **Không thêm trạng thái câu mới.** "Retired / released" suy ra được: câu kho đề chỉ còn nằm trong đề đã lưu trữ thì được công bố sang kho luyện (đã có `PATCH /questions/pool`).
- **"Pilot"** (câu thử không tính điểm trong đề thật) **không làm**, ghi vào hướng phát triển. Thay bằng:
  - độ khó câu AI kho đề phải được **người duyệt xác nhận**;
  - trang quản trị hiện cờ "**chưa hiệu chỉnh**" khi câu có ít lượt trả lời. Tham số độ khó `b` ở analytics vẫn tự cập nhật theo câu trả lời thật.

### 2.3 Kho đích
| Mục đích | Kho | Ai chọn |
|---|---|---|
| Bài luyện điểm yếu, lộ trình, đề luyện Part, Mini Nghe/Đọc | Luyện | Suy theo nơi bấm sinh, không cho chọn tay |
| Đề đo năng lực (Full test, Mini tổng hợp) | Đề | Suy theo nơi bấm sinh |
| Ngân hàng (mở chung) | Hỏi rõ: "Cho luyện" / "Cho đề thi" | Người soạn |

Câu cho đề đo phải vào kho đề **ngay lúc sinh**: câu luyện vừa duyệt có thể bị bài luyện điểm yếu chọn ngay, và khi đó không chuyển được nữa.

### 2.4 Duyệt
| Mặt | Kiểm gì | Hệ thống hỗ trợ |
|---|---|---|
| Cấu trúc | Đúng khung Part, ký hiệu §4b, media | Bộ kiểm tra chung (§5 chuẩn đề); vi phạm lỗi chặn → bị loại trước khi tới người duyệt |
| Nội dung | Một đáp án đúng duy nhất, nhiễu hợp lý, đúng chủ đề gắn nhãn | Nhãn theo **từng câu**; giải thích RAG có nguồn để đối chiếu |
| Độ khó | Hợp với nhãn | Kho đề: **bắt buộc xác nhận**. Kho luyện: sửa nếu sai |
| Công bằng / nhạy cảm | Không định kiến, bối cảnh công sở TOEIC | Cảnh báo từ LLM soát (chỉ cảnh báo) |
| Trùng | Không gần giống câu đã có | Điểm giống nhất với ngân hàng (embedding, cosine) |

Mọi lần sửa / duyệt / trả lại đã được lưu ở `question_revisions` và `review_note`. Bổ sung **người tạo** cho câu AI (= người yêu cầu lô).

## 3. Quy trình một lần sinh (dùng chung cho cả 3 giai đoạn)

### 3.1 Các bước
```
 1 Xác định thiếu ─► 2 Đặt yêu cầu ─► 3 Sinh theo khuôn ─► 4 Kiểm tra tự động ─► 5 Lưu chờ duyệt ─► 6 Duyệt ─► 7 Dùng
   (độ phủ kho /      (Part, chủ đề,     (item model +        (cấu trúc, ký hiệu,     (kho đích,         (§2.4)    (luyện / ráp đề)
    khung đề)          độ khó, số lượng)  câu mẫu + RAG)       trùng; lỗi chặn → loại)  người tạo, lô)
```

### 3.2 Lô sinh (thiết kế riêng của Lexgo)
Mỗi yêu cầu là một **lô** (`ai_generation_jobs`):
- **Đầu vào:** Part, số câu / nhóm, chủ đề, độ khó, các thuộc tính theo Part, kho đích, nơi bấm (`from`), đề đang ráp (`testId`, nếu có).
- **Đầu ra:** tạo được bao nhiêu, bị loại bao nhiêu kèm lý do, người yêu cầu, model, thời gian, số lượt LLM đã dùng.
- **Thao tác:** theo dõi tiến độ (rời trang vẫn còn), hủy, chạy lại, **sinh bù** phần hụt, **duyệt theo lô** (Ngân hàng lọc theo lô).
- Gom nhiều lô thành **đợt** (`batch_id`) khi ráp cả đề (giai đoạn 3).

### 3.3 Khuôn sinh (item model)
Theo AIG [1], mỗi dạng câu cần một **khuôn** ghi rõ:
- phần cố định (cấu trúc theo chuẩn đề);
- phần được thay đổi (chủ đề, bối cảnh, độ khó, dạng câu);
- **câu mẫu** (parent).

Hai việc phải làm:
- **Câu mẫu không lấy từ dữ liệu ETS**: dùng câu tự soạn đã duyệt, mỗi Part / dạng câu vài câu, để tránh sinh câu na ná đề gốc.
- Khuôn đặt trong code ai-svc (mỗi Part một khuôn), không rải trong prompt như hiện nay.

### 3.4 Chỉ số đo (dùng cho báo cáo)
- Tỉ lệ bị loại theo lý do.
- Tỉ lệ duyệt không sửa.
- Tỉ lệ độ khó bị người duyệt đổi.
- Số lượt LLM trên mỗi câu đã duyệt.
- Phân bố điểm giống nhất (độ đa dạng).

Lấy từ dữ liệu lô và `question_revisions`.

## 4. Nơi đặt chức năng trên giao diện (thiết kế riêng)
Theo nguyên tắc 4, việc sinh đặt **trong luồng soạn của ngân hàng**, ở nơi nhìn thấy chỗ thiếu. Không làm trang "sinh tự do" tách rời.

| Nơi | Thấy thiếu gì | Sinh vào |
|---|---|---|
| **Kho luyện tập** (A, đã có) | Chủ đề × độ khó so với chỉ tiêu | Kho luyện |
| **Kho đề thi** (mới, thay 2 trang "Sinh bằng AI" cũ) | Khung đề: "đủ ráp n Full test", từng Part, nhóm graphic, P7 đơn / đôi / ba | Kho đề |
| **Trình dựng đề** | Đề đang ráp thiếu gì sau Tự lấp | Theo loại đề → mở đúng trang kho, điền sẵn |
| **Ngân hàng** | — | Hỏi "Cho luyện" / "Cho đề thi" |

Dùng chung giữa các nơi:
- form sinh theo Part;
- danh sách lô;
- ô tải ảnh P1;
- trang duyệt theo lô.

## 5. Giai đoạn 1: câu lẻ (P5 → P2 → P1)
Làm cùng lúc **phần nền dùng chung cho mọi giai đoạn**: lô (§3.2), kiểm quyền, bộ kiểm tra chung khi lưu, người tạo, duyệt theo lô, kiểm trùng.

| Part | Khuôn | Kiểm tra tự động | Media |
|---|---|---|---|
| **P5** | 1 câu, chỗ trống `-------`, 4 đáp án; dạng `grammar` (nhiễu cùng họ từ / thì / liên từ) hoặc `vocabulary` (nhiễu cùng loại từ); 1 chủ đề ngữ pháp chính | Có chỗ trống; 4 đáp án khác nhau; đúng 1 đáp án đúng; chủ đề thuộc danh mục | — |
| **P2** | Câu hỏi / câu nói ngắn + 3 phản hồi; các dạng WH-, Yes/No, lựa chọn, đề nghị, câu trần thuật; nhiễu kiểu lặp từ, lạc ý | Đúng 3 đáp án; không đánh số trong nội dung | TTS: câu hỏi + 3 phản hồi, khoảng nghỉ chuẩn |
| **P1** | Ảnh đời thực + 4 câu mô tả (người / vật / vị trí); câu đúng mô tả đúng ảnh | Có ảnh + audio; 4 đáp án | Ảnh: người soạn tải lên, hoặc chọn từ Unsplash (key `UNSPLASH_ACCESS_KEY`); LLM **viết câu theo ảnh**, không tìm ảnh theo câu. Theo điều khoản Unsplash API: **dùng thẳng URL Unsplash (không tải về MinIO)**, gọi `download_location` khi ảnh được dùng, lưu và hiện ghi công tác giả + Unsplash. Ảnh **hiện đen trắng** như đề in (CSS, URL gốc giữ nguyên), LLM nhận bản đen trắng nên câu mô tả không dựa vào màu; câu có từ chỉ màu bị loại. Không dùng mô hình sinh ảnh (ảnh người hay lỗi, khác ảnh chụp của đề thật) |

**Xong giai đoạn khi:**
- lô P5 / P2 / P1 sinh vào được cả hai kho;
- câu bị loại có lý do;
- duyệt được theo lô;
- câu kho đề bắt xác nhận độ khó;
- Kho luyện tập lấp được "Từ loại · Khó" và bài luyện điểm yếu chạy được trên máy B.

## 6. Giai đoạn 2: nhóm câu (P6 → P7 → P3 → P4)
Nhóm câu là **một đơn vị** (testlet): sinh, kiểm tra, duyệt và ráp đề theo cả nhóm.

| Part | Khuôn | Kiểm tra tự động (chặn) | Thêm |
|---|---|---|---|
| **P6** | 1 văn bản (email, memo, notice…) + **4 câu**, chỗ trống `{{1}}…{{4}}`, **đúng 1 câu chèn câu** | 4 câu; đủ `{{1}}…{{4}}`; 1 câu `sentence-insertion` | Nhãn theo từng câu (ngữ pháp / từ vựng / chèn câu) |
| **P7 đơn** | 1 văn bản thuộc 16 loại của chuẩn đề + **2–4 câu**; câu chèn câu có `[1]…[4]` | Cỡ nhóm; 1 văn bản; có `[1]–[4]` nếu có câu chèn | Text-message chain / online chat cho câu hàm ý |
| **P7 đôi / ba** | **`documents[]`** 2 hoặc 3 văn bản + **5 câu**, 1–2 câu đối chiếu (`cross-reference`) | 5 câu; đủ 2 / 3 văn bản | — |
| **P3** | Hội thoại 2–3 người, transcript `W:` / `M:` / `W2:` / `M2:`, **3 câu**, `speaker_count` | 3 câu; số người nói khớp | TTS nhiều giọng; **graphic**: LLM trả dữ liệu bảng / lịch → ai-svc vẽ PNG theo mẫu (chữ trong ảnh luôn khớp dữ liệu câu hỏi dựa vào) |
| **P4** | Độc thoại 1 người + **3 câu** | 3 câu; có audio, transcript | TTS; graphic như P3 |

Giải thích RAG **1 lượt cho cả nhóm** (giữ hạn mức); model ghi rõ mỗi câu dựa vào tài liệu nào, nên nguồn ghi theo từng câu, không gắn chung cho cả nhóm.

**Tiến độ:** P6, P7, P3, P4 xong (03/10); graphic có 7 mẫu: bảng (lịch, bảng giá, danh mục), biểu đồ cột / đường / tròn, và 3 sơ đồ vị trí (dãy khu vực có mốc thang máy / cầu thang / lối vào, mặt bằng phòng có cửa và cửa sổ, bản đồ phố 2 × 3 dãy nhà). Sơ đồ vị trí: ai-svc bày bố cục và suy ra quan hệ vị trí trước, AI chỉ đặt tên ô và viết bài nghe theo các quan hệ đó, nên hình luôn khớp bài nghe. Câu graphic phải ghép bài nghe với hình: đáp án không được nói thẳng trong bài nghe (kể cả nói bằng số thứ tự, vd. "the third quarter" cho "Quarter 3").

**Xong giai đoạn khi:**
- nhóm sinh ra qua được `groupStructureIssues` mà không cần sửa tay;
- trình soạn và trang làm bài hiển thị đúng (chỗ trống P6, nhiều văn bản P7);
- có ít nhất 2 mẫu graphic (bảng, lịch).

## 7. Giai đoạn 3: đề
| Việc | Quy tắc |
|---|---|
| **Độ phủ kho đề theo khung** (trang Kho đề thi) | Đếm câu / nhóm kho đề đã duyệt **chưa nằm trong đề đo đã publish** + đang chờ duyệt; theo Part, nhóm graphic, P7 đơn / đôi / ba; "đủ ráp n Full test" |
| **Tự lấp theo chuẩn ATA** [5] | Theo khung; nhóm câu đi cùng nhau; **không trùng câu với đề đo đã publish khác**; tránh câu quá giống nhau trong cùng đề; cân phân bố độ khó (cảnh báo nếu lệch) |
| **Tạo đề bằng AI** | Chọn khung → tạo đề nháp → tính phần thiếu → tạo **đợt** nhiều lô (kho đề, gắn `testId`) → duyệt → Tự lấp → kiểm tra trước khi publish → audio cả đề (job `generate_test_audio` đã có) |
| **Công bố đề cũ** [12] | Lưu trữ đề đo → các câu không còn trong đề đo nào chuyển sang kho luyện → (tùy chọn) tạo lại thành **đề luyện theo Part hoặc Mini một kỹ năng**. Không tạo lại thành Full test: theo `question-pool.ts`, Full test luôn là đề đo nên chỉ nhận câu kho đề. Học viên có thêm đề luyện "thật", kho đề không bị lộ |

**Hạn mức:** một Full test thiếu toàn bộ cần khoảng 60 lượt sinh + khoảng 100 lượt giải thích, chưa tính sinh lại. Key miễn phí (khoảng 20 lượt / ngày / model) phải chạy nhiều ngày. Đợt chạy tiếp được sau khi hết lượt. Demo bằng Mini test.

**Xong giai đoạn khi:**
- ráp được 1 Mini test tổng hợp hoàn toàn từ câu AI đã duyệt, không trùng câu với đề đo khác;
- công bố được 1 đề đã lưu trữ thành đề luyện.

**Tiến độ (03/10):** đã làm đủ 4 việc: độ phủ kho đề (bảng trên Kho đề thi, nút sinh điền sẵn form), Tự lấp đề đo không trùng câu + cảnh báo (trùng đề đo khác, câu quá giống, lệch độ khó), tạo đề bằng AI (trình dựng đề đặt một đợt nhiều lô theo phần thiếu), công bố đề đã lưu trữ. Chưa chạy đợt sinh thật (hết hạn mức AI ngày 03/10); chưa công bố Lexgo Test 1 (chờ A chốt cách xử lý seed lộ đề).

## 8. Việc cần làm và phân công
| GĐ | Việc | Nơi | Người |
|---|---|---|---|
| 1 | Kiểm quyền `/generate/*`; lô đầy đủ (đầu vào / ra, `requested_by`, `from`, `testId`); `GET /generate/jobs`; sinh bù | ai-svc | B |
| 1 | `/questions/batch`: chạy bộ kiểm tra chung, nhận `pool` (bắt buộc), `createdBy`, `documents`; trả lý do loại | content-svc questions | B, **báo A** |
| 1 | Khuôn P5 / P2 / P1, câu mẫu tự soạn; nhãn theo từng câu; giải thích RAG | ai-svc | B |
| 1 | Kiểm trùng (embedding, cosine) | ai-svc / content-svc | B |
| 1 | Duyệt theo lô; bắt xác nhận độ khó kho đề; cờ "chưa hiệu chỉnh" | content-svc + web-admin | B |
| 1 | Component dùng chung (form, lô, tải ảnh) + trang Kho đề thi (phần form + lô); trỏ lại lối vào | web-admin | B |
| 1 | Kho luyện tập dùng component chung | web-admin | A (hoặc B nếu A đồng ý) |
| 2 | Khuôn P6 / P7 / P3 / P4 theo §6; `documents[]`; graphic vẽ theo mẫu | ai-svc | B |
| 3 | API độ phủ kho đề theo khung; Tự lấp không trùng câu giữa đề đo | content-svc tests | **A** (hoặc B nếu A đồng ý) |
| 3 | Tạo đề bằng AI (đợt) | ai-svc + web-admin | B |
| 3 | Công bố đề đã lưu trữ thành đề luyện | content-svc + web-admin | A / B thống nhất |
| — | Cập nhật `AI_GENERATION_FLOW.md`, `pham_vi_admin.md` | docs | B |

**Hướng phát triển (ghi vào báo cáo):**
- câu thử không tính điểm (pilot) để hiệu chỉnh độ khó câu kho đề;
- ước lượng trước độ khó (precalibration);
- quan hệ "câu kỵ nhau" (enemy items);
- sinh câu riêng cho từng học viên.

## 9. Đã chốt / cần quyết

**Đã chốt (01/10):**
1. Sinh từ vựng giữ ở trang Từ vựng.
2. Câu vi phạm lỗi chặn bị loại, ghi lý do vào lô.
3. Giải thích qua RAG bật mặc định.
4. Ảnh P1, graphic, tạo đề bằng AI có trong kế hoạch.

**Cần bạn duyệt (bản 5):**
5. Giữ mô hình 2 kho (§1.3). Sinh phục vụ cả 2 kho, kho luyện là chính.
6. Thứ tự giai đoạn: câu lẻ (kèm phần nền) → nhóm câu → đề.
7. Nơi đặt chức năng (§4): Kho luyện tập + Kho đề thi + trình dựng đề, dùng chung component.

**Phát hiện khi chạy thử (02/10), cần quyết:**
- **Dữ liệu seed đang lộ đề đo:** 7 đề luyện Part, Mini Listening 1, Mini Reading 1 (đề luyện) và Lexgo Mini 1 dùng lại đúng các câu của Lexgo Test 1 (đề đo); cả 200 câu ở kho đề. Học viên luyện Part 5 là đã gặp trước 30 câu Part 5 của đề đo. Nguyên nhân: seed ngày 27/09 dựng bộ đề trước khi có tách kho (28/09). Hướng xử lý theo §1.2 nguyên tắc 6 (không thêm cơ chế mới):
  - dữ liệu mẫu là đề ETS đã phát hành, vốn không bảo mật → coi là **câu đã công bố**: chuyển sang kho luyện, giữ các đề luyện;
  - đề đo (Full / Mini tổng hợp) ráp lại từ câu kho đề do AI sinh + người duyệt (giai đoạn 3); trước khi có đủ, nói rõ trong báo cáo đây là hạn chế của dữ liệu mẫu.

**Cần hỏi A:**
- B sửa `/questions/batch` (content-svc).
- Tự lấp không trùng câu giữa các đề đo; luồng công bố đề cũ.
- Kho luyện tập dùng component chung.
- Key kho ảnh cho P1 (biến môi trường).

## Nguồn
Mức kiểm chứng: **(đọc)** = đã đọc trực tiếp văn bản; **(tóm tắt)** = trang chặn truy cập tự động, chỉ đọc qua phần tóm tắt của kết quả tìm kiếm.

1. Gierl & Lai, *Automatic Item Generation*, NCME ITEMS Module 34 **(đọc)**: https://ncme.org/wp-content/uploads/2025/10/Module-34-Automated-Item-Generation-Gierl-Lai.pdf
2. ETS, *Item development* **(tóm tắt)**: https://www.ets.org/k12/capabilities/item-development.html
3. Assessment Systems Corporation, *What is Item Banking in Assessment?* **(đọc)**: https://assess.com/what-is-item-banking/
4. Wikipedia, *Item bank* (trạng thái new / pilot / active / retired) **(tóm tắt)**: https://en.wikipedia.org/wiki/Item_bank
5. HumRRO, *Automated test assembly* **(tóm tắt)**: https://www.humrro.org/blog/automated-test-assembly-can-an-algorithm-build-a-better-test/ ; Cito, *Automated assembly of testsets* **(tóm tắt)**: https://cito.nl/media/zf2bzxkj/2006-automated-assembly-of-testsets-fit-in-all-seasons.pdf
6. Bergstrom & Gershon, *Item Banking* (Buros) **(tóm tắt)**: https://digitalcommons.unl.edu/context/buroslicensure/article/1012/viewcontent/13_BNS_Licensure_Chap_8_Bergstrom____Gershon.pdf
7. Ohio Dept. of Education, *Test Security Provisions and Procedures* **(tóm tắt)**: https://education.ohio.gov/getattachment/Topics/Testing/Sections/Resources/Ohio-Test-Security-Provisions-and-Procedures-1.pdf.aspx?lang=en-US
8. Learnosity, *Author Aide* **(tóm tắt)**: https://learnosity.com/edtech-blog/learnosity-launches-author-aide-a-new-ai-powered-tool-that-makes-exam-question-creation-10-times-faster/ ; *Item Review Workflow* **(tóm tắt)**: https://help.learnosity.com/hc/en-us/articles/360006127638/
9. Duolingo English Test, *Test creation & machine learning* **(tóm tắt)**: https://blog.englishtest.duolingo.com/test-creation-machine-learning
10. BEA 2025, đánh giá câu AIG bằng LLM **(tóm tắt)**: https://preview.aclanthology.org/landing_page/2025.bea-1.69.pdf
11. Prometric, *Prevent exam content exposure* **(tóm tắt)**: https://www.prometric.com:443/Test-Owners/Resources/Blog/Prevent-Exam-Content-Exposure
12. *Official TOEFL iBT Tests* (ETS phát hành đề đã nghỉ hưu) **(tóm tắt)**: https://www.abebooks.com/9780071848961/Official-TOEFL-iBT-Tests-McGraw-Hill-0071848967/plp

---

## Phụ lục A. Hiện trạng và chỗ lệch (từ bản 1–4)

**Luồng hiện tại:** admin → `POST /ai-svc/generate/question` → job → RabbitMQ → `ai-consumer`: lấy 3 câu đã duyệt cùng Part làm mẫu → LLM (JSON) → kiểm 1 đáp án đúng / số đáp án / chỗ trống P5 → TTS (P1–P4) → `POST content-svc /questions/batch` → câu `source=ai`, `pool=practice` (mặc định cứng), `pending`, có mã, `source_ref` = job.

**Lối vào hiện có:** `questions/generate-ai` (P1, P2, P5; đọc tham số URL), `passages/generate-ai` (P3, P4, P6, P7), Kho luyện tập (A; tự lưu job trong localStorage). Tổng quan, Ngân hàng, trình dựng đề, Kho luyện tập (P1 "Cần ảnh") đều dẫn về `questions/generate-ai`.

| # | Lệch | Chuẩn | Code |
|---|---|---|---|
| A1 | Chỗ trống P6 là `____N____` | `{{1}}…{{4}}` | `question_generator.py:121`, `question-rules.ts:196` |
| A2 | P7 đôi / ba ghép `content` bằng `<hr class="passage-divider">` | `passages.documents[]` | `_build_content_svc_payload`, `question-rules.ts:202` |
| A3 | Cỡ nhóm 2–5 cho mọi Part | P3/P4 = 3; P6 = 4 + 1 chèn câu; P7 đơn 2–4, đôi/ba 5 | `schemas/generation.py:53` |
| A4 | Transcript P3 `Man:` / `Woman:` | `W:` / `M:` / `W2:` / `M2:` | prompt P3, `transcriptSpeakers` |
| A5 | Chèn câu P7 không có `[1]…[4]` | §4b | prompt P7 |
| A6 | `/questions/batch` không chạy bộ kiểm tra chung | §5 chuẩn đề | `questions.service.ts:151` |
| A7 | Câu bị từ chối chỉ ghi log; job vẫn `done` | Báo lỗi | `content_client.py:163` |
| B1 | Nhãn chủ đề theo nhóm; thiếu thì lấy chủ đề trong form | Theo từng câu | `_build_content_svc_payload` |
| B2 | Giải thích không RAG | RAG có nguồn | `question_generator.py` |
| B3 | Độ khó do LLM tự gán; là `init_b` của analytics | Giá trị tạm, phải xác nhận | `analytics-svc mastery.init_b` |
| B4 | Không kiểm trùng | Bắt buộc [1] | — |
| B5 | Câu mẫu là dữ liệu ETS, cache mãi | Câu mẫu tự soạn | `content_client.get_few_shot_questions` |
| B6 | 6 loại văn bản; mã chủ đề viết cứng | 16 loại; lấy từ danh mục | prompt |
| C1 | `/generate/*` không kiểm vai trò | `admin` / `content_manager` | `routers/generate.py` |
| C2 | Không ghi người yêu cầu / người tạo | Có | `requested_by`, `created_by` |
| C3 | Không có API danh sách job | Có | — |
| C4 | Không lọc Ngân hàng theo lô | Có | `question-filter.dto.ts` |
| D1 | Tự lấp cho dùng lại câu giữa các đề đo | Không trùng giữa đề song song [5] | `test-autofill.ts` (`byLeastUsed`) |
