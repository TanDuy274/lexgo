# Nhật ký triển khai Cơ chế Xác thực & Phân quyền (Auth Changes Log)

Tài liệu này ghi nhận toàn bộ các thay đổi mã nguồn đã được thực hiện theo đúng tài liệu thiết kế [AUTH_DESIGN.md](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/docs/AUTH_DESIGN.md) và hướng dẫn triển khai [AUTH_IMPLEMENTATION_GUIDE.md](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/docs/AUTH_IMPLEMENTATION_GUIDE.md).

---

## 📌 Các Phase đã hoàn thành & Commits tương ứng

### 🛠 Phase -1 & Phase 0: Khởi tạo Dependencies & Fix Database Migration
* **Commit**: `feat(user-svc): install auth deps (@node-rs/argon2, ioredis, @nestjs/jwt, class-validator) + add username migration (Phase -1 & 0)`
* **Nội dung chi tiết**:
  * Đã cài đặt các package bảo mật cần thiết cho `apps/user-svc`: `@node-rs/argon2` (sử dụng Rust pre-compiled binaries để tránh lỗi biên dịch native code trên Alpine), `ioredis`, `@nestjs/jwt`, `class-validator`, `class-transformer`.
  * Đã cài đặt packages cho `apps/api-gateway`: `@nestjs/jwt`, `cookie-parser`, `@types/cookie-parser`.
  * Tạo database migration [1784956266159-AddUsernameToUsers.ts](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/apps/user-svc/src/database/migrations/1784956266159-AddUsernameToUsers.ts) để bổ sung cột `username` (UNIQUE + NOT NULL) có cơ chế backfill an toàn cho các user đã có.
  * Bổ sung `/keys/` vào [.gitignore](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/apps/user-svc/.gitignore) để đảm bảo khóa private của thuật toán RS256 không bị commit lên kho mã nguồn.


### 🔄 Phase 1.1: Tái cấu trúc Uauth → Auth
* **Commit**: `refactor(user-svc): rename Uauth* -> Auth* in controller/service/module, fix module imports (Phase 1.1)`
* **Nội dung chi tiết**:
  * Đã đổi tên các class, biến và imports từ `Uauth` sang `Auth` ở các file [auth.controller.ts](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/apps/user-svc/src/modules/auth/auth.controller.ts), [auth.service.ts](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/apps/user-svc/src/modules/auth/auth.service.ts), và [auth.module.ts](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/apps/user-svc/src/modules/auth/auth.module.ts).
  * Đồng thời điều chỉnh tên class import trong [app.module.ts](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/apps/user-svc/src/app.module.ts) cho khớp với code export thực tế.

### 🗄 Phase 1.2 – 1.4: Cập nhật & Thêm mới Entities (OAuth + Verification)
* **Commit**: `feat(user-svc): add OAuthAccount, EmailVerificationToken entities + update User/RefreshToken entities + migration (Phase 1.2-1.4)`
* **Nội dung chi tiết**:
  * **User Entity**: Cập nhật cột `passwordHash` thành nullable (cho phép tài khoản chỉ đăng nhập qua Google OAuth) và thêm quan hệ 1-N với `OAuthAccount`.
  * **RefreshToken Entity**: Bổ sung cột `usedAt` và `replacedByTokenHash` để thiết lập cơ chế **Grace Period** chống race conditions khi reload trình duyệt song song.
  * **OAuthAccount Entity**: [oauth-account.entity.ts](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/apps/user-svc/src/modules/auth/entities/oauth-account.entity.ts) lưu trữ liên kết tài khoản Google OAuth.
  * **EmailVerificationToken Entity**: [email-verification-token.entity.ts](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/apps/user-svc/src/modules/auth/entities/email-verification-token.entity.ts) lưu mã token hash dùng một lần xác minh email đăng ký.
  * Tạo database migration [1784956266160-AddOAuthAndEmailVerification.ts](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/apps/user-svc/src/database/migrations/1784956266160-AddOAuthAndEmailVerification.ts).

### 🔑 Phase 1.5 – 1.8: Logic Auth hoàn chỉnh ở `user-svc` (RS256)
* **Commit**: `feat(user-svc): RS256 keypair setup + full AuthService (register/login/google/refresh with grace period/logout) + AuthModule RS256 (Phase 1.5-1.8)`
* **Nội dung chi tiết**:
  * Sinh cặp khóa bất đối xứng RSA 2048 để phục vụ ký mã thông báo bằng thuật toán `RS256`.
  * Implement logic AuthService:
    * `register()`: hash password bằng `@node-rs/argon2`, tạo token xác minh email, lưu cache cooldown trong Redis trong 60 giây để tránh email spamming.
    * `verifyEmail()`: kích hoạt tài khoản.
    * `login()`: hỗ trợ login bằng email hoặc username, phòng thủ backend ngăn chặn `student` truy cập `admin portal` bằng cách xác thực vai trò (`roles`).
    * `loginWithGoogleProfile()`: tự động liên kết nếu trùng email đăng ký, tạo mới user nếu chưa tồn tại.
    * `refresh()`: xử lý xoay vòng Refresh Token (RTR) kết hợp Grace Period 10s. Trả về `rawRefreshToken: null` cho các request trùng lặp để gateway không ghi đè cookie cũ.
    * `logout()`: thu hồi refresh token trong cơ sở dữ liệu.
  * Thiết lập cấu hình JwtModule RS256 và kích hoạt `ValidationPipe` toàn cục trong [main.ts](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/apps/user-svc/src/main.ts).

### 🌐 Phase 2: Gateway BFF & Cookie Management
* **Commit**: `feat(api-gateway): implement JwtAuthGuard, BFF cookie AuthController, and Public decorator (Phase 2)`
* **Nội dung chi tiết**:
  * **JwtAuthGuard**: Đọc cookie `access_token`, verify bằng RS256 Public Key và tự động chuyển đổi thành header `Authorization: Bearer <token>` để forward xuống các downstream microservices.
  * **AuthController BFF**: 
    * `login` / `refresh`: set cookie `access_token` và `refresh_token` dưới dạng **httpOnly, Secure, SameSite=lax/strict**.
    * `logout`: xoá sạch auth cookies.
    * `me`: trả về thông tin user trích xuất từ JWT payload.
  * **Public Decorator**: Đánh dấu các endpoint public như đăng nhập, đăng ký để bypass qua JwtAuthGuard.
  * Kích hoạt `cookie-parser` trong gateway [main.ts](file:///d:/Nam_4_2025_2026/KhoaLuan/lexgo/apps/api-gateway/src/main.ts).

### 🛡 Phase 3: JWT Verification cho NestJS Downstream Services
* **Commit 1**: `feat(content-svc): implement JwtAuthGuard, RolesGuard and Roles decorator (Phase 3)`
* **Commit 2**: `feat(practice-svc): implement JwtAuthGuard, RolesGuard and Roles decorator (Phase 3)`
* **Nội dung chi tiết**:
  * Tạo `JwtAuthGuard` để trích xuất và xác thực token JWT RS256 nhận từ Gateway thông qua Header `Authorization: Bearer <token>`.
  * Tạo `Roles` decorator và `RolesGuard` để kiểm tra phân quyền truy cập endpoint (RBAC).
  * Tạo global `AuthModule` đăng ký `JwtModule` với public key.
  * Điều chỉnh import các module bị gõ sai tên trong `AppModule` của cả 2 service (`UquestionsModule`, `UtaxonomyModule`...) giúp code build thành công.

### 🐍 Phase 4: JWT Verification cho Python Services (FastAPI)
* **Commit 1**: `feat(analytics-svc): verify JWT using PyJWT and cryptography (Phase 4)`
* **Commit 2**: `feat(ai-svc): verify JWT using PyJWT and cryptography (Phase 4)`
* **Nội dung chi tiết**:
  * Thêm `pyjwt[crypto]` và `cryptography` vào requirements.txt của cả 2 service.
  * Viết module `app/core/auth.py` chứa dependency function `get_current_user` để đọc Authorization header, kiểm tra tiền tố Bearer, giải mã và verify chữ ký RS256 bằng `JWT_PUBLIC_KEY` cấu hình trên hệ thống.

---
*Tài liệu này đánh dấu trạng thái sẵn sàng để mở Pull Request và tiến hành kiểm thử tích hợp (Phase 5).*
