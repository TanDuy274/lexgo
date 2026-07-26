# Hướng dẫn chạy & kiểm thử API `content-svc`

Tài liệu này hướng dẫn cách khởi chạy và thực hiện các kịch bản kiểm thử End-to-End (E2E) cho toàn bộ luồng nghiệp vụ của `content-svc` thông qua API Gateway.

---

## 1. Chuẩn bị môi trường

### 1.1 Khởi động các Container
Đảm bảo tất cả các container của hệ thống đang chạy:
```bash
docker compose up -d
```

### 1.2 Khởi tạo Database & Dữ liệu Taxonomy
Do `content-svc` sở hữu schema riêng (`content_svc`), bạn cần chạy migrations và seed dữ liệu taxonomy (Part, Exam, Topics...) trước khi thực hiện các API khác:

```bash
# Chạy migration để sinh cấu trúc bảng
docker compose exec content-svc npm run migration:run

# Chạy seed dữ liệu danh mục (idempotent - chạy nhiều lần không trùng)
docker compose exec content-svc npm run seed:taxonomy
```

---

## 2. Luồng 1: Upload File (Âm thanh / Hình ảnh) qua MinIO Pre-signed URL

Để tối ưu tài nguyên của microservices, hệ thống sử dụng phương pháp **FE upload trực tiếp lên MinIO qua Pre-signed URL** được cấp bởi `content-svc`.

```mermaid
sequenceDiagram
    autonumber
    FE->>API Gateway: GET /api/upload/presigned-url?filename=part1_q1.mp3&contentType=audio/mpeg
    API Gateway->>content-svc: Forward request (đã dịch Bearer token)
    content-svc-->>FE: Trả về { uploadUrl, objectUrl }
    FE->>MinIO: PUT file trực tiếp lên uploadUrl (với Content-Type khớp)
    FE->>API Gateway: POST /api/questions (body chứa objectUrl vừa nhận)
```

### Bước 1: Lấy Pre-signed URL từ Gateway
*   **Method**: `GET`
*   **URL**: `http://localhost/api/upload/presigned-url?filename=listening_q1.mp3&contentType=audio/mpeg&folder=questions`
*   **Header**: Gửi kèm session cookie hoặc token (bất kỳ role nào).
*   **Response**:
    ```json
    {
      "uploadUrl": "http://localhost:9000/content/questions/a1b2c3d4-e5f6... (URL tạm dùng để upload)",
      "objectUrl": "http://localhost:9000/content/questions/a1b2c3d4-e5f6...mp3 (URL lưu vào DB)"
    }
    ```

### Bước 2: Upload file từ Client
Gửi request trực tiếp lên `uploadUrl` nhận được từ Bước 1:
*   **Method**: `PUT`
*   **URL**: `<uploadUrl>`
*   **Headers**: `Content-Type: audio/mpeg`
*   **Body**: Binary file (hoặc file form-data).

---

## 3. Luồng 2: Quản lý Đoạn thông tin (Passage)

Passage đại diện cho bài đọc hoặc bài nghe nhóm (như Part 3, 4, 7).

### 3.1 Tạo mới Passage
*   **Method**: `POST`
*   **URL**: `http://localhost/api/content-svc/passages`
*   **Role yêu cầu**: `admin` hoặc `content_manager`
*   **Body**:
    ```json
    {
      "partId": 3,
      "typeId": 1, 
      "content": "Questions 1-3 refer to the following conversation...",
      "audioUrl": "http://localhost:9000/content/passages/uuid-audio.mp3",
      "transcript": "Man: Where is the report? Woman: On your desk."
    }
    ```

### 3.2 Lọc danh sách Passages (Có Phân Trang)
*   **Method**: `GET`
*   **URL**: `http://localhost/api/content-svc/passages?partId=3&page=1&limit=10`
*   **Role**: Public / Không cần login.

---

## 4. Luồng 3: Quản lý Câu hỏi (Nested Choice + Versioning + Hidden Key)

### 4.1 Tạo câu hỏi kèm đáp án (Transaction)
Câu hỏi và đáp án được tạo lồng nhau (nested) để tránh dữ liệu mồ côi. Body bắt buộc phải có đúng 1 đáp án đúng (`isCorrect: true`).

*   **Method**: `POST`
*   **URL**: `http://localhost/api/content-svc/questions`
*   **Role**: `admin` hoặc `content_manager`
*   **Body**:
    ```json
    {
      "content": "Where is the report located?",
      "partId": 3,
      "questionTypeId": 2,
      "passageId": "UUID_PASSAGE_VỪA_TẠO",
      "difficulty": "medium",
      "explanation": "The woman stated that the report is on the desk.",
      "choices": [
        { "label": "A", "content": "In the filing cabinet", "isCorrect": false },
        { "label": "B", "content": "On the desk", "isCorrect": true },
        { "label": "C", "content": "Under the chair", "isCorrect": false },
        { "label": "D", "content": "At the reception", "isCorrect": false }
      ],
      "grammarTopicIds": [1],
      "vocabTopicIds": [2],
      "questionFormatIds": [2]
    }
    ```

### 4.2 Kiểm tra phân quyền ẩn đáp án (`isCorrect`)
*   **Kịch bản 1: Học viên hoặc Khách gọi API**
    *   **Lệnh gọi**: `GET http://localhost/api/content-svc/questions/<question_id>` (Không gửi cookie/token)
    *   **Kết quả**: API trả về dữ liệu câu hỏi nhưng **ẩn hoàn toàn key `isCorrect`** trong mảng `choices` để tránh lộ đáp án trước khi làm bài.
*   **Kịch bản 2: Admin/Content Manager gọi API**
    *   **Lệnh gọi**: `GET http://localhost/api/content-svc/questions/<question_id>` (Gửi kèm cookie của admin)
    *   **Kết quả**: API trả về đầy đủ các trường bao gồm `isCorrect` và metadata phê duyệt (`reviewStatus`, `explanation`...).

### 4.3 Cập nhật câu hỏi & Tự động lưu Lịch sử (Versioning)
Khi cập nhật nội dung câu hỏi (`content`, `choices`, `explanation`, `audioUrl`), hệ thống tự động tăng `currentVersionNo` và lưu snapshot bản cũ vào bảng `question_revisions`.

*   **Method**: `PATCH`
*   **URL**: `http://localhost/api/content-svc/questions/<question_id>`
*   **Body**:
    ```json
    {
      "content": "Where is the financial report located?"
    }
    ```
*   **Xem lịch sử phiên bản**: `GET http://localhost/api/content-svc/questions/<question_id>/revisions` (Chỉ Admin/Content Manager).

### 4.4 Phê duyệt câu hỏi (Review Flow)
Câu hỏi mới tạo mặc định ở trạng thái `pending`.
*   **Method**: `PATCH`
*   **URL**: `http://localhost/api/content-svc/questions/<question_id>/review`
*   **Role**: Chỉ `admin`
*   **Body**:
    ```json
    {
      "status": "approved"
    }
    ```

---

## 5. Luồng 4: Thiết lập Đề thi (Tests)

### 5.1 Tạo đề thi bản nháp
*   **Method**: `POST`
*   **URL**: `http://localhost/api/content-svc/tests`
*   **Body**:
    ```json
    {
      "title": "TOEIC Practice Test 01",
      "examId": 1,
      "type": "mini",
      "durationMinutes": 60,
      "questionIds": ["UUID_QUESTION_1", "UUID_QUESTION_2"]
    }
    ```
*   Đề thi tạo xong mặc định ở trạng thái `draft`.

### 5.2 Quản lý câu hỏi trong đề thi
*   **Thêm câu hỏi**: `POST /api/content-svc/tests/<test_id>/questions`
    *   Body: `{ "questionIds": ["UUID_NEW_QUESTION"] }`
*   **Xóa câu hỏi**: `DELETE /api/content-svc/tests/<test_id>/questions/<question_id>`

### 5.3 Xuất bản đề thi (Status Transition Validation)
*   **Quy tắc**: Không cho phép xuất bản đề thi rỗng (chưa có câu hỏi nào).
*   **Method**: `PATCH`
*   **URL**: `http://localhost/api/content-svc/tests/<test_id>/status`
*   **Body**:
    ```json
    {
      "status": "published"
    }
    ```

---

## 6. Luồng 5: Sổ từ vựng cá nhân (Vocabulary Sets)

Hệ thống cho phép admin tạo từ vựng chung, và học viên tự quản lý sổ từ vựng cá nhân của họ.

### 6.1 Học viên tạo bộ từ vựng cá nhân
*   **Method**: `POST`
*   **URL**: `http://localhost/api/content-svc/vocabulary/sets`
*   **Body**:
    ```json
    {
      "name": "Từ vựng Part 5 hay gặp",
      "description": "Các từ vựng về hợp đồng và văn phòng"
    }
    ```

### 6.2 Thêm từ vựng vào bộ
*   **Method**: `POST`
*   **URL**: `http://localhost/api/content-svc/vocabulary/sets/<set_id>/words`
*   **Body**:
    ```json
    {
      "vocabularyIds": ["UUID_TỪ_VỰNG_1", "UUID_TỪ_VỰNG_2"]
    }
    ```

### 6.3 Phân quyền truy cập
*   Học viên chỉ được xem bộ từ vựng do chính họ tạo hoặc bộ từ vựng hệ thống (`createdBy IS NULL`).
*   Nếu học viên khác cố tình lấy chi tiết bộ từ vựng qua `GET /vocabulary/sets/<set_id>`, API sẽ phản hồi lỗi `403 Forbidden`.
