# Hướng dẫn triển khai Auth — TOEIC AI Platform

> Tài liệu thực thi, viết dựa trên source code thực tế hiện có (không phải thiết kế lý thuyết). Đi theo đúng thứ tự các Phase — mỗi Phase phụ thuộc Phase trước.

---

## Phase -1 — Cài dependency trước khi code (làm ngay sau Phase 0)

| Service | Lệnh cài |
|---|---|
| `user-svc` | `npm install argon2 ioredis @nestjs/jwt` |
| `api-gateway` | `npm install @nestjs/jwt cookie-parser && npm install -D @types/cookie-parser` |
| `content-svc` | `npm install @nestjs/jwt` |
| `practice-svc` | `npm install @nestjs/jwt` |
| `analytics-svc` | `pip install pyjwt cryptography` |
| `ai-svc` | `pip install pyjwt cryptography` |

---

## Phase 0 — Fix migration `username` (chặn cứng, làm trước tiên)

**Vấn đề:** `User` entity đã có cột `username` (unique), nhưng migration `1784956266158-init.ts` tạo bảng `users` không có cột này. Chạy app ngay bây giờ sẽ lỗi.

```bash
cd apps/user-svc
# Đảm bảo DB đang chạy (docker compose up -d postgres) và đã apply migration cũ trước đó,
# nếu DB đang rỗng thì xoá volume làm lại từ đầu cho sạch:
docker compose down -v postgres && docker compose up -d postgres

npx typeorm-ts-node-commonjs migration:generate src/database/migrations/AddUsernameToUsers -d data-source.ts
```

Mở migration mới sinh ra, kiểm tra đúng 2 việc:
1. Có `ADD COLUMN "username" character varying(50) NOT NULL`
2. Có `ADD CONSTRAINT ... UNIQUE ("username")`

Nếu bảng `users` đã có data thật (dev đã tạo user test), migration `NOT NULL` sẽ fail — thêm bước tạm trong migration: cho phép `NULL` trước, backfill giá trị tạm, rồi mới `ALTER COLUMN username SET NOT NULL`. Nếu DB đang rỗng (nhiều khả năng — dự án mới bắt đầu code auth), bỏ qua bước này.

```bash
npx typeorm-ts-node-commonjs migration:run -d data-source.ts
```

---

## Phase 1 — `user-svc`: đổi tên `Uauth` → `Auth` + implement logic thật

### 1.0. Bổ sung validation cho `portal` (thiếu `@IsIn`)

`LoginDto` hiện có `portal?: 'admin' | 'client'` nhưng chỉ `@IsOptional()`, chưa ràng buộc giá trị hợp lệ — client gửi bừa 1 chuỗi khác `'admin'`/`'client'` vẫn qua được validation. Thêm:
```ts
// apps/user-svc/src/modules/auth/dto/login.dto.ts
import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';
// ...
@IsOptional()
@IsIn(['admin', 'client'], { message: 'portal phải là admin hoặc client' })
portal?: 'admin' | 'client';
```

### 1.1. Đổi tên (thuần rename, không đổi logic)

```bash
cd apps/user-svc/src/modules/auth
# UauthController → AuthController, UauthService → AuthService, uauthService → authService
```

Đổi trong cả 3 file (`auth.controller.ts`, `auth.service.ts`, `auth.module.ts`): `Uauth` → `Auth`, `uauth` → `auth`. Không có nơi nào khác import `Uauth*` (kiểm tra lại bằng `grep -r "Uauth" apps/user-svc/src` để chắc chắn không sót).

### 1.2. Cập nhật `User` entity — `passwordHash` nullable (chuẩn bị cho Google OAuth)

`apps/user-svc/src/modules/users/entities/user.entity.ts`:
```ts
@Column({ name: 'password_hash', nullable: true })
passwordHash!: string | null;
```
Thêm quan hệ tới `OAuthAccount` (tạo ở bước 1.4):
```ts
@OneToMany(() => OAuthAccount, (acc) => acc.user)
oauthAccounts!: OAuthAccount[];
```

### 1.3. Cập nhật `RefreshToken` entity — thêm cột Grace Period

`apps/user-svc/src/modules/auth/entities/refresh-token.entity.ts` — thêm 2 cột:
```ts
@Column({ name: 'used_at', type: 'timestamp', nullable: true })
usedAt!: Date | null;

@Column({ name: 'replaced_by_token_hash', nullable: true })
replacedByTokenHash!: string | null;
```

### 1.4. Entity mới: `OAuthAccount`, `EmailVerificationToken`

`apps/user-svc/src/modules/auth/entities/oauth-account.entity.ts`:
```ts
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn, Unique, Index } from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('oauth_accounts', { schema: 'user_svc' })
@Unique(['provider', 'providerUid'])
export class OAuthAccount {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, (user) => user.oauthAccounts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ type: 'varchar', length: 20 })
  provider!: 'google';

  @Column({ name: 'provider_uid' })
  providerUid!: string;

  @Column({ name: 'provider_email', nullable: true })
  providerEmail!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
```

`apps/user-svc/src/modules/auth/entities/email-verification-token.entity.ts`:
```ts
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('email_verification_tokens', { schema: 'user_svc' })
export class EmailVerificationToken {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ name: 'token_hash', unique: true })
  tokenHash!: string;

  @Column({ name: 'expires_at', type: 'timestamp' })
  expiresAt!: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
```

Generate migration cho 2 bảng mới + các cột vừa thêm:
```bash
npx typeorm-ts-node-commonjs migration:generate src/database/migrations/AddOAuthAndEmailVerification -d data-source.ts
```

### 1.5. Sinh cặp khóa RSA cho RS256

**Làm bước này TRƯỚC khi generate key, không phải sau:**
```bash
echo "apps/user-svc/keys/" >> .gitignore
git add .gitignore && git commit -m "chore: ignore RSA keys before they exist"
```
Rồi mới sinh key:
```bash
mkdir -p apps/user-svc/keys
openssl genrsa -out apps/user-svc/keys/private.pem 2048
openssl rsa -in apps/user-svc/keys/private.pem -pubout -out apps/user-svc/keys/public.pem
```
Copy nội dung `private.pem` vào `JWT_PRIVATE_KEY` trong `.env` của `user-svc`, copy `public.pem` vào `JWT_PUBLIC_KEY` trong `.env` của **mọi** service còn lại (`content-svc`, `practice-svc`, `analytics-svc`, `ai-svc`, `api-gateway`).

### 1.6. `AuthService` — implement đầy đủ (dùng đúng DTO hiện có)

Lưu ý: dùng đúng field name đã có sẵn trong `LoginDto`/`RegisterDto` của bạn (`usernameOrEmail`, `rememberMe`, `portal`, không phải `identifier` như bản nháp trước đó của mình).

```ts
// apps/user-svc/src/modules/auth/auth.service.ts
import { Injectable, ConflictException, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';
import Redis from 'ioredis';
import { User } from '../users/entities/user.entity';
import { OAuthAccount } from './entities/oauth-account.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { EmailVerificationToken } from './entities/email-verification-token.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

const ADMIN_ROLES = ['admin', 'content_manager'];
const GRACE_PERIOD_SECONDS = parseInt(process.env.REFRESH_TOKEN_GRACE_PERIOD_SECONDS ?? '10', 10);

@Injectable()
export class AuthService {
  private redis = new Redis(process.env.REDIS_URL!);

  constructor(
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(OAuthAccount) private oauthRepo: Repository<OAuthAccount>,
    @InjectRepository(RefreshToken) private refreshRepo: Repository<RefreshToken>,
    @InjectRepository(EmailVerificationToken) private verifyRepo: Repository<EmailVerificationToken>,
    private jwtService: JwtService, // đã cấu hình RS256 trong AuthModule (bước 1.7)
  ) {}

  // ---------------- Register ----------------
  async register(dto: RegisterDto) {
    if (dto.password !== dto.confirmPassword) {
      throw new ConflictException('Mật khẩu xác nhận không khớp');
    }
    const existing = await this.userRepo.findOne({
      where: [{ username: dto.username }, { email: dto.email }],
    });
    if (existing) throw new ConflictException('username hoặc email đã được sử dụng');

    const cooldownKey = `mail-cooldown:${dto.email}`;
    if (await this.redis.get(cooldownKey)) {
      throw new ConflictException('Vui lòng đợi trước khi gửi lại email xác minh');
    }

    const passwordHash = await argon2.hash(dto.password);
    const user = await this.userRepo.save(
      this.userRepo.create({
        username: dto.username,
        email: dto.email,
        fullName: dto.fullName,
        passwordHash,
        status: 'pending_verify',
      }),
    );

    const rawToken = crypto.randomBytes(32).toString('hex');
    await this.verifyRepo.save(
      this.verifyRepo.create({
        userId: user.id,
        tokenHash: this.sha256(rawToken),
        expiresAt: this.addHours(new Date(), parseInt(process.env.EMAIL_VERIFICATION_EXPIRES_IN_HOURS ?? '24', 10)),
      }),
    );
    await this.redis.set(cooldownKey, '1', 'EX', parseInt(process.env.EMAIL_COOLDOWN_SECONDS ?? '60', 10));

    // TODO Phase 1.8: gọi mailService.sendVerificationEmail(user.email, rawToken)

    return { message: 'Vui lòng kiểm tra email để xác minh tài khoản' };
  }

  async verifyEmail(rawToken: string) {
    const record = await this.verifyRepo.findOne({ where: { tokenHash: this.sha256(rawToken) } });
    if (!record || record.expiresAt < new Date()) {
      throw new UnauthorizedException('Link xác minh không hợp lệ hoặc đã hết hạn');
    }
    await this.userRepo.update({ id: record.userId }, { status: 'active' });
    await this.verifyRepo.delete({ id: record.id });
    return { verified: true };
  }

  // ---------------- Login ----------------
  async login(dto: LoginDto) {
    const isEmail = dto.usernameOrEmail.includes('@');
    const user = await this.userRepo.findOne({
      where: isEmail ? { email: dto.usernameOrEmail } : { username: dto.usernameOrEmail },
      relations: ['roles'],
    });

    if (!user || user.status === 'banned') {
      throw new UnauthorizedException('Sai thông tin đăng nhập');
    }
    if (user.status === 'pending_verify') {
      throw new ForbiddenException('Vui lòng xác minh email trước khi đăng nhập');
    }
    if (!user.passwordHash) {
      throw new UnauthorizedException('Tài khoản này đăng nhập bằng Google, vui lòng dùng nút "Đăng nhập với Google"');
    }
    if (!(await argon2.verify(user.passwordHash, dto.password))) {
      throw new UnauthorizedException('Sai thông tin đăng nhập');
    }

    const roleNames = user.roles.map((r) => r.name);

    // Kiểm tra portal — ĐIỂM MỚI so với thiết kế gốc: chặn thật ở backend, không chỉ UX ở FE
    if (dto.portal === 'admin' && !roleNames.some((r) => ADMIN_ROLES.includes(r))) {
      throw new ForbiddenException('Tài khoản của bạn không có quyền truy cập trang quản trị');
    }

    return this.issueTokenPair(user, roleNames, dto.rememberMe);
  }

  // ---------------- Google OAuth ----------------
  async loginWithGoogleProfile(profile: { providerUid: string; email: string; fullName: string; avatarUrl?: string }) {
    let link = await this.oauthRepo.findOne({ where: { provider: 'google', providerUid: profile.providerUid }, relations: ['user'] });
    let user: User;

    if (link) {
      user = link.user;
    } else {
      const existingUser = await this.userRepo.findOne({ where: { email: profile.email }, relations: ['roles'] });
      user = existingUser ?? (await this.userRepo.save(this.userRepo.create({
        username: await this.generateUniqueUsername(profile.email),
        email: profile.email,
        fullName: profile.fullName,
        avatarUrl: profile.avatarUrl,
        passwordHash: null,
        status: 'active',
      })));
      await this.oauthRepo.save(this.oauthRepo.create({
        userId: user.id, provider: 'google', providerUid: profile.providerUid, providerEmail: profile.email,
      }));
    }

    if (user.status === 'banned') throw new UnauthorizedException('Tài khoản đã bị khóa');
    const roleNames = (user.roles ?? []).map((r) => r.name);
    return this.issueTokenPair(user, roleNames);
  }

  // ---------------- Refresh (có Grace Period) ----------------
  async refresh(rawRefreshToken: string) {
    const tokenHash = this.sha256(rawRefreshToken);
    const record = await this.refreshRepo.findOne({ where: { tokenHash }, relations: ['user', 'user.roles'] });

    if (!record) throw new UnauthorizedException('Refresh token không hợp lệ');

    // Trong grace period: trả lại ĐÚNG cặp token đã sinh trước đó, không tạo mới, không báo lỗi
    if (record.usedAt) {
      const secondsSinceUsed = (Date.now() - record.usedAt.getTime()) / 1000;
      if (secondsSinceUsed <= GRACE_PERIOD_SECONDS && record.replacedByTokenHash) {
        const newRecord = await this.refreshRepo.findOne({ where: { tokenHash: record.replacedByTokenHash } });
        if (newRecord) {
          return this.reissueFromExistingRefreshToken(newRecord, record.user);
        }
      }
      // Ngoài grace period — coi là replay attack thật: vô hiệu hoá toàn bộ session của user
      await this.refreshRepo.delete({ userId: record.userId });
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ, vui lòng đăng nhập lại');
    }

    if (record.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token đã hết hạn');
    }

    const roleNames = record.user.roles.map((r) => r.name);
    const result = await this.issueTokenPair(record.user, roleNames);

    // Đánh dấu token cũ đã dùng (KHÔNG xoá ngay — giữ cho grace period)
    record.usedAt = new Date();
    record.replacedByTokenHash = this.sha256(result.rawRefreshToken);
    await this.refreshRepo.save(record);

    return result;
  }

  async logout(rawRefreshToken: string) {
    await this.refreshRepo.delete({ tokenHash: this.sha256(rawRefreshToken) });
  }

  // ---------------- Helpers ----------------
  private async reissueFromExistingRefreshToken(newRecord: RefreshToken, user: User) {
    // Ký lại access token mới (access token không lưu DB nên phải ký lại, nhưng refresh token
    // giữ nguyên giá trị đã sinh ra trước đó — cần lưu rawRefreshToken tạm hoặc chấp nhận
    // cấp access token mới + trả lại refresh token record đã có, tuỳ cách bạn muốn tối ưu.
    const roleNames = user.roles.map((r) => r.name);
    const accessToken = this.signAccessToken(user, roleNames);
    return { accessToken, rawRefreshToken: null, expiresAt: newRecord.expiresAt, user: this.toPublicUser(user, roleNames) };
  }

  private async issueTokenPair(user: User, roleNames: string[], rememberMe = false) {
    const accessToken = this.signAccessToken(user, roleNames);
    const rawRefreshToken = crypto.randomBytes(48).toString('hex');
    const days = rememberMe ? 30 : parseInt(process.env.REFRESH_TOKEN_EXPIRES_IN_DAYS ?? '7', 10);
    const expiresAt = this.addDays(new Date(), days);

    await this.refreshRepo.save(this.refreshRepo.create({
      userId: user.id, tokenHash: this.sha256(rawRefreshToken), expiresAt,
    }));

    return { accessToken, rawRefreshToken, expiresAt, user: this.toPublicUser(user, roleNames) };
  }

  private signAccessToken(user: User, roleNames: string[]) {
    return this.jwtService.sign(
      { sub: user.id, username: user.username, roles: roleNames },
      { expiresIn: process.env.JWT_EXPIRES_IN ?? '15m' },
    );
  }

  private toPublicUser(user: User, roleNames: string[]) {
    return { id: user.id, username: user.username, fullName: user.fullName, roles: roleNames };
  }

  private sha256(raw: string) {
    return crypto.createHash('sha256').update(raw).digest('hex');
  }
  private addHours(d: Date, h: number) { const r = new Date(d); r.setHours(r.getHours() + h); return r; }
  private addDays(d: Date, n: number) { const r = new Date(d); r.setDate(r.getDate() + n); return r; }

  private async generateUniqueUsername(email: string) {
    const base = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40) || 'user';
    let candidate = base, suffix = 0;
    while (await this.userRepo.findOne({ where: { username: candidate } })) {
      suffix += 1;
      candidate = `${base}${suffix}`;
    }
    return candidate;
  }
}
```

> **Lưu ý quan trọng về `reissueFromExistingRefreshToken`:** đoạn xử lý grace period ở trên đơn giản hoá — access token luôn ký lại được (không tốn kém), nhưng refresh token gốc (dạng random) không thể "lấy lại giá trị cũ" vì chỉ lưu hash. Cách xử lý thực tế: khi trả lời request thứ 2 (trùng lặp) trong grace period, **response chỉ set lại access_token cookie mới**, còn refresh_token cookie **giữ nguyên giá trị đã set từ request đầu tiên** (đừng ghi đè). `api-gateway` (BFF) cần biết field `rawRefreshToken: null` nghĩa là "đừng đổi cookie refresh_token", chỉ đổi access_token.

### 1.7. `AuthModule` — dùng RS256

```ts
// apps/user-svc/src/modules/auth/auth.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { User } from '../users/entities/user.entity';
import { OAuthAccount } from './entities/oauth-account.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { EmailVerificationToken } from './entities/email-verification-token.entity';
import { Role } from './entities/role.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, OAuthAccount, RefreshToken, EmailVerificationToken, Role]),
    JwtModule.register({
      privateKey: process.env.JWT_PRIVATE_KEY,
      publicKey: process.env.JWT_PUBLIC_KEY,
      signOptions: { algorithm: 'RS256', expiresIn: process.env.JWT_EXPIRES_IN ?? '15m' },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
```

### 1.8. `AuthController` — endpoint nội bộ (JSON thuần, KHÔNG set cookie ở đây)

```ts
// apps/user-svc/src/modules/auth/auth.controller.ts
import { Controller, Post, Get, Body, Query } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Get('verify-email')
  verifyEmail(@Query('token') token: string) {
    return this.authService.verifyEmail(token);
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('google-login')
  googleLogin(@Body() profile: { providerUid: string; email: string; fullName: string; avatarUrl?: string }) {
    return this.authService.loginWithGoogleProfile(profile);
  }

  @Post('refresh')
  refresh(@Body('refreshToken') refreshToken: string) {
    return this.authService.refresh(refreshToken);
  }

  @Post('logout')
  logout(@Body('refreshToken') refreshToken: string) {
    return this.authService.logout(refreshToken);
  }
}
```

Cài thêm dependency: `npm install argon2 ioredis` trong `apps/user-svc`.

---

## Phase 2 — `api-gateway`: `JwtAuthGuard` thật + `AuthController` (BFF cookie)

### 2.1. `JwtAuthGuard` — verify RS256 thật (thay vì chỉ check header tồn tại)

```ts
// apps/api-gateway/src/modules/auth/jwt-auth.guard.ts
import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private jwtService: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const token = req.cookies?.access_token; // đọc từ cookie (đã set bởi AuthController bên dưới)
    if (!token) throw new UnauthorizedException('Chưa đăng nhập');

    try {
      const payload = this.jwtService.verify(token, {
        publicKey: process.env.JWT_PUBLIC_KEY,
        algorithms: ['RS256'],
      });
      (req as any).user = payload; // { sub, username, roles }
      req.headers['authorization'] = `Bearer ${token}`; // dịch cookie → Bearer header cho service downstream
      return true;
    } catch {
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }
  }
}
```

Cần cài `cookie-parser`: `npm install cookie-parser @nestjs/jwt @types/cookie-parser`, bật trong `main.ts`:
```ts
import cookieParser from 'cookie-parser';
app.use(cookieParser());
```

### 2.2. `AuthController` mới ở gateway (khác hẳn `JwtAuthGuard` — đây là nơi set cookie)

```ts
// apps/api-gateway/src/modules/auth/auth.controller.ts
import { Controller, Post, Get, Body, Req, Res, Query } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import type { Request, Response } from 'express';
import { firstValueFrom } from 'rxjs';

const COOKIE_BASE = {
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true',
  domain: process.env.COOKIE_DOMAIN,
};

@Controller('auth')
export class AuthController {
  constructor(private readonly http: HttpService) {}

  @Post('register')
  async register(@Body() body: any) {
    const { data } = await firstValueFrom(this.http.post(`${process.env.USER_SVC_URL}/auth/register`, body));
    return data;
  }

  @Get('verify-email')
  async verifyEmail(@Query('token') token: string) {
    const { data } = await firstValueFrom(this.http.get(`${process.env.USER_SVC_URL}/auth/verify-email`, { params: { token } }));
    return data;
  }

  @Post('login')
  async login(@Body() body: any, @Res({ passthrough: true }) res: Response) {
    const { data } = await firstValueFrom(this.http.post(`${process.env.USER_SVC_URL}/auth/login`, body));
    this.setAuthCookies(res, data);
    return { user: data.user };
  }

  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = req.cookies?.refresh_token;
    const { data } = await firstValueFrom(
      this.http.post(`${process.env.USER_SVC_URL}/auth/refresh`, { refreshToken }),
    );
    res.cookie('access_token', data.accessToken, { ...COOKIE_BASE, sameSite: 'lax', maxAge: 15 * 60 * 1000 });
    // rawRefreshToken === null nghĩa là đang trong grace period → GIỮ NGUYÊN cookie refresh_token cũ
    if (data.rawRefreshToken) {
      res.cookie('refresh_token', data.rawRefreshToken, {
        ...COOKIE_BASE, sameSite: 'strict', path: '/api/auth/refresh',
        maxAge: (new Date(data.expiresAt).getTime() - Date.now()),
      });
    }
    return { user: data.user };
  }

  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = req.cookies?.refresh_token;
    await firstValueFrom(this.http.post(`${process.env.USER_SVC_URL}/auth/logout`, { refreshToken }));
    res.clearCookie('access_token');
    res.clearCookie('refresh_token', { path: '/api/auth/refresh' });
    return { success: true };
  }

  @Get('me')
  async me(@Req() req: Request) {
    return (req as any).user ?? null; // JwtAuthGuard đã gắn vào request nếu có cookie hợp lệ
  }

  private setAuthCookies(res: Response, data: any) {
    res.cookie('access_token', data.accessToken, { ...COOKIE_BASE, sameSite: 'lax', maxAge: 15 * 60 * 1000 });
    res.cookie('refresh_token', data.rawRefreshToken, {
      ...COOKIE_BASE, sameSite: 'strict', path: '/api/auth/refresh',
      maxAge: new Date(data.expiresAt).getTime() - Date.now(),
    });
  }
}
```

Cập nhật `auth.module.ts` của gateway để đăng ký thêm `AuthController` + `JwtModule` (public key only):
```ts
// apps/api-gateway/src/modules/auth/auth.module.ts
import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { JwtAuthGuard } from './jwt-auth.guard';

@Module({
  imports: [
    HttpModule,
    JwtModule.register({ publicKey: process.env.JWT_PUBLIC_KEY, signOptions: { algorithm: 'RS256' } }),
  ],
  controllers: [AuthController],
  providers: [JwtAuthGuard],
  exports: [JwtAuthGuard],
})
export class AuthModule {}
```

Nhớ import `AuthModule` vào `app.module.ts` của gateway (hiện tại chỉ có `ProxyModule`).

### 2.3. Ghi chú vào `quy-uoc-chia-module-nestjs.md`

Thêm vào cuối mục 5:
```markdown
**Ngoại lệ duy nhất cho "gateway không business logic":** module `auth` được phép có
logic dịch cookie ↔ Bearer header và gọi sang `user-svc`, vì đây là transport concern
(quản lý phiên đăng nhập ở trình duyệt), không phải nghiệp vụ auth thật — nghiệp vụ
(hash password, kiểm tra role, sinh token...) vẫn 100% nằm ở `user-svc`. FE gọi
`/api/auth/*` (qua controller này), KHÔNG gọi `/api/user-svc/auth/*` (qua generic proxy).
```

---

## Phase 3 — `content-svc` / `practice-svc`: thêm xác thực (hiện đang thiếu hoàn toàn)

Tạo `src/common/guards/jwt-auth.guard.ts` giống hệt bước 2.1 nhưng đọc từ header `Authorization: Bearer` (không phải cookie, vì đây là internal call từ gateway, gateway đã dịch cookie→header ở bước 2.1):

```ts
import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private jwtService: JwtService) {}
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers['authorization'];
    if (!authHeader?.startsWith('Bearer ')) throw new UnauthorizedException();
    try {
      req.user = this.jwtService.verify(authHeader.slice(7), {
        publicKey: process.env.JWT_PUBLIC_KEY, algorithms: ['RS256'],
      });
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
```

Thêm `RolesGuard` + decorator `@Roles(...)` dùng chung. **Cập nhật quan trọng:** repo hiện tại **không có** `pnpm-workspace.yaml`/`turbo.json` (mỗi service tự quản lý `package.json` riêng, không phải Turborepo monorepo như bản scaffold ban đầu) — dựng `packages/shared` lúc này sẽ phải dựng lại cả workspace tooling từ đầu, không tương xứng với lợi ích (chỉ 2 file nhỏ, 3 service dùng lại). **Copy trực tiếp** file guard vào `src/common/guards/` của từng service (`content-svc`, `practice-svc`), chấp nhận trùng code — nếu sau này thực sự cần dùng chung nhiều hơn 2 file, quay lại cân nhắc dựng `packages/shared` lúc đó:

```ts
// content-svc/src/common/decorators/roles.decorator.ts
// practice-svc/src/common/decorators/roles.decorator.ts  (copy y hệt)
import { SetMetadata } from '@nestjs/common';
export const Roles = (...roles: string[]) => SetMetadata('roles', roles);

// content-svc/src/common/guards/roles.guard.ts
// practice-svc/src/common/guards/roles.guard.ts  (copy y hệt)
import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.get<string[]>('roles', context.getHandler());
    if (!required) return true;
    const { user } = context.switchToHttp().getRequest();
    return required.some((r) => user?.roles?.includes(r));
  }
}
```

Áp dụng lên các endpoint quản trị, vd `taxonomy.controller.ts` (duyệt chủ đề AI đề xuất):
```ts
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'content_manager')
@Patch(':id/approve')
approve(...) { ... }
```

---

## Phase 4 — `analytics-svc` / `ai-svc` (FastAPI): verify JWT bằng PyJWT

```bash
pip install pyjwt cryptography
```

```python
# app/core/auth.py
import jwt
from fastapi import Header, HTTPException
import os

PUBLIC_KEY = os.environ["JWT_PUBLIC_KEY"]

def verify_token(authorization: str = Header(...)):
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Thiếu token")
    token = authorization[7:]
    try:
        payload = jwt.decode(token, PUBLIC_KEY, algorithms=["RS256"])
        return payload  # { sub, username, roles }
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Token không hợp lệ")
```

Dùng trong router: `def get_stats(user=Depends(verify_token)): ...`

---

## Phase 5 — Kiểm thử end-to-end (checklist)

- [ ] `POST /api/auth/register` → nhận email (kiểm tra qua Mailtrap/log SMTP dev) → status `pending_verify`
- [ ] Gọi lại `/api/auth/register` cùng email trong 60s → nhận `429`/lỗi cooldown
- [ ] `GET /api/auth/verify-email?token=...` → status chuyển `active`
- [ ] `POST /api/auth/login` với `portal: 'admin'` cho user role `student` → bị từ chối rõ ràng
- [ ] `POST /api/auth/login` bình thường → cookie `access_token`/`refresh_token` xuất hiện (kiểm tra DevTools → Application → Cookies)
- [ ] Gọi 1 endpoint bất kỳ ở `content-svc` qua gateway mà **không** có cookie → `401`
- [ ] Sửa `JWT_EXPIRES_IN=10s` tạm thời, đợi hết hạn, gọi 2-3 request song song → tất cả vẫn thành công (grace period hoạt động), không bị logout oan
- [ ] `POST /api/auth/logout` → cookie bị xoá, gọi lại API cũ → `401`

---

## Thứ tự thực hiện đề xuất (tổng hợp lại 5 Phase trên)

1. Phase -1 (cài dependency) → Phase 0 (fix migration) — bắt buộc trước tiên, chặn mọi thứ khác.
2. Phase 1 (user-svc auth logic) — có thể test độc lập qua Postman trước khi đụng tới gateway.
3. Phase 2 (gateway BFF) — chỉ làm sau khi Phase 1 chạy được qua Postman.
4. Phase 3 + 4 (song song được, không phụ thuộc nhau) — Người A làm Phase 3, Người B làm Phase 4 nếu muốn chia việc.
5. Phase 5 — test cuối cùng sau khi cả 4 phase xong.
