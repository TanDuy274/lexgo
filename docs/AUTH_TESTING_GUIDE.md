# Hướng dẫn Kiểm thử Tích hợp (E2E Integration Testing) — Auth System

Tài liệu này hướng dẫn chi tiết quy trình thiết lập môi trường và thực hiện các kịch bản kiểm thử tích hợp (E2E) nhằm xác thực toàn bộ luồng xử lý của hệ thống Auth trên TOEIC AI Platform.

---

## 🛠 Bước 1: Thiết lập cấu hình biến môi trường (`.env`)

Bạn cần cấu hình các khóa RS256 và môi trường trong file `.env` ở root của project.

1. **Khóa Private Key**: Đọc nội dung file private key của `user-svc` đã sinh ra ở Phase 1.5:
   ```bash
   cat apps/user-svc/keys/private.pem
   ```
   Sau đó, gán toàn bộ nội dung của key (chuyển đổi các dòng mới thành ký tự `\n` trên một dòng hoặc bọc trong dấu nháy kép `""` để docker-compose/dotenv parse đúng) cho biến `JWT_PRIVATE_KEY` trong file `.env` ở root:
   ```env
   JWT_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC..."
   ```

2. **Khóa Public Key**: Đọc nội dung file public key:
   ```bash
   cat apps/user-svc/keys/public.pem
   ```
   Sau đó, cấu hình biến `JWT_PUBLIC_KEY` trong file `.env` ở root:
   ```env
   JWT_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA..."
   ```

3. **Cấu hình thời gian sống (TTL) và Redis**:
   ```env
   JWT_EXPIRES_IN=15m
   REFRESH_TOKEN_EXPIRES_IN_DAYS=7
   REFRESH_TOKEN_GRACE_PERIOD_SECONDS=10
   REDIS_URL=redis://redis:6379
   EMAIL_COOLDOWN_SECONDS=60
   EMAIL_VERIFICATION_EXPIRES_IN_HOURS=24
   ```

---

## 🚀 Bước 2: Khởi chạy Stack Microservices

Nhờ có cấu hình volume map, code dev local sẽ sync thẳng vào container (hoặc build mới nếu bạn chỉnh sửa dependencies):

```bash
# 1. Dọn dẹp containers và volumes cũ (làm sạch cơ sở dữ liệu test)
docker compose down -v

# 2. Khởi động lại toàn bộ các dịch vụ và build
docker compose up -d --build
```

Kiểm tra danh sách các container đang hoạt động bằng lệnh:
```bash
docker compose ps
```
Đảm bảo tất cả các container có trạng thái `running` (hoặc `healthy`).

---

## 🗄 Bước 3: Áp dụng Migrations cho `user-svc`

Do cơ sở dữ liệu vừa được khởi tạo sạch sẽ, bạn cần apply các migrations của `user-svc` để tạo cấu trúc bảng:

```bash
# Thực thi migration trong container user-svc
docker compose exec user-svc npm run migration:run
```

---

## 🧪 Bước 4: Thực hiện các Kịch bản Kiểm thử E2E

Sử dụng Postman, Bruno hoặc Curl để gửi request thông qua cổng `80` (Traefik gateway).

### 1. Đăng ký tài khoản mới (`/api/auth/register`)
* **Endpoint**: `POST http://localhost/api/auth/register`
* **Headers**: `Content-Type: application/json`
* **Body (JSON)**:
  ```json
  {
    "username": "student_test",
    "email": "student@toeic.com",
    "fullName": "Nguyen Van A",
    "password": "Password123!",
    "confirmPassword": "Password123!"
  }
  ```
* **Kỳ vọng**: 
  * Trả về JSON: `{"message": "Vui lòng kiểm tra email để xác minh tài khoản"}`.
  * Kiểm tra logs của container `user-svc` để lấy token xác minh email:
    ```bash
    docker compose logs user-svc
    ```
    *Dòng log kỳ vọng:* `[DEV] Verify email token for student@toeic.com: <rawToken>`

### 2. Thử nghiệm Email Cooldown (Anti-spam)
* Gửi lại request đăng ký trên một lần nữa trong vòng 60 giây.
* **Kỳ vọng**: Trả về mã lỗi `409 Conflict` với thông báo `"Vui lòng đợi trước khi gửi lại email xác minh"`.

### 3. Đăng nhập trước khi xác minh email
* **Endpoint**: `POST http://localhost/api/auth/login`
* **Body (JSON)**:
  ```json
  {
    "usernameOrEmail": "student_test",
    "password": "Password123!"
  }
  ```
* **Kỳ vọng**: Trả về mã lỗi `403 Forbidden` với thông báo `"Vui lòng xác minh email trước khi đăng nhập"`.

### 4. Xác minh email thành công (`/api/auth/verify-email`)
* Lấy giá trị `<rawToken>` thu được ở Bước 1.
* **Endpoint**: `GET http://localhost/api/auth/verify-email?token=<rawToken>`
* **Kỳ vọng**: 
  * Trạng thái phản hồi thành công và tự động redirect về trang login: `http://localhost/login?verified=true` (hoặc cấu hình `FE_URL`).

### 5. Đăng nhập thành công (BFF Cookie Management)
* Gửi lại request đăng nhập ở mục 3.
* **Kỳ vọng**:
  * Trả về thông tin user không kèm JWT:
    ```json
    {
      "user": {
        "id": "...",
        "username": "student_test",
        "fullName": "Nguyen Van A",
        "roles": ["student"]
      }
    }
    ```
  * Response Headers chứa lệnh thiết lập 2 cookies:
    * `access_token`: cookie `httpOnly`, `Secure=false` (cho dev), `SameSite=lax`.
    * `refresh_token`: cookie `httpOnly`, `Secure=false`, `SameSite=strict`, path `/api/auth/refresh`.

### 6. Chặn truy cập Admin Portal (Backend Defense)
* Gửi request đăng nhập với tham số `portal: admin`:
  ```json
  {
    "usernameOrEmail": "student_test",
    "password": "Password123!",
    "portal": "admin"
  }
  ```
* **Kỳ vọng**: Trả về mã lỗi `403 Forbidden` do tài khoản của bạn không có vai trò `admin` hoặc `content_manager`.

### 7. Xoay vòng Refresh Token (RTR) & Grace Period
1. Gửi request làm mới token:
   * **Endpoint**: `POST http://localhost/api/auth/refresh`
   * *(Trình duyệt hoặc Postman sẽ tự đính kèm cookie `refresh_token`)*
   * **Kỳ vọng**: Trả về `200` kèm cookie `access_token` mới và ghi đè cookie `refresh_token` mới.
2. Gửi tiếp 2 đến 3 request refresh song song cùng một lúc (hoặc trong vòng 10 giây).
   * **Kỳ vọng**: Tất cả các request đồng thời vẫn phản hồi thành công `200` và trả về `access_token` mới mà không báo lỗi Replay Attack (Grace Period hoạt động chính xác).
3. Đợi quá 10 giây và thử refresh lại bằng token cũ:
   * **Kỳ vọng**: Server trả về `401 Unauthorized` và xoá bỏ toàn bộ phiên đăng nhập cũ do phát hiện hành vi Replay Attack tiềm ẩn ngoài thời gian ân hạn.

### 8. Đăng xuất tài khoản (`/api/auth/logout`)
* **Endpoint**: `POST http://localhost/api/auth/logout`
* **Kỳ vọng**: 
  * Cookie `access_token` và `refresh_token` bị xoá sạch ở phía Client.
  * Truy cập thử vào `/api/auth/me` sẽ nhận về lỗi `401 Unauthorized`.
