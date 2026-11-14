# Thiết kế Authentication & Authorization

## TOEIC AI Platform — user_svc + api-gateway

---

## 0. Mục tiêu & Phạm vi

Tài liệu này chốt phương án cuối cùng cho toàn bộ luồng xác thực/phân quyền, dùng làm tham chiếu khi code `user-svc` và `api-gateway`, đồng thời là tài liệu bổ sung cho phần ADD (Architecture Design Document) của khóa luận.

**Trong phạm vi:**
- Đăng ký bằng username/fullname/email/password + xác minh email.
- Đăng nhập bằng username-hoặc-email + password.
- Đăng nhập bằng Google OAuth 2.0.
- Refresh token, logout.
- Phân quyền (RBAC) dùng chung cho 2 frontend: `web-client` (học viên) và `web-admin` (quản trị).
- Rate limiting cơ bản chống brute-force.

**Ngoài phạm vi (ghi nhận là hướng mở rộng, không code trong khóa luận):**
- Quên mật khẩu / đổi mật khẩu qua email (dùng lại đúng pattern token của phần verify email, xem mục 9).
- 2FA/MFA.
- SSO với hệ thống ngoài.
- **JWKS endpoint động** (`/auth/jwks.json` + cache public key ở từng service) — chỉ có giá trị khi có bên thứ ba/client ngoài tầm kiểm soát cần verify token độc lập, hoặc cần xoay vòng key định kỳ không muốn restart service. Ở quy mô 5 service tự deploy trong 1 `docker-compose`, phân phối public key qua biến môi trường tĩnh (mục 3, 13) đã đạt được lợi ích cốt lõi (service khác không tự ký được token giả) mà không cần thêm hạ tầng.
- **Tối ưu DB cho Refresh Token Rotation** (connection pooling riêng, cache layer...) — với tải demo khóa luận (vài chục user), `autovacuum` mặc định của Postgres xử lý thừa sức lượng dead rows phát sinh từ rotation. Chỉ cần lưu ý nếu sau này scale thật.

---

## 1. Tổng quan kiến trúc

`api-gateway` đóng vai trò **BFF (Backend For Frontend)** cho phần auth — không chỉ forward mù như các route nghiệp vụ khác.

```
┌────────────┐        ┌────────────┐
│ web-client │        │ web-admin  │
└─────┬──────┘        └─────┬──────┘
      │  (cookie httpOnly, cùng origin http://localhost)
      └───────────────┬─────────────┘
                       ▼
                 ┌───────────┐
                 │  Traefik  │  (public entrypoint, port 80)
                 └─────┬─────┘
                       │ /api/*
                       ▼
              ┌──────────────────┐
              │   api-gateway     │  ← BFF: set/đọc cookie,
              │  (NestJS)         │    dịch cookie ↔ Bearer header
              └────┬─────────┬───┘
                   │ REST     │ REST (Bearer header, JWT verify cục bộ)
                   ▼          ▼
             ┌──────────┐  ┌─────────────────────────┐
             │ user-svc │  │ content-svc/practice-svc/│
             │          │  │ analytics-svc/ai-svc     │
             └────┬─────┘  └──────────────────────────┘
                  ▼
             PostgreSQL (schema user_svc)
             Redis (rate-limit / lockout — tùy chọn)
```

**Nguyên tắc phân chia trách nhiệm:**
- `user-svc`: toàn bộ business logic auth (hash password, tạo/kiểm token, gọi email, verify Google profile). Trả **JSON thuần** qua REST nội bộ, không biết gì về cookie. **Là nơi DUY NHẤT giữ private key để ký JWT** (xem mục 3 — RS256).
- `api-gateway`: **duy nhất nơi biết đến cookie**. Nhận JSON token từ `user-svc` → set `Set-Cookie`. Nhận cookie từ browser → đọc, gắn `Authorization: Bearer <token>` → forward sang service tương ứng.
- `content-svc`/`practice-svc`/`analytics-svc`/`ai-svc`: không đổi gì — vẫn dùng `JwtStrategy` đọc `Authorization: Bearer` như thiết kế ban đầu (ADR-1: xác thực stateless, tự verify JWT cục bộ, không gọi mạng sang `user-svc`). Chỉ giữ **public key**, không có khả năng tự ký token.

> **Lưu ý DX khi dev local:** `JwtStrategy` ở mỗi service nên chấp nhận **cả 2 nguồn** — cookie (khi gọi qua `api-gateway`) **và** `Authorization: Bearer` header (khi dev/test 1 service riêng lẻ qua Postman, không cần giả lập cookie/Gateway). `passport-jwt` hỗ trợ khai báo nhiều `ExtractJwt` nguồn cùng lúc, không tốn công thêm.

---

## 2. Data Model

### 2.1. `users` (cập nhật so với bản gốc)

```sql
-- password_hash: NULLABLE — user chỉ đăng nhập Google không có password local
password_hash VARCHAR NULL
```

### 2.2. `oauth_accounts` (bảng mới)

```sql
CREATE TABLE user_svc.oauth_accounts (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES user_svc.users(id) ON DELETE CASCADE,
    provider       VARCHAR(20) NOT NULL,        -- 'google' — mở rộng thêm provider chỉ cần thêm giá trị
    provider_uid   VARCHAR NOT NULL,             -- "sub" trả về từ Google
    provider_email VARCHAR,
    created_at     TIMESTAMP DEFAULT now(),
    UNIQUE (provider, provider_uid)
);
CREATE INDEX idx_oauth_accounts_user_id ON user_svc.oauth_accounts(user_id);
```

### 2.3. `refresh_tokens` (đã có trong schema gốc — bổ sung cột cho Grace Period)

```sql
-- Đã có: id, user_id, token_hash, expires_at, created_at
CREATE UNIQUE INDEX idx_refresh_tokens_token_hash ON user_svc.refresh_tokens(token_hash);
-- UNIQUE trên token_hash để endpoint /auth/refresh tra thẳng theo token,
-- không cần FE gửi kèm userId (vì giờ FE không còn giữ token nữa, chỉ có cookie).

-- BỔ SUNG cho Refresh Token Rotation Grace Period (mục 7):
ALTER TABLE user_svc.refresh_tokens ADD COLUMN used_at TIMESTAMP NULL;
ALTER TABLE user_svc.refresh_tokens ADD COLUMN replaced_by_token_hash VARCHAR NULL;
-- used_at NULL              → token còn "sống", chưa dùng lần nào
-- used_at != NULL            → đã dùng để đổi lấy token mới; vẫn giữ lại (KHÔNG xoá ngay)
--                              trong vòng grace period (mặc định 10s) để trả lại đúng cặp token
--                              đã sinh ra cho request refresh trùng lặp, tránh false-positive replay attack
-- replaced_by_token_hash     → trỏ tới token mới đã phát hành thay thế, dùng để trả lại đúng
--                              cặp token khi có request refresh trùng lặp trong grace period
```

### 2.4. `email_verification_tokens` (bảng mới)

```sql
CREATE TABLE user_svc.email_verification_tokens (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES user_svc.users(id) ON DELETE CASCADE,
    token_hash  VARCHAR NOT NULL UNIQUE,
    expires_at  TIMESTAMP NOT NULL,     -- 24h kể từ lúc tạo
    created_at  TIMESTAMP DEFAULT now()
);
```

> **Quyết định thiết kế:** tách bảng riêng cho từng loại token (`refresh_tokens`, `email_verification_tokens`) thay vì gộp chung 1 bảng `user_tokens(type, ...)`. Lý do: mỗi loại token có vòng đời/quy tắc hết hạn khác nhau (refresh: 7 ngày + rotate liên tục; verify email: 24h + dùng 1 lần), tách riêng giúp query và index rõ ràng hơn, đúng tinh thần chuẩn hóa đã theo xuyên suốt schema gốc. Nếu sau này thêm "quên mật khẩu", tạo thêm bảng `password_reset_tokens` theo đúng pattern này — không cần thiết kế lại gì.

---

## 3. Chiến lược Token & Cookie

| Cookie | httpOnly | Secure | SameSite | Path | TTL |
|---|---|---|---|---|---|
| `access_token` | ✅ | ✅ (prod) | Lax | `/` | 15 phút |
| `refresh_token` | ✅ | ✅ (prod) | Strict | `/api/auth/refresh` | 7 ngày |

- `access_token`/`refresh_token`: **JS không đọc được** (httpOnly) → miễn nhiễm việc bị đánh cắp qua lỗ hổng XSS.
- `refresh_token` giới hạn `Path=/api/auth/refresh` → trình duyệt chỉ gửi cookie này khi gọi đúng endpoint refresh, không bị gửi kèm ở mọi request (giảm diện tấn công).
- Không có cookie `csrf_token` (thiết kế ban đầu dự kiến double-submit cookie, khi làm thật đã bỏ — xem mục 3.2).
- Do `web-client`, `web-admin`, `api-gateway` cùng origin (`http://localhost`, phân biệt bằng path nhờ Traefik) → cookie set 1 lần dùng chung cho cả 2 FE app, không có vấn đề CORS.

### 3.1. Ký JWT bằng RS256 (bất đối xứng) thay vì HS256 (khóa chung)

**Vấn đề với HS256:** toàn bộ 5 service dùng chung 1 `JWT_SECRET` để verify token — nếu 1 service có bề mặt tấn công lớn hơn (vd `practice-svc`, `ai-svc` gọi LLM ngoài) bị khai thác RCE, kẻ tấn công đọc được `JWT_SECRET` từ biến môi trường và **tự ký token giả với quyền `admin`**, chiếm quyền toàn hệ thống.

**Giải pháp:** RS256 — `user-svc` giữ **private key**, chỉ dùng để ký token khi login/refresh. Các service còn lại chỉ giữ **public key**, chỉ đủ để verify chữ ký, không thể tự ký token mới. Dù 1 service bị lộ public key, kẻ tấn công vẫn không giả mạo được token.

**Cách phân phối key — dùng biến môi trường tĩnh, KHÔNG dựng JWKS endpoint:** vì toàn bộ service tự deploy trong cùng 1 `docker-compose`, không có bên thứ ba nào cần verify token độc lập, nên không cần trả giá thêm độ phức tạp của JWKS (endpoint public, cache, xử lý key rotation). Sinh 1 cặp key RSA khi setup dự án, đưa private key vào `.env` của `user-svc`, public key vào `.env` của các service còn lại (xem mục 13).

### 3.2. CSRF — cookie SameSite + kiểm tra Origin (cách làm thực tế)

Thiết kế ban đầu có double-submit cookie (`csrf_token` + header `X-CSRF-Token`) và kiểm tra `Origin`/`Referer` theo `FE_URL`. Khi làm thật **bỏ double-submit token**, chống CSRF bằng 2 lớp:
- `access_token` `SameSite=Lax`: trình duyệt không gửi cookie này kèm request `POST/PUT/PATCH/DELETE` hay `fetch` khởi phát từ site khác, nên trang lạ không gọi API thay học viên được. `refresh_token` `SameSite=Strict` và chỉ gửi tới `/api/auth/refresh`.
- 2 web app và gateway cùng origin (Traefik phân theo path), CORS của gateway chỉ mở cho `localhost:3000–3002` (chạy dev ngoài Docker).
- **Kiểm tra `Origin`** ở gateway (`src/common/middleware/origin-check.middleware.ts`, chạy trước mọi route): `POST/PUT/PATCH/DELETE` có `Origin` (không có thì xét `Referer`) mà host khác host của request, khác host của `APP_PUBLIC_URL` / `PUBLIC_BASE_URL` / `CSRF_ALLOWED_ORIGINS`, thì trả **403**. Next dev server `localhost:3000–3002` chỉ được phép khi `NODE_ENV` khác `production`. `Origin: null` bị chặn. Request không có cả `Origin` lẫn `Referer` được cho qua: trình duyệt luôn gửi `Origin` với các method này, nên đó là client không phải trình duyệt (script seed, curl), vốn không mang cookie của nạn nhân. Lớp này chặn cả trường hợp SameSite không chặn: trang ở một subdomain khác cùng site. Tắt khi gỡ lỗi: `CSRF_ORIGIN_CHECK=false`.

---

## 4. Luồng: Đăng ký (Register) + Xác minh email

```mermaid
sequenceDiagram
    participant FE as web-client
    participant GW as api-gateway
    participant US as user-svc
    participant Redis
    participant Mail as SMTP (Mailtrap/dev)

    FE->>GW: POST /api/auth/register {username, fullName, email, password, confirmPassword}
    GW->>US: POST /internal/auth/register (forward JSON)
    US->>US: Validate trùng username/email
    US->>Redis: Kiểm tra key mail-cooldown:<email>
    alt Key đã tồn tại (mới gửi email trong 60s gần đây)
        US-->>GW: 429 Too Many Requests
        GW-->>FE: 429 "Vui lòng đợi trước khi gửi lại email"
    else Chưa có cooldown
        US->>US: argon2.hash(password)
        US->>US: Tạo user (status = pending_verify)
        US->>US: Tạo email_verification_token (lưu hash, TTL 24h)
        US->>Redis: SET mail-cooldown:<email> EX 60
        US->>Mail: Gửi email chứa link APP_PUBLIC_URL/verify-email?token=...
        US-->>GW: 201 { message: "Vui lòng kiểm tra email" }
        GW-->>FE: 201 (KHÔNG set cookie — user chưa active)
    end

    Note over FE: User click link trong email
    FE->>GW: GET /api/auth/verify-email?token=xxx
    GW->>US: GET /internal/auth/verify-email?token=xxx
    US->>US: So khớp hash, kiểm tra hạn, set status = active
    US-->>GW: 200 { verified: true }
    GW-->>FE: Redirect về trang login
```

**Quy tắc validate DTO `RegisterDto`:**
- `username`: 3-50 ký tự, chỉ chữ/số/`_`.
- `fullName`: bắt buộc.
- `email`: đúng định dạng.
- `password`: 8-72 ký tự (72 = giới hạn của thuật toán hash), có ít nhất 1 chữ + 1 số.
- `confirmPassword`: phải khớp `password` (custom validator).

**Trạng thái tài khoản:** `pending_verify` → (click email) → `active`. Đăng nhập bị chặn nếu vẫn ở `pending_verify` (thông báo rõ "vui lòng xác minh email", có thể có nút "gửi lại email xác minh").

---

## 5. Luồng: Đăng nhập (username/email + password)

```mermaid
sequenceDiagram
    participant FE as web-client / web-admin
    participant GW as api-gateway
    participant US as user-svc

    FE->>GW: POST /api/auth/login {identifier, password}
    GW->>GW: Kiểm tra rate limit (throttler theo IP)
    GW->>US: POST /internal/auth/login
    US->>US: Tìm user theo email (nếu chứa "@") hoặc username
    US->>US: Kiểm tra status (banned/pending_verify → reject)
    US->>US: argon2.verify(password)
    US->>US: Phát hành access_token (JWT, chứa claim roles) + refresh_token (random, lưu hash)
    US-->>GW: 200 { accessToken, refreshToken, user: {id, username, fullName, roles} }
    GW->>GW: Set-Cookie access_token, refresh_token
    GW-->>FE: 200 { user: {id, username, fullName, roles} }  ← KHÔNG trả token trong body
```

**Payload JWT (`access_token`):**
```json
{
  "sub": "<user_id>",
  "username": "hau123",
  "roles": ["student"],
  "permissions": ["practice.submit"],
  "iat": ...,
  "exp": ...
}
```
→ Claim `roles` và `permissions` được nhúng thẳng vào token để mọi service (kể cả `content-svc`, `practice-svc`...) biết quyền của user **mà không cần gọi lại `user-svc`** — đúng nguyên tắc xác thực stateless đã chốt từ đầu (ADR-1). `permissions` là hợp quyền của các vai trò theo ma trận vai trò–quyền lúc cấp token (mục 10.1).

**Lỗi trả về:** dùng chung 1 thông báo "Sai thông tin đăng nhập" cho cả trường hợp sai username/email lẫn sai password — tránh lộ thông tin tài khoản nào tồn tại (chống user-enumeration).

---

## 6. Luồng: Đăng nhập Google (OAuth 2.0)

```mermaid
sequenceDiagram
    participant FE as web-client
    participant GW as api-gateway
    participant Google
    participant US as user-svc

    FE->>GW: GET /api/auth/google?next=/...  (điều hướng, không phải fetch)
    GW->>GW: Lưu state + next vào cookie google_oauth (httpOnly, 10 phút)
    GW->>Google: Redirect tới Google consent screen (kèm state)
    Google-->>GW: Redirect về /api/auth/google/callback?code=xxx
    GW->>GW: So state với cookie (sai → /login?error=google_failed)
    GW->>Google: Đổi code lấy access token, đọc userinfo (bắt buộc email_verified)
    GW->>US: POST /auth/google-login + x-internal-secret {providerUid, email, fullName, avatarUrl}
    US->>US: Tìm oauth_accounts theo (provider, providerUid)
    alt Đã từng login Google trước đây
        US->>US: Lấy user đã liên kết
    else Chưa từng — kiểm tra email đã có tài khoản local chưa
        alt Email đã tồn tại (đăng ký local trước đó)
            US->>US: Liên kết oauth_accounts vào user đó (KHÔNG tạo user mới)
            US->>US: Nếu user đang pending_verify → active, xoá mật khẩu + mọi phiên cũ
        else Email chưa tồn tại
            US->>US: Tạo user mới (status=active, password_hash=null, username tự sinh)
            US->>US: Tạo oauth_accounts liên kết
        end
    end
    US->>US: Phát hành access_token + refresh_token (giống luồng login thường)
    US-->>GW: 200 { accessToken, refreshToken, user }
    GW->>GW: Set-Cookie (giống luồng login thường)
    GW-->>FE: Redirect về APP_PUBLIC_URL + next (đã có cookie, không lộ token qua URL)
```

**Cài đặt:** gateway tự gọi OAuth 2.0 của Google bằng `HttpService` (không dùng passport), bật khi có `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` (`GET /api/auth/google/enabled` cho trang đăng nhập biết có hiện nút không). Redirect URI = `APP_PUBLIC_URL/api/auth/google/callback` (hoặc `GOOGLE_CALLBACK_URL`). Lỗi trả về `/login?error=google_cancelled | google_failed | google_unverified | google_banned | google_unavailable`.

**Tài khoản chưa xác minh email:** mật khẩu của tài khoản `pending_verify` có thể do người khác đặt (đăng ký trước bằng email của nạn nhân). Khi liên kết Google vào tài khoản đó, user-svc xoá mật khẩu và mọi phiên cũ; chủ thật đặt lại mật khẩu ở trang Tài khoản. Bảo vệ này chỉ có khi `EMAIL_VERIFICATION_REQUIRED=true`.

**Lưu ý:** vì Google luôn trả `email` đã được Google xác minh (`email_verified=true` ngầm định với luồng OAuth chuẩn), việc tự động liên kết tài khoản theo email là an toàn — không có rủi ro ai đó giả mạo email người khác qua Google OAuth.

---

## 7. Luồng: Refresh Token (có Grace Period chống Race Condition)

**Vấn đề cần giải quyết:** khi FE gửi nhiều request song song lúc `access_token` vừa hết hạn (vd F5 dashboard tải đồng thời user info + danh sách test + thống kê), nhiều request cùng 401 → nhiều lời gọi `/auth/refresh` song song cùng dùng 1 refresh token cũ. Nếu xoá token ngay sau lần dùng đầu tiên, request thứ 2 sẽ bị coi là **replay attack** và bị logout oan — đây là lỗi thật, không phải rủi ro lý thuyết.

**Giải pháp — Grace Period:** khi refresh token được dùng, **không xoá ngay** — chỉ đánh dấu `used_at = now()` và ghi `replaced_by_token_hash`. Trong 10 giây kể từ đó, nếu có request refresh khác gửi đúng token đã dùng này, trả lại **chính cặp token mới đã sinh ra ở lần dùng đầu tiên** thay vì coi là replay attack. Sau 10 giây (hoặc sau khi grace period kết thúc), nếu vẫn có ai gửi lại token đã dùng, mới thực sự coi là replay attack và vô hiệu hoá toàn bộ session.

```mermaid
sequenceDiagram
    participant FE
    participant GW as api-gateway
    participant US as user-svc

    Note over FE: access_token hết hạn (401 từ 1 API bất kỳ)
    par 2 request song song cùng lúc (vd F5 dashboard)
        FE->>GW: POST /api/auth/refresh (request A)
        FE->>GW: POST /api/auth/refresh (request B)
    end
    GW->>US: forward request A
    US->>US: Tra token_hash → used_at = NULL (còn sống)
    US->>US: Đánh dấu used_at=now(), tạo token mới, ghi replaced_by_token_hash
    US-->>GW: 200 { accessToken mới, refreshToken mới }
    GW->>GW: Set-Cookie (request A)

    GW->>US: forward request B (cùng token cũ với A)
    US->>US: Tra token_hash → used_at != NULL nhưng còn trong grace period (10s)
    US->>US: Trả lại ĐÚNG cặp token đã sinh ra ở request A (không tạo mới, không báo lỗi)
    US-->>GW: 200 { accessToken mới (giống A), refreshToken mới (giống A) }
    GW->>GW: Set-Cookie (request B, ghi đè cùng giá trị)

    Note over FE: Cả 2 request đều thành công, KHÔNG bị logout oan
```

**Ngoài grace period ở Backend, FE cũng nên có 1 lớp tối ưu bổ trợ (client-side request queue):** interceptor axios/fetch giữ các request khác vào hàng đợi khi phát hiện 401, chỉ gửi **1 lần duy nhất** `/auth/refresh`, các request còn lại đợi kết quả rồi tự retry — giảm số lần gọi `/refresh` không cần thiết trong cùng 1 tab. Lưu ý: cơ chế này **không thay thế** được Grace Period ở Backend vì không xử lý được trường hợp nhiều tab trình duyệt cùng hết hạn token 1 lúc (mỗi tab có JS runtime riêng) — 2 lớp bổ trợ cho nhau, không phải chọn 1 trong 2.

FE nên có 1 lớp interceptor (axios/fetch wrapper) dùng chung cho cả `web-client` và `web-admin`: bắt lỗi `401` → gọi `/api/auth/refresh` → nếu thành công, retry lại request gốc; nếu thất bại (refresh cũng hết hạn thật, ngoài grace period) → redirect về trang login.

---

## 8. Luồng: Đăng xuất (Logout)

```
FE → POST /api/auth/logout
GW → đọc refresh_token từ cookie → US: xoá dòng tương ứng trong refresh_tokens
GW → xoá cả 3 cookie (Set-Cookie với Max-Age=0)
```

---

## 9. Hướng mở rộng (không code trong khóa luận, nhưng thiết kế đã chừa sẵn chỗ)

**Quên mật khẩu: đã làm (05/10).** Lặp lại pattern của `email_verification_tokens`:
- Bảng `password_reset_tokens` (chỉ lưu SHA-256 của token, mỗi user tối đa 1 token, hết hạn `PASSWORD_RESET_EXPIRES_IN_MINUTES`, mặc định 30 phút).
- `POST /auth/forgot-password { email }`: luôn trả cùng một thông báo dù email có tồn tại hay không (chống dò tài khoản); cooldown `reset-cooldown:<email>` 60 s; gửi mail chứa `APP_PUBLIC_URL/reset-password?token=…` (chưa cấu hình mail thì in link ra log user-svc).
- `POST /auth/reset-password { token, password, confirmPassword }`: token dùng một lần; đặt mật khẩu mới (Argon2id), **xóa mọi refresh token** của tài khoản (đăng xuất mọi thiết bị), xóa bộ đếm đăng nhập sai; tài khoản đang `pending_verify` được kích hoạt (mở link trong mail đã chứng minh sở hữu email). Không tự đăng nhập.
- Tài khoản chỉ đăng nhập Google (chưa có mật khẩu) cũng đặt được mật khẩu theo cách này.
- web-client: trang `/forgot-password`, `/reset-password?token=`; link "Quên mật khẩu?" ở trang đăng nhập của cả web-client và web-admin.

---

## 10. Vai trò & Phân quyền (RBAC) cho 2 Frontend

**Nguyên tắc cốt lõi: 1 danh tính (identity) duy nhất — Authentication dùng chung, Authorization theo từng app.**

```
                 user-svc (1 nơi duy nhất phát hành token)
                          │
     JWT chứa claim "roles" + "permissions" (ma trận vai trò–quyền)
                          │
         cookie dùng chung (cùng origin, set bởi api-gateway)
                          │
        ┌─────────────────┴─────────────────┐
        ▼                                     ▼
   web-client                            web-admin
   Ai login xong cũng vào được      Sau login, FE tự check claim "permissions":
   (route guard chỉ cần             - có admin.portal → cho vào, menu theo quyền
    "đã đăng nhập")                  - không có → chặn UI, báo "không có quyền"
```

**Quan trọng — phân biệt rõ 2 lớp:**

| Lớp | Vai trò | Có phải bảo mật thật không? |
|---|---|---|
| **FE (web-admin check role sau login)** | UX — không hiện giao diện admin cho sai người | ❌ KHÔNG — chỉ là trải nghiệm, FE luôn có thể bị bypass (sửa code JS, gọi API trực tiếp) |
| **Backend (`PermissionsGuard` + `@Permissions(...)` trên từng endpoint, `require_permission` ở FastAPI)** | Chặn thật sự | ✅ CÓ — đây là lớp duy nhất đáng tin cậy |

→ Mọi endpoint quản trị (duyệt câu hỏi, quản lý user, xem toàn bộ analytics...) ở mọi service đều phải kiểm claim `permissions` trong JWT, **bất kể request tới từ `web-admin` hay bất kỳ đâu khác** (Postman, script...). Không được giả định "request tới `content-svc` chắc chắn đã qua kiểm tra ở `web-admin`".

### 10.1. Ma trận vai trò–quyền (RBAC theo quyền, làm 09/11)

Mỗi tài khoản có vai trò (`user_roles`), mỗi vai trò có một tập quyền (`role_permissions`). Code chỉ kiểm **quyền**, không kiểm tên vai trò, nên đổi việc vai trò nào được làm gì không cần sửa code: admin tick ở web-admin **Hệ thống → Phân quyền**.

- **Danh mục quyền** do migration `SeedPermissions` của user-svc nạp (kèm ma trận mặc định giữ đúng phân quyền trước đó). Thêm quyền mới: viết migration mới và nhớ gán cho `admin`.
- **Cấp token:** user-svc tính hợp quyền của các vai trò, chép vào claim `permissions`. Ma trận vừa sửa có hiệu lực từ lần cấp / refresh token kế tiếp (tối đa `JWT_EXPIRES_IN` = 15 phút).
- **Kiểm quyền:** NestJS `@Permissions('a', 'b')` + `PermissionsGuard` (đủ **một** trong các quyền); FastAPI `require_permission(...)` / `has_permission(...)` (`app/core/auth.py`). Quyền cũng quyết định dữ liệu thấy được bên trong service (đề nháp, đáp án, từ chờ duyệt…).
- **Token cũ** (cấp trước khi có claim `permissions`): JWT guard của mọi service trả **401** để client tự gọi `/auth/refresh`, thay vì 403 như mất quyền.
- **Chống leo thang:** hàng `admin` của ma trận cố định (không sửa được); `role.manage` chỉ admin giữ, không cấp cho vai trò khác; chỉ admin được gán / gỡ vai trò admin và khóa / mở khóa tài khoản admin (kể cả khi vai trò khác được cấp `user.manage`).
- **Nhật ký:** `PUT /roles/:id/permissions` đi qua `AuditInterceptor` (ghi nguyên danh sách quyền mới); tài khoản được cấp `admin.portal` cũng được ghi nhật ký như nhân sự.

| Quyền | Ý nghĩa | admin | content_manager | student |
|---|---|:-:|:-:|:-:|
| `admin.portal` | Đăng nhập cổng quản trị (FR-5) | ✓ | ✓ | |
| `question.manage` | Soạn / sửa / xóa câu hỏi, đoạn văn, nhóm câu; tải media | ✓ | ✓ | |
| `question.review` | Duyệt / từ chối câu hỏi, đoạn văn | ✓ | | |
| `test.manage` | Tạo, sửa, ráp, xóa đề; xem đề nháp | ✓ | ✓ | |
| `test.publish` | Publish, phát hành, lưu trữ đề | ✓ | ✓ | |
| `vocabulary.manage` | Soạn / sửa / xóa từ vựng, bộ từ hệ thống | ✓ | ✓ | |
| `vocabulary.review` | Duyệt từ vựng | ✓ | | |
| `taxonomy.manage` | Quản lý phân loại | ✓ | ✓ | |
| `knowledge_base.manage` | Kho tri thức RAG | ✓ | ✓ | |
| `ai.generate` | Sinh bằng AI, AI hỗ trợ soạn câu | ✓ | ✓ | |
| `learner.view` | Xem dữ liệu học tập của học viên khác | ✓ | ✓ | |
| `analytics.view` | Số liệu toàn nền tảng | ✓ | | |
| `practice.submit` | Nộp bài làm thật (vào thống kê) | | | ✓ |
| `user.view` / `user.manage` | Xem / khóa, đổi vai trò người dùng | ✓ | | |
| `audit.view` | Xem nhật ký quản trị | ✓ | | |
| `role.manage` | Sửa ma trận phân quyền (chỉ admin) | ✓ | | |

Admin không có `practice.submit` để bài làm của nhân sự không lẫn vào thống kê (xem đề bằng chế độ xem trước).

**Vì sao KHÔNG tách 2 endpoint login riêng cho 2 app:** vì danh tính là một — cùng 1 user có thể được cấp thêm quyền `content_manager` sau này mà không cần đăng ký tài khoản khác. Tách 2 hệ thống login sẽ phải xử lý đồng bộ 2 nơi mỗi khi đổi quyền, phức tạp không cần thiết.

---

## 11. Bảo mật & Rate Limiting

| Cơ chế | Vị trí | Cấu hình đề xuất |
|---|---|---|
| Rate limit theo IP (NFR-9, **đã làm 05/10**) | `user-svc` `RateLimitService`, đếm trong Redis (INCR + EXPIRE) nên mọi bản sao dùng chung bộ đếm. Gateway gửi IP người dùng qua header `x-client-ip` (gateway `trust proxy` = `loopback, linklocal, uniquelocal`; Traefik prod tin `X-Forwarded-For` từ mạng Docker nội bộ qua `forwardedHeaders.trustedIPs`, nên IP lấy được là IP Cloudflare ghi, không phải IP container cloudflared; phần client tự gửi nằm bên trái nên bị bỏ qua) | Đăng nhập: 30 lần / 15 phút / IP · đăng ký: 5 / giờ / IP · gửi mail (xác minh, quên mật khẩu): 5 / 15 phút / IP · dùng token (xác minh email, đặt lại mật khẩu): 10 / 15 phút / IP. Quá ngưỡng → `429` + `retryAfter` (giây), thông báo tiếng Việt. Redis lỗi thì cho qua (chỉ log). Tắt bằng `AUTH_RATE_LIMIT_ENABLED=false` |
| Account lockout (**đã làm 05/10**) | `user-svc`, Redis | Đếm `rl:login:fail:<username/email đã nhập>`: 5 lần sai liên tiếp → khóa 15 phút (kể cả nhập đúng), đăng nhập đúng hoặc đặt lại mật khẩu thì xóa đếm. Chặn dò mật khẩu đổi IP liên tục nhắm vào 1 tài khoản. Đánh đổi: kẻ xấu có thể cố tình khóa tạm 1 tài khoản 15 phút |
| Nhật ký quản trị (FR-25, **đã làm 05/10**) | `api-gateway` `AuditInterceptor` → `user-svc` bảng `audit_logs` | Mục 11.1 |
| Chống email bombing | `user-svc`, dùng Redis | Key `mail-cooldown:<email>` TTL 60s — từ chối gửi email xác minh (kể cả gửi lại) nếu chưa hết cooldown, trả `429` (mục 4) |
| Chống race condition khi refresh token | `user-svc` | Grace Period 10s (mục 7) — tránh logout oan khi nhiều request refresh song song |
| Ký JWT | `user-svc` (ký), tất cả service (verify) | RS256 — private key chỉ ở `user-svc`, public key phân phối qua `.env` (mục 3.1), không dùng JWKS động |
| CSRF | `api-gateway` (cookie) | Cookie `SameSite=Lax` / `Strict` + kiểm tra `Origin` cho request thay đổi dữ liệu (mục 3.2). Không dùng double-submit token |
| Chống user-enumeration | `user-svc` | Cùng 1 thông báo lỗi cho sai username/email/password |
| Password hashing | `user-svc` | Argon2id (khuyến nghị OWASP hiện tại) |
| Token bị lộ khi DB rò rỉ | `user-svc` | Chỉ lưu **hash** (SHA-256) của refresh token / verification token, không lưu bản gốc |
| XSS đánh cắp token | `api-gateway` | Cookie `httpOnly` — JS không đọc được token |

### 11.1. Nhật ký quản trị (FR-25)
- **Ghi gì:** mọi request `POST/PUT/PATCH/DELETE` của tài khoản có vai trò `admin` / `content_manager` đi qua gateway (mọi service), và mọi lần đăng nhập cổng quản trị (`portal: admin`), kể cả thất bại (ghi tên đăng nhập đã nhập). Bỏ qua các POST không đổi dữ liệu: gợi ý AI (`/ai-svc/assist/*`), AI Coach, lấy URL tải file, kiểm tra bản nháp, lấy đáp án, xem lời giải, tìm kho tri thức.
- **Cách ghi:** `AuditInterceptor` (global, gateway) lấy người làm từ `req.user` (JwtAuthGuard gắn, kể cả route `@Public` như proxy content-svc), đợi response gửi xong (`res.on('finish')`) để biết mã kết quả, rồi gửi kiểu fire-and-forget `POST user-svc /audit-logs/internal` (header `x-internal-secret`; gateway gỡ header này khỏi request của client nên bên ngoài không ghi giả được). Nhật ký hỏng không làm hỏng thao tác.
- **Lưu gì** (`user_svc.audit_logs`): người làm (id, username, vai trò chép lại lúc ghi, không FK), `action` chuẩn hóa `"<service> <METHOD> <path, id → :id>"`, `resource_id`, `status_code`, `detail` (chỉ vài trường an toàn của body: status, role, reason, title…; mảng chỉ ghi số phần tử; **không bao giờ** chép mật khẩu / token), `ip`, `user_agent`, `portal` (admin / client).
- **Xem:** `GET /user-svc/audit-logs?actor=&service=&action=&resourceId=&result=ok|failed&from=&to=&page=&limit=` (chỉ `admin`); web-admin trang **Hệ thống → Nhật ký quản trị** đọc khóa thao tác thành chữ (`lib/audit.ts`).
- Chỉ thêm, không có API sửa / xóa.

---

## 12. API Endpoint Reference

| Method | Path (qua Traefik, đã strip `/api`) | Auth cần thiết | Mô tả |
|---|---|---|---|
| POST | `/auth/register` | Không | Đăng ký, gửi email xác minh |
| GET | `/auth/verify-email?token=` | Không | Kích hoạt tài khoản |
| POST | `/auth/login` | Không | Đăng nhập, set cookie |
| POST | `/auth/forgot-password` | Không | Gửi link đặt lại mật khẩu (thông báo chung, không lộ email) |
| POST | `/auth/reset-password` | Không | Đặt mật khẩu mới bằng token, thu hồi mọi phiên |
| POST | `/auth/change-password` | Cookie `access_token` | `{ currentPassword?, newPassword, confirmPassword }`: đổi mật khẩu khi đang đăng nhập (`userId` lấy từ token, không từ body). Có mật khẩu thì bắt buộc đúng mật khẩu hiện tại (sai trả `400`, không phải `401` để FE không tự đăng xuất; sai 5 lần → khóa 15 phút); tài khoản chỉ Google thì đặt lần đầu không cần. Xong: thu hồi mọi phiên cũ, cấp cặp token mới cho thiết bị đang dùng. Tài khoản quản trị: ghi nhật ký (FR-25) |
| GET | `/auth/google` | Không | Redirect sang Google |
| GET | `/auth/google/callback` | Không (Google xử lý) | Callback, set cookie, redirect FE |
| POST | `/auth/refresh` | Cookie `refresh_token` | Cấp lại cặp token mới |
| POST | `/auth/logout` | Cookie `access_token` | Xoá refresh token + cookie |
| GET | `/auth/me` | Cookie `access_token` | Trả thông tin user hiện tại (cho FE khởi tạo state khi F5 trang) |
| GET | `/user-svc/roles` | Quyền `role.manage` | Danh mục quyền + quyền hiện có của từng vai trò (`editable: false` với admin) |
| PUT | `/user-svc/roles/:id/permissions` | Quyền `role.manage` | `{ permissions: string[] }`: thay toàn bộ quyền của vai trò. Vai trò admin → 403; cấp `role.manage` hoặc mã lạ → 400 |
| GET | `/user-svc/users/me` | Cookie `access_token` | Hồ sơ của chính mình (họ tên, ảnh, `hasPassword`, tài khoản liên kết) |
| PATCH | `/user-svc/users/me` | Cookie `access_token` | Sửa họ tên / ảnh đại diện (`avatarUrl` chỉ nhận URL trong `avatars/<id của mình>/`, `null` = bỏ ảnh). Xong FE gọi `/auth/refresh` để token mang tên / ảnh mới (JWT có claim `avatarUrl`) |
| POST | `/content-svc/upload/avatar` | Cookie `access_token` | `{ image: dataURL }` → `{ url }`: content-svc tự lưu vào MinIO `avatars/<userId>/<uuid>.<ext>`, nhận diện ảnh bằng chữ ký đầu file (PNG / JPEG / WebP), tối đa 256 KB. web-client cắt vuông, thu về 256×256 trước khi gửi |

---

## 13. Biến môi trường

Danh sách đầy đủ, có chú thích, nằm ở `env.example` ở gốc repo (mục Auth, Mail xác minh, Đăng nhập Google, NFR-9); `docker-compose.yml` gán riêng các biến theo từng service (`DATABASE_URL`, `REDIS_URL`, `*_SVC_URL`, `INTERNAL_SECRET`). Các biến liên quan tới auth:

| Biến | Service đọc | Ý nghĩa |
|---|---|---|
| `JWT_PRIVATE_KEY` | user-svc | PEM private key RSA, chỉ dùng để **ký** token |
| `JWT_PUBLIC_KEY` | mọi service (kể cả gateway) | PEM public key, chỉ để **verify** |
| `JWT_EXPIRES_IN` | user-svc | Hạn access token (15m, khớp cookie) |
| `REFRESH_TOKEN_EXPIRES_IN_DAYS`, `REFRESH_TOKEN_GRACE_PERIOD_SECONDS` | user-svc | Hạn refresh token, grace period (mục 7) |
| `EMAIL_VERIFICATION_REQUIRED`, `EMAIL_VERIFICATION_EXPIRES_IN_HOURS`, `EMAIL_COOLDOWN_SECONDS`, `PASSWORD_RESET_EXPIRES_IN_MINUTES` | user-svc | Xác minh email, chống email bombing, quên mật khẩu |
| `MAIL_USER`, `MAIL_APP_PASSWORD`, `MAIL_FROM` | user-svc | Gmail SMTP (để trống: chỉ in link ra log) |
| `APP_PUBLIC_URL` | user-svc, api-gateway | Địa chỉ web người dùng mở (link trong mail, redirect sau xác minh / đăng nhập Google) |
| `COOKIE_SECURE`, `COOKIE_DOMAIN` | api-gateway | Cookie `Secure` khi chạy HTTPS; domain rỗng = đúng host đang mở |
| `CSRF_ALLOWED_ORIGINS`, `CSRF_ORIGIN_CHECK` | api-gateway | Origin được phép thêm (phẩy ngăn cách) ngoài host của request / `APP_PUBLIC_URL`; `false` = tắt kiểm tra Origin (mục 3.2) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | api-gateway | OAuth Google (mục 6) |
| `AUTH_RATE_LIMIT_ENABLED` | user-svc | NFR-9 (mục 11) |
| `INTERNAL_SECRET` | mọi service | Header `x-internal-secret` cho gọi nội bộ; không có giá trị mặc định trong code: thiếu thì route nội bộ trả 401 |

> **Sinh cặp key RSA:** `openssl genrsa -out private.pem 2048 && openssl rsa -in private.pem -pubout -out public.pem` — dán nội dung file vào biến tương ứng trong ngoặc kép (giữ nguyên xuống dòng).

---

## 14. Checklist triển khai

- [x] `user-svc`: cập nhật entity `User` (password_hash nullable), thêm entity `OAuthAccount`, `EmailVerificationToken`
- [x] `user-svc`: thêm cột `used_at`, `replaced_by_token_hash` vào `RefreshToken` entity (Grace Period)
- [x] `user-svc`: `AuthService` — register, login, google, refresh (có Grace Period), logout, verify-email
- [x] `user-svc`: sinh cặp key RSA, ký JWT bằng RS256 (`JWT_PRIVATE_KEY`)
- [x] `user-svc`: tích hợp SMTP (nodemailer) gửi email xác minh + Redis cooldown chống email bombing
- [x] Tất cả service (`content-svc`/`practice-svc`/`analytics-svc`/`ai-svc`/`api-gateway`): guard verify bằng `JWT_PUBLIC_KEY` (RS256); gateway đọc cookie, service phía sau nhận Bearer header
- [x] `api-gateway`: route `/auth/*` code thật (không forward mù), xử lý set/đọc cookie
- [x] `api-gateway`: middleware đọc cookie → gắn `Authorization: Bearer` cho mọi request khác trước khi forward
- [x] Giới hạn tần suất `/auth/login`, `/auth/register`, gửi mail: làm ở `user-svc` (`RateLimitService`, Redis) thay cho `@nestjs/throttler` ở gateway, để mọi bản sao dùng chung bộ đếm (mục 11)
- [x] `api-gateway`: kiểm tra `Origin`/`Referer` cho POST/PUT/PATCH/DELETE (mục 3.2); double-submit CSRF token **không làm**, đã có cookie SameSite
- [x] `web-client`/`web-admin`: interceptor tự refresh token khi gặp 401 + client-side request queue (gộp nhiều request 401 thành 1 lần gọi `/refresh`)
- [x] `web-admin`: menu, nút và trang theo claim `permissions` (`lib/permissions.ts`, `PermissionGate`); trang Phân quyền
- [x] Mọi service: kiểm quyền theo ma trận vai trò–quyền (mục 10.1) cho các endpoint quản trị
- [x] Redis account lockout (5 lần sai → khóa 15 phút)
