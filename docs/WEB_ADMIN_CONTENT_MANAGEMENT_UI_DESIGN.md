# Thiết kế Giao diện Quản lý Nội dung (Content Management UI/UX)

Tài liệu này trình bày chi tiết kiến trúc giao diện cho Admin dựa trên đặc tả API của `content-svc` (tham khảo `CONTENT_SVC_TESTING_GUIDE.md` và các DTO hiện tại).

## 1. Cấu trúc Routing (Web Admin)

Để tổ chức code khoa học trong Next.js App Router, hệ thống route nên được phân bố như sau:
*   `/dashboard/content/passages`: Quản lý danh sách đoạn văn/bài nghe.
*   `/dashboard/content/questions`: Quản lý danh sách câu hỏi (độc lập & theo passage).
*   `/dashboard/content/tests`: Quản lý danh sách đề thi và Test Builder.
*   `/dashboard/content/vocabulary`: Quản lý các bộ từ vựng chung.

---

## 2. Chi tiết Thiết kế Giao diện (Component Design)

### 2.1. Phân hệ Quản lý Passage (Bài đọc / Nghe)
**Mục đích:** Xử lý `partId`, `typeId`, `content`, `transcript`, và media (`audioUrl`, `imageUrl`).

*   **UI Danh sách (`PassageTable`):**
    *   Hiển thị dạng bảng (Data Table) với cột: ID, Loại (Type), Part, Nội dung rút gọn, Có Audio/Image, Hành động.
    *   Bộ lọc (Filter): Dropdown chọn `Part` (3, 4, 7).
*   **UI Thêm/Sửa (`PassageForm`):**
    *   Sử dụng UI dạng **Sheet (Drawer)** trượt từ bên phải vào để tạo nhanh mà không phải rời trang, hoặc trang riêng biệt nếu nội dung quá dài.
    *   **Trường dữ liệu:**
        *   `partId` & `typeId`: Select/Dropdown.
        *   `content` & `transcript`: Rich Text Editor (ví dụ: TipTap hoặc Quill) vì văn bản TOEIC thường có format.
    *   **Khu vực Upload Media (MinIO Integration):**
        *   Tạo component `<DirectUploadZone />`.
        *   **Luồng:** Chọn file -> Gọi API `GET /api/upload/presigned-url?filename=...` -> Lấy `uploadUrl` -> `PUT` file kèm header `Content-Type` -> Thành công thì gán `objectUrl` vào hidden field `audioUrl` hoặc `imageUrl`.
        *   Cần có Progress Bar hiển thị trạng thái upload.

### 2.2. Phân hệ Quản lý Câu hỏi (Questions)
**Mục đích:** Tạo câu hỏi (kèm đáp án lồng nhau), phê duyệt duyệt và quản lý version.

*   **UI Danh sách (`QuestionTable`):**
    *   Cột: Nội dung câu, Part, Độ khó, Phiên bản (Version), **Trạng thái (Badge: Pending/Approved)**.
*   **UI Thêm/Sửa (`QuestionForm`):**
    *   **Liên kết Passage:** Select component (hỗ trợ search) để gán `passageId` nếu câu hỏi thuộc nhóm.
    *   **Phân loại (Taxonomy):** Multi-select badge cho `grammarTopicIds`, `vocabTopicIds`, `questionFormatIds`.
    *   **Khu vực Đáp án (Choices - Nested Form):**
        *   Luôn render 4 ô input cho A, B, C, D (hoặc cho phép Add thêm tùy format).
        *   Bên cạnh mỗi ô input có **1 Radio Button** để chọn đáp án đúng (binding giá trị boolean `isCorrect`). Sử dụng Radio Group đảm bảo tính duy nhất (chỉ 1 đáp án đúng).
    *   **Giải thích (`explanation`):** Textarea mở rộng.
*   **Tính năng Phê duyệt & Lịch sử:**
    *   **Review Flow:** Nếu user role là `admin` và status câu hỏi là `pending`, hiển thị nổi bật nút **Approve** ở đầu form hoặc trong menu hành động của bảng (gọi PATCH `/questions/:id/review`).
    *   **Version History:** Một nút "History" mở Modal hiển thị danh sách các bản ghi thay đổi (fetch từ `/questions/:id/revisions`).

### 2.3. Phân hệ Quản lý Đề thi (Tests)
**Mục đích:** Tạo khung đề thi và thêm bớt câu hỏi vào đề.

*   **UI Thêm Đề thi Khung (`TestForm`):** 
    *   Nhập Title, chọn Exam Category, Type (mini/full), Duration.
*   **UI Xây dựng Đề thi (`TestBuilder`):**
    *   Đây là một **Split-pane View** (Màn hình chia đôi).
    *   **Cột trái (Ngân hàng câu hỏi):** Hiển thị danh sách câu hỏi đã được Approval, có bộ lọc mạnh theo Part. Có nút `[+]` để add vào đề.
    *   **Cột phải (Đề thi hiện tại):** Danh sách các câu hỏi đã add. 
        *   Hỗ trợ **Kéo-thả (Drag & Drop)** sử dụng thư viện như `dnd-kit` hoặc `react-beautiful-dnd` để sắp xếp thứ tự câu hỏi (order).
    *   **Nút Hành động:** Nút "Xuất bản" (Publish) - Đổi trạng thái từ draft -> published (PATCH `/tests/:id/status`). Disabled nếu cột phải (đề thi) rỗng.

### 2.4. Phân hệ Quản lý Từ vựng (Vocabulary Sets)
*   **UI Danh sách:** Bảng hiển thị các Vocabulary Sets.
*   **UI Chi tiết Set:** 
    *   Sử dụng **Transfer List** (Danh sách chuyển dịch hai bên) hoặc bảng có tính năng chọn nhiều (Checkbox selection) để thêm/xóa `vocabularyIds` vào set.

---

## 3. Tổng hợp các Nguyên tắc UX cần đảm bảo

1. **MinIO Upload Flow:** Mọi thao tác tải file (âm thanh, ảnh minh họa câu hỏi) đều phải xảy ra trực tiếp từ Browser lên MinIO thông qua Presigned URL, tuyệt đối không gửi binary data qua REST API của backend để tránh nghẽn băng thông.
2. **Context-Aware Forms:** Khi tạo một Câu hỏi từ trang chi tiết của một Passage, `passageId` phải được tự động điền (auto-filled) và khóa (disabled) để tránh nhầm lẫn.
3. **Bảo vệ Dữ liệu Nháp:** Các form tạo dữ liệu lớn (như form Câu hỏi có giải thích chi tiết) nên có cơ chế prompt cảnh báo *"Bạn có chắc muốn rời trang?"* nếu user vô tình ấn nút back hoặc tải lại trang khi chưa submit.
4. **Phân quyền UI rõ ràng:** Nút "Approve" câu hỏi phải bị ẩn hoàn toàn (không chỉ disabled) đối với các role không phải `admin`.
