# Tổng quan hệ thống Lexgo (cập nhật 28/09/2026)

> Nền tảng luyện thi TOEIC Listening & Reading ứng dụng Learning Analytics và AI Agent (khóa luận).
> Tài liệu này nói **đúng hiện trạng code**: cái gì đã chạy, cái gì đang làm, cái gì để sau, và hạn chế.
> Chi tiết từng phần: xem mục lục `docs/README.md`.

## 1. Ý tưởng chính

Vòng lặp **Đo → Chẩn đoán → Gợi ý → Luyện → Đo lại**:
1. **Đo:** học viên làm đề; practice-svc chấm và phát sự kiện `attempt.submitted`.
2. **Chẩn đoán:** analytics-svc cập nhật mức thành thạo theo Part và chủ đề ngữ pháp (mô hình 3PL/Rasch
   cập nhật trực tuyến kiểu Elo), phân loại lỗi, dự đoán điểm kèm khoảng tin cậy.
3. **Gợi ý:** `next-actions` chọn phần nên luyện (yếu, sai lặp lại, đủ câu trong ngân hàng) và độ khó phù hợp.
4. **Luyện:** tạo bài luyện 10 câu đúng chủ đề / độ khó; AI Coach giải thích vì sao và mở bài.
5. **Đo lại:** báo cáo sau bài cho thấy mức thành thạo thay đổi thế nào.

Quyết định "học gì" do thuật toán kiểm chứng được; LLM chỉ điều phối (chọn công cụ) và diễn đạt.

## 2. Kiến trúc

| Thành phần | Công nghệ | Vai trò |
|---|---|---|
| web-client, web-admin | Next.js 16 | Học viên; quản trị nội dung |
| api-gateway | NestJS | Proxy, đăng nhập (cookie → Bearer) |
| user-svc | NestJS | Tài khoản, JWT RS256, mục tiêu thi |
| content-svc | NestJS + MinIO + pgvector | Ngân hàng câu hỏi, đề, từ vựng, kho tri thức RAG |
| practice-svc | NestJS | Làm bài, chấm điểm, quy đổi điểm, lộ trình |
| analytics-svc | FastAPI | Mô hình năng lực, dự đoán điểm, phân loại lỗi, gợi ý |
| ai-svc (+ ai-consumer) | FastAPI + Gemini (API tương thích OpenAI) | AI Coach, giải thích RAG, hỗ trợ soạn câu, sinh câu / TTS |

Một Postgres, mỗi service một schema và một user DB riêng chỉ có quyền trên schema của mình (`infra/postgres/service-roles.sql`); dữ liệu của service khác lấy qua API nội bộ hoặc event (RabbitMQ), không đọc chéo schema; Traefik định tuyến.

## 3. Hiện trạng theo mảng

Ký hiệu: ✅ đã chạy và đã kiểm thử · 🟡 đang làm / còn thiếu · ⏭ hướng phát triển.

### 3.1 Nội dung & quản trị (web-admin, content-svc)
| Tính năng | Trạng thái |
|---|---|
| Chuẩn đề TOEIC LR (khung Full test, quy ước nội dung) | ✅ `chuan_de_toeic_lr.md` |
| Ngân hàng câu hỏi: nhóm câu, mã câu, nguồn, nháp → chờ duyệt → duyệt / trả lại có lý do | ✅ |
| Trình soạn theo Part, kiểm tra cấu trúc trực tiếp | ✅ |
| AI trong trình soạn: gợi ý nhãn, viết giải thích có nguồn (RAG), tạo audio TTS, ghi tỉ lệ giữ / sửa nhãn | ✅ |
| Dựng đề theo khung, tự lấp, kiểm tra trước khi publish, cảnh báo trùng câu | ✅ |
| Kho tri thức RAG có cấu trúc (loại / Part / chủ đề), thử tra cứu, độ phủ | ✅ 48 mục nhóm tự soạn |
| Ngân hàng mẫu: 200 câu chuẩn hóa từ dữ liệu mẫu, nhãn do AI gắn | ✅ (dữ liệu mẫu, chỉ để chạy thử) |
| Nhập / xuất đề bằng file, tự sinh cả đề bằng AI | ⏭ |

### 3.2 Luyện thi (web-client, practice-svc)
| Tính năng | Trạng thái |
|---|---|
| Làm bài: thi / luyện / xem lại; Full test, Mini test, luyện Part, luyện theo chủ đề | ✅ |
| Hiển thị nội dung chuẩn: Markdown, câu dẫn "Questions X–Y…", chỗ trống Part 6 đánh số, nhiều văn bản Part 7 | ✅ |
| Đáp án đúng chỉ lấy khi được phép hiện (luyện: sau khi chọn; xem lại) | ✅ |
| Giải thích của người soạn + "Hỏi AI giải thích thêm" có nguồn tham chiếu | ✅ |
| Trang kết quả: điểm theo loại đề, điểm chính, kết quả theo Part, nên làm tiếp | ✅ |
| Đồng bộ giao diện các trang còn lại (lịch sử, từ vựng, cài đặt…) | 🟡 |

### 3.2b Lộ trình thích ứng (ai-svc, practice-svc, analytics-svc, web-client)
| Tính năng | Trạng thái |
|---|---|
| Lập lộ trình từ mức thành thạo: chặng = phần yếu nhất (next-actions) + "Giữ phong độ" cho điểm mạnh; người mới làm bài chẩn đoán | ✅ |
| LLM chỉ đặt tên / mô tả chặng (tối đa 20 giây, lỗi thì dùng template) | ✅ |
| Task luyện có mục tiêu mastery; tự đánh dấu xong khi đạt, hoặc sau 3 lượt luyện đúng chủ đề | ✅ |
| Xong chặng / đổi mục tiêu / bấm "Cập nhật lộ trình" → lập lại từ năng lực mới, lộ trình cũ lưu trữ | ✅ |
| Trang Lộ trình: thanh các chặng, task đang làm có thanh ban đầu → hiện tại → mục tiêu | ✅ |
| Khối "Tiến độ lộ trình" trên trang kết quả, biểu đồ dự đoán theo thời gian | 🟡 |

### 3.3 Learning analytics (analytics-svc, web-client)
| Tính năng | Trạng thái |
|---|---|
| Mức thành thạo theo Part / chủ đề (θ, SE), lịch sử, tính lại toàn bộ | ✅ |
| Dự đoán điểm có khoảng tin cậy và độ tin cậy | ✅ |
| Phân loại lỗi: hổng kiến thức / sơ suất / đoán-ẩu / đúng nhưng chậm; lỗi lặp lại | ✅ |
| Gợi ý học tiếp (bỏ chủ đề dưới 3 câu, số câu thật) | ✅ |
| Trang "Năng lực của tôi", khối phân tích sau bài | ✅ |
| Hiệu chỉnh độ khó câu bằng dữ liệu người thật | ⏭ |

### 3.4 AI Coach (ai-svc)
| Tính năng | Trạng thái |
|---|---|
| Agent tool-calling nhiều bước (tối đa 4): lộ trình, năng lực, lỗi, gợi ý, dự đoán, bài đã làm, báo cáo từng bài, câu sai theo Part / chủ đề, kho tri thức, tạo bài luyện, lập lại lộ trình | ✅ |
| Hiện từng bước Coach đang làm (run + thăm dò), thẻ hành động (bài luyện, lộ trình vừa lập lại) | ✅ |
| Chủ động: bản tin hôm nay khi mở Coach, "Hỏi Coach về bài này" ở trang kết quả | ✅ |
| Ghi mọi gợi ý kèm nguồn và chiều năng lực, đo tỉ lệ bấm theo (FR-20, `/coach/recommendations/stats`) | ✅ |
| Tự đổi model khi hết lượt / quá tải; provider dự phòng (Groq); câu trả lời dựng từ số liệu khi cả hai lỗi | ✅ |
| Lưu hội thoại trong trình duyệt, trò chuyện mới, hỏi lại | ✅ |
| Bộ câu hỏi đánh giá Coach (E3) | 🟡 |
| Lưu phiên / trí nhớ dài hạn phía server | ⏭ |

### 3.5 Đánh giá
| | Trạng thái |
|---|---|
| E1: dự đoán điểm WMA (cũ) vs Rasch/Elo (mới), backtest | ✅ script `scripts/eval/e1_backtest` (A) |
| E2: giải thích RAG vs LLM thuần, 30 cặp, chấm mù 2 người | 🟡 script xong, đang sinh cặp (giới hạn lượt LLM free) |
| Mini-pilot 5–8 người thật | 🟡 |
| Thực nghiệm pre/post có nhóm đối chứng | ⏭ sau giữa kỳ |

## 4. Số liệu hiện có (dữ liệu mô phỏng)

5 persona (`scripts/seed_personas`, email `*@sim.lexgo.local`), 33 bài / 2.493 câu trả lời, nộp qua API thật:

| Persona | Mục tiêu | Dự đoán | Điểm mạnh / yếu (engine mới) | Lộ trình được lập |
|---|---|---|---|---|
| Lan | 650 | 650 (620–680) | Chưa có điểm mạnh; yếu Từ loại 37% | Từ loại → Thì động từ → Liên từ – Giới từ |
| Minh | 850 | 830 (810–850) | Mạnh Part 4 91%, Part 3 85% | 3 chặng ngữ pháp + Giữ phong độ Part 4 |
| Hùng | 600 | 590 (560–620) | Chưa có điểm mạnh; yếu Từ loại 53% | Câu bị động → Từ loại → Liên từ – Giới từ |
| An | 700 | 785 (760–805) | Mạnh Từ loại 84%, Part 6 80%; đi ngang | 3 chặng ngữ pháp + chặng Từ loại mức Khó |
| Mai | 500 | 670 (585–745), tin cậy thấp | 22 câu, khoảng rất rộng | Liên từ – Giới từ → Từ loại → Thì động từ |

Số liệu lấy từ API ngày 29/09, sau khi A đổi engine (E1) và seed lại persona kèm mục tiêu; thay đổi nếu
tài khoản persona làm thêm bài. Thử vòng lặp nên dùng tài khoản riêng, không dùng persona.

Kho tri thức: 18 câu thử, mục đúng được đưa vào prompt 18/18, câu không liên quan không lấy mục nào.

## 5. Hạn chế (nói rõ khi báo cáo)

1. **Dữ liệu:** ngân hàng 200 câu lấy từ dữ liệu mẫu có bản quyền ETS, chỉ dùng chạy thử; độ khó / chủ đề
   do AI ước lượng, chưa kiểm chứng bằng dữ liệu làm bài. Chủ đề ít câu (vd. So sánh chỉ 1 câu).
2. **Persona là mô phỏng**, sinh theo đúng mô hình IRT nên thiên vị engine Rasch; E1 là kiểm chứng engine
   chạy đúng thiết kế, chưa phải bằng chứng trên người thật.
3. **Mức thành thạo tụt ở 2–3 bài đầu** rồi mới tăng, do θ khởi đầu bằng 0 (hành vi kỳ vọng của mô hình).
4. **Thời gian làm mỗi câu** = thời gian câu hiện trên màn hình: cộng dồn khi quay lại, chia đều giữa các câu
   cùng nhóm, phần nghe phụ thuộc audio, vẫn đếm khi rời tab. Hướng cải tiến: đo tới "đáp án chốt" lần đầu
   (bỏ qua các cú bấm khi đang nghĩ), phát hiện kiểu lỗi "đổi đúng thành sai".
5. **Bảo mật đáp án:** `answer-key` và `/explain` gọi được bằng tài khoản đăng nhập kể cả khi đang thi.
   Chặn hẳn cần practice-svc cấp đáp án theo lượt làm bài.
6. **RAG:** tìm theo ý nghĩa chưa tách tốt quy tắc đúng / sai khi câu hỏi tiếng Anh ngắn; đã bù bằng lấy
   theo nhãn chủ đề của câu và lọc theo Part. Kho 48 mục, còn nhỏ.
7. **LLM:** dùng Gemini bản miễn phí, khoảng 20 lượt / ngày / model, hay quá tải → phải xoay vòng model;
   chất lượng câu trả lời phụ thuộc model còn lượt. Câu trả lời dự phòng khi hết lượt chỉ dựng từ số liệu.
8. **Chưa làm:** Redis cache, CI/CD, monitoring, bộ test tự động (chỉ có unit test mô hình năng lực).

## 6. Hướng phát triển (sau giữa kỳ)
1. Thực nghiệm pre/post có nhóm đối chứng; hiệu chỉnh độ khó bằng dữ liệu thật; chạy lại E1 trên người thật.
2. Ngân hàng tự soạn đủ lớn thay dữ liệu mẫu; AI sinh cả đề theo khung chuẩn (kèm audio), người duyệt.
3. Mini-CAT đầu vào thay bài chẩn đoán cố định; ôn ngắt quãng câu sai; lộ trình có cả chặng theo Part / tốc độ làm bài.
4. Đo thời gian theo đáp án chốt; cấp đáp án theo lượt làm bài.
5. Lưu phiên AI Coach phía server, đánh giá Coach định kỳ; key LLM trả phí cho vận hành thật.
6. Redis, CI/CD, monitoring, test tự động.
