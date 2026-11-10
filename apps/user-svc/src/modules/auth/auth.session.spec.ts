/**
 * F10 – Phiên đăng nhập và mật khẩu: AuthService.refresh(), logout(), register(), forgotPassword(),
 * resetPassword(), changePassword() cùng RateLimitService thật trên Redis giả (test/mock-redis.ts).
 * Mỗi `it` là một ca UTCID trong scripts/testing/specs/F10.json (sheet F10_PhienMatKhau của
 * docs/testing/Lexgo_TestCase.xlsx); sửa ca ở một bên thì sửa cả hai.
 *
 * Repo là bảng giả trong bộ nhớ (MemRepo), mật khẩu băm thật bằng @node-rs/argon2, JwtService và
 * MailService giả. Token trong DB chỉ lưu dạng sha256, như code thật.
 */
import { HttpException, Logger } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import { hash, verify } from '@node-rs/argon2';
import * as crypto from 'crypto';
import Redis from 'ioredis';
import type { Repository } from 'typeorm';
import type { MailService } from '../mail/mail.service';
import type { User } from '../users/entities/user.entity';
import { AuthService } from './auth.service';
import type { RefreshToken } from './entities/refresh-token.entity';
import { RateLimitService } from './rate-limit.service';

jest.mock('ioredis', () =>
  jest.requireActual<object>('../../../test/mock-redis'),
);

const FakeRedis = Redis as unknown as {
  store: Map<string, { value: number; expiresAt?: number }>;
  failing: boolean;
};

const PASSWORD = 'Lexgo@2026';
const NEW_PASSWORD = 'Lexgo@2027';
const IP = '203.0.113.7';
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

const sha256 = (raw: string) =>
  crypto.createHash('sha256').update(raw).digest('hex');

type Row = Record<string, unknown>;
type Where = Row | Row[];

/** Bảng giả: so khớp `where` theo từng trường (mảng = OR), bỏ qua `relations` */
class MemRepo<T extends Row> {
  rows: T[] = [];
  private seq = 0;
  constructor(private readonly prefix: string) {}

  private matches(row: T, where: Where) {
    const any = Array.isArray(where) ? where : [where];
    return any.some((w) => Object.entries(w).every(([k, v]) => row[k] === v));
  }
  findOne = jest.fn(({ where }: { where: Where }) =>
    Promise.resolve(this.rows.find((r) => this.matches(r, where)) ?? null),
  );
  create = jest.fn((x: Partial<T>) => ({ ...x }) as T);
  save = jest.fn((x: T) => {
    if (!x.id) (x as Row).id = `${this.prefix}-${++this.seq}`;
    if (!this.rows.includes(x)) this.rows.push(x);
    return Promise.resolve(x);
  });
  update = jest.fn((where: Row, patch: Partial<T>) => {
    this.rows
      .filter((r) => this.matches(r, where))
      .forEach((r) => Object.assign(r, patch));
    return Promise.resolve({ affected: 1 });
  });
  delete = jest.fn((where: Row) => {
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => !this.matches(r, where));
    return Promise.resolve({ affected: before - this.rows.length });
  });
}

type UserRow = User & Row;
type TokenRow = Row & {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date | null;
  replacedByTokenHash?: string | null;
  user?: User;
};

describe('F10 – Phiên đăng nhập và mật khẩu', () => {
  let passwordHash: string;
  let users: MemRepo<UserRow>;
  let refreshTokens: MemRepo<TokenRow>;
  let verifyTokens: MemRepo<TokenRow>;
  let resetTokens: MemRepo<TokenRow>;
  let roles: MemRepo<Row>;
  let mail: {
    sendVerificationEmail: jest.Mock;
    sendPasswordResetEmail: jest.Mock;
  };
  let service: AuthService;
  let makeService: (Ctor: typeof AuthService) => AuthService;

  const addUser = (u: Partial<User> & { roleNames?: string[] }) => {
    const { roleNames = ['student'], ...rest } = u;
    const user = {
      id: `id-${rest.username}`,
      fullName: rest.username,
      email: `${rest.username}@lexgo.vn`,
      status: 'active',
      passwordHash,
      roles: roleNames.map((name, i) => ({ id: i + 1, name })),
      ...rest,
    } as unknown as UserRow;
    users.rows.push(user);
    return user;
  };
  const userOf = (username: string) =>
    users.rows.find((u) => u.username === username)!;

  /** Refresh token của một user đang có trong DB; trả token gốc (client giữ) */
  const addRefresh = (
    username: string,
    over: Partial<TokenRow> = {},
  ): string => {
    const raw = crypto.randomBytes(8).toString('hex');
    const user = userOf(username);
    refreshTokens.rows.push({
      id: `rt-${raw}`,
      userId: user.id,
      user,
      tokenHash: sha256(raw),
      expiresAt: new Date(Date.now() + 7 * DAY),
      usedAt: null,
      replacedByTokenHash: null,
      ...over,
    });
    return raw;
  };
  const sessionsOf = (username: string) =>
    refreshTokens.rows.filter((r) => r.userId === userOf(username).id);

  /** Lỗi HTTP: [mã, thông báo]. Nhận theo hình dạng (bản module nạp lại ném lỗi của @nestjs/common khác) */
  const failure = async (p: Promise<unknown>): Promise<[number, string]> => {
    try {
      await p;
    } catch (e) {
      const err = e as Partial<HttpException>;
      if (typeof err.getStatus !== 'function' || !err.getResponse) throw e;
      const body = err.getResponse() as string | { message: string };
      return [err.getStatus(), typeof body === 'string' ? body : body.message];
    }
    throw new Error('Không ném lỗi');
  };

  const counter = (key: string) => FakeRedis.store.get(`rl:${key}`)?.value ?? 0;
  const seed = (key: string, value: number) =>
    FakeRedis.store.set(`rl:${key}`, {
      value,
      expiresAt: Date.now() + 15 * MINUTE,
    });

  beforeAll(async () => {
    passwordHash = await hash(PASSWORD);
  });

  beforeEach(() => {
    delete process.env.AUTH_RATE_LIMIT_ENABLED;
    delete process.env.REFRESH_TOKEN_EXPIRES_IN_DAYS;
    delete process.env.REFRESH_TOKEN_GRACE_PERIOD_SECONDS;
    delete process.env.PASSWORD_RESET_EXPIRES_IN_MINUTES;
    FakeRedis.store.clear();
    FakeRedis.failing = false;
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    users = new MemRepo('user');
    refreshTokens = new MemRepo('rt');
    verifyTokens = new MemRepo('vt');
    resetTokens = new MemRepo('pr');
    roles = new MemRepo('role');
    roles.rows.push({ id: 1, name: 'student' });
    mail = {
      sendVerificationEmail: jest.fn(() => Promise.resolve()),
      sendPasswordResetEmail: jest.fn(() => Promise.resolve()),
    };
    addUser({ username: 'student01' });
    addUser({ username: 'banned01', status: 'banned' });
    addUser({ username: 'pending01', status: 'pending_verify' });
    addUser({
      username: 'google01',
      email: 'google01@gmail.com',
      passwordHash: null,
    });

    let n = 0;
    const jwt = { sign: jest.fn(() => `access.jwt.${++n}`) };
    const rateLimit = new RateLimitService();
    makeService = (Ctor) =>
      new Ctor(
        users as unknown as Repository<User>,
        {} as never,
        refreshTokens as unknown as Repository<RefreshToken>,
        verifyTokens as never,
        resetTokens as never,
        roles as never,
        jwt as unknown as JwtService,
        mail as unknown as MailService,
        rateLimit,
        { forRoles: () => Promise.resolve(['practice.submit']) } as never,
      );
    service = makeService(AuthService);
  });

  afterEach(() => jest.restoreAllMocks());

  // ─────────────── refresh() ───────────────

  describe('refresh(): làm mới phiên', () => {
    it('UTCID01: refresh token hợp lệ, chưa dùng → cấp cặp token mới, đánh dấu token cũ đã dùng', async () => {
      const raw = addRefresh('student01');
      const r = await service.refresh(raw);

      expect(r.accessToken).toMatch(/^access\.jwt\./);
      expect(r.rawRefreshToken).toEqual(expect.any(String));
      expect(r.rawRefreshToken).not.toBe(raw);
      const old = refreshTokens.rows.find((t) => t.tokenHash === sha256(raw))!;
      expect(old.usedAt).toBeInstanceOf(Date);
      expect(old.replacedByTokenHash).toBe(sha256(r.rawRefreshToken!));
      expect(sessionsOf('student01')).toHaveLength(2); // cũ (giữ trong grace) + mới
    });

    it('UTCID02: không gửi refresh token → 401', async () => {
      expect(await failure(service.refresh(''))).toEqual([
        401,
        'Refresh token không được để trống',
      ]);
    });

    it('UTCID03: refresh token không có trong DB → 401', async () => {
      addRefresh('student01');
      expect(await failure(service.refresh('token-gia-mao'))).toEqual([
        401,
        'Refresh token không hợp lệ',
      ]);
      expect(sessionsOf('student01')).toHaveLength(1);
    });

    it('UTCID04: refresh token đã hết hạn → 401, không cấp token', async () => {
      const raw = addRefresh('student01', {
        expiresAt: new Date(Date.now() - MINUTE),
      });
      expect(await failure(service.refresh(raw))).toEqual([
        401,
        'Refresh token đã hết hạn',
      ]);
      expect(sessionsOf('student01')).toHaveLength(1);
    });

    it('UTCID05: tài khoản bị khóa sau khi đăng nhập → 401, xóa mọi phiên', async () => {
      const raw = addRefresh('banned01');
      addRefresh('banned01');
      expect(await failure(service.refresh(raw))).toEqual([
        401,
        'Tài khoản đã bị khóa',
      ]);
      expect(sessionsOf('banned01')).toHaveLength(0);
    });

    it('UTCID06: token vừa dùng 5 giây trước (2 tab cùng làm mới) → access token mới, giữ refresh cookie', async () => {
      const replacement = addRefresh('student01');
      const raw = addRefresh('student01', {
        usedAt: new Date(Date.now() - 5000),
        replacedByTokenHash: sha256(replacement),
      });
      const r = await service.refresh(raw);

      expect(r.accessToken).toMatch(/^access\.jwt\./);
      expect(r.rawRefreshToken).toBeNull();
      expect(sessionsOf('student01')).toHaveLength(2); // không cấp refresh token mới
    });

    it('UTCID07: token dùng đúng 10 giây trước (biên grace period) → vẫn cấp access token', async () => {
      const replacement = addRefresh('student01');
      const raw = addRefresh('student01', {
        usedAt: new Date(Date.now() - 10_000),
        replacedByTokenHash: sha256(replacement),
      });
      jest
        .spyOn(Date, 'now')
        .mockReturnValue(refreshTokens.rows[1].usedAt!.getTime() + 10_000);
      const r = await service.refresh(raw);
      expect(r.rawRefreshToken).toBeNull();
    });

    it('UTCID08: token đã dùng 11 giây trước (dùng lại token cũ) → nghi bị đánh cắp: xóa mọi phiên, 401', async () => {
      const replacement = addRefresh('student01');
      const raw = addRefresh('student01', {
        usedAt: new Date(Date.now() - 11_000),
        replacedByTokenHash: sha256(replacement),
      });
      expect(await failure(service.refresh(raw))).toEqual([
        401,
        'Phiên đăng nhập không hợp lệ, vui lòng đăng nhập lại',
      ]);
      expect(sessionsOf('student01')).toHaveLength(0);
    });

    it('UTCID09: token đã dùng trong grace nhưng không có token thay thế → xử lý như dùng lại: xóa mọi phiên, 401', async () => {
      const raw = addRefresh('student01', {
        usedAt: new Date(Date.now() - 2000),
      });
      addRefresh('student01');
      const [status] = await failure(service.refresh(raw));
      expect(status).toBe(401);
      expect(sessionsOf('student01')).toHaveLength(0);
    });
  });

  // ─────────────── logout() ───────────────

  describe('logout(): đăng xuất', () => {
    it('UTCID10: đăng xuất → chỉ xóa phiên của refresh token đang dùng', async () => {
      const raw = addRefresh('student01');
      addRefresh('student01'); // thiết bị khác
      await expect(service.logout(raw)).resolves.toEqual({ success: true });
      expect(sessionsOf('student01')).toHaveLength(1);
      expect(refreshTokens.rows.some((t) => t.tokenHash === sha256(raw))).toBe(
        false,
      );
    });

    it('UTCID11: đăng xuất không có refresh token (cookie đã mất) → vẫn thành công, không xóa gì', async () => {
      addRefresh('student01');
      await expect(service.logout('')).resolves.toEqual({ success: true });
      expect(refreshTokens.delete).not.toHaveBeenCalled();
    });
  });

  // ─────────────── register() ───────────────

  const registerDto = (over: Record<string, string> = {}) => ({
    fullName: 'Nguyễn Văn A',
    username: 'newbie01',
    email: 'newbie01@lexgo.vn',
    password: PASSWORD,
    confirmPassword: PASSWORD,
    ...over,
  });

  /** EMAIL_VERIFICATION_REQUIRED đọc lúc nạp module → nạp lại auth.service với cờ cần thử */
  const serviceWithVerification = (required: boolean) => {
    const saved = process.env.EMAIL_VERIFICATION_REQUIRED;
    process.env.EMAIL_VERIFICATION_REQUIRED = String(required);
    try {
      jest.isolateModules(() => {
        const { AuthService: Fresh } =
          jest.requireActual<typeof import('./auth.service')>('./auth.service');
        // bản nạp lại dùng Logger của một bản @nestjs/common khác → tắt log của bản đó
        const { Logger: FreshLogger } =
          jest.requireActual<typeof import('@nestjs/common')>('@nestjs/common');
        jest
          .spyOn(FreshLogger.prototype, 'error')
          .mockImplementation(() => undefined);
        service = makeService(Fresh);
      });
    } finally {
      if (saved === undefined) delete process.env.EMAIL_VERIFICATION_REQUIRED;
      else process.env.EMAIL_VERIFICATION_REQUIRED = saved;
    }
  };

  describe('register(): đăng ký', () => {
    it('UTCID12: thông tin hợp lệ (tắt xác minh email) → tạo tài khoản active, vai trò student, mật khẩu đã băm', async () => {
      const r = await service.register(registerDto(), IP);

      expect(r.message).toBe('Đăng ký thành công, bạn có thể đăng nhập ngay');
      const u = userOf('newbie01');
      expect(u).toMatchObject({
        email: 'newbie01@lexgo.vn',
        fullName: 'Nguyễn Văn A',
        status: 'active',
        roles: [{ id: 1, name: 'student' }],
      });
      expect(u.passwordHash).not.toBe(PASSWORD);
      await expect(verify(u.passwordHash!, PASSWORD)).resolves.toBe(true);
      expect(mail.sendVerificationEmail).not.toHaveBeenCalled();
    });

    it('UTCID13: mật khẩu xác nhận không khớp → 409, không tạo tài khoản', async () => {
      expect(
        await failure(
          service.register(registerDto({ confirmPassword: 'Khac@123' }), IP),
        ),
      ).toEqual([409, 'Mật khẩu xác nhận không khớp']);
      expect(users.save).not.toHaveBeenCalled();
    });

    it('UTCID14: username đã có người dùng → 409', async () => {
      expect(
        await failure(
          service.register(registerDto({ username: 'student01' }), IP),
        ),
      ).toEqual([409, 'username hoặc email đã được sử dụng']);
    });

    it('UTCID15: email đã có người dùng → 409', async () => {
      expect(
        await failure(
          service.register(registerDto({ email: 'student01@lexgo.vn' }), IP),
        ),
      ).toEqual([409, 'username hoặc email đã được sử dụng']);
      expect(users.save).not.toHaveBeenCalled();
    });

    it('UTCID16: DB chưa có vai trò student → tự tạo rồi gán', async () => {
      roles.rows = [];
      await service.register(registerDto(), IP);
      expect(roles.rows).toEqual([
        expect.objectContaining({ name: 'student' }),
      ]);
      expect(userOf('newbie01').roles).toEqual([
        expect.objectContaining({ name: 'student' }),
      ]);
    });

    it('UTCID17: lần đăng ký thứ 6 trong 1 giờ từ cùng IP → 429', async () => {
      seed(`register:ip:${IP}`, 5);
      const [status, message] = await failure(
        service.register(registerDto(), IP),
      );
      expect(status).toBe(429);
      expect(message).toMatch(/^Bạn đã thử quá nhiều lần/);
      expect(users.save).not.toHaveBeenCalled();
    });

    it('UTCID18: bật xác minh email → tài khoản chờ xác minh, lưu token (băm), gửi mail có link', async () => {
      serviceWithVerification(true);
      const r = await service.register(registerDto(), IP);

      expect(r.message).toBe(
        'Đăng ký thành công. Vui lòng kiểm tra email để xác minh tài khoản',
      );
      const u = userOf('newbie01');
      expect(u.status).toBe('pending_verify');
      expect(mail.sendVerificationEmail).toHaveBeenCalledTimes(1);
      const [to, , link] = mail.sendVerificationEmail.mock.calls[0] as [
        string,
        string,
        string,
      ];
      expect(to).toBe('newbie01@lexgo.vn');
      const raw = new URL(link).searchParams.get('token')!;
      expect(link).toMatch(/\/verify-email\?token=/);
      expect(verifyTokens.rows).toEqual([
        expect.objectContaining({ userId: u.id, tokenHash: sha256(raw) }),
      ]);
    });

    it('UTCID19: bật xác minh email, gửi mail lỗi (SMTP) → vẫn đăng ký thành công', async () => {
      serviceWithVerification(true);
      mail.sendVerificationEmail.mockRejectedValue(new Error('SMTP down'));
      const r = await service.register(registerDto(), IP);

      expect(r.message).toMatch(/^Đăng ký thành công/);
      expect(userOf('newbie01').status).toBe('pending_verify');
    });
  });

  // ─────────────── forgotPassword() ───────────────

  const GENERIC =
    'Nếu email đã đăng ký, chúng tôi đã gửi link đặt lại mật khẩu. Hãy kiểm tra hộp thư (cả thư mục Spam).';

  describe('forgotPassword(): quên mật khẩu', () => {
    it('UTCID20: email đã đăng ký → lưu token (băm) hết hạn sau 30 phút, gửi mail, thông báo chung', async () => {
      const r = await service.forgotPassword('student01@lexgo.vn', IP);

      expect(r.message).toBe(GENERIC);
      expect(mail.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
      const [to, , link, minutes] = mail.sendPasswordResetEmail.mock
        .calls[0] as [string, string, string, number];
      expect([to, minutes]).toEqual(['student01@lexgo.vn', 30]);
      const raw = new URL(link).searchParams.get('token')!;
      expect(resetTokens.rows).toHaveLength(1);
      const t = resetTokens.rows[0];
      expect(t.tokenHash).toBe(sha256(raw));
      expect(Math.round((t.expiresAt.getTime() - Date.now()) / MINUTE)).toBe(
        30,
      );
    });

    it('UTCID21: email chưa đăng ký → cùng thông báo, không lưu token, không gửi mail', async () => {
      const r = await service.forgotPassword('nobody@lexgo.vn', IP);
      expect(r.message).toBe(GENERIC);
      expect(resetTokens.rows).toHaveLength(0);
      expect(mail.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('UTCID22: tài khoản bị khóa → cùng thông báo, không gửi mail', async () => {
      const r = await service.forgotPassword('banned01@lexgo.vn', IP);
      expect(r.message).toBe(GENERIC);
      expect(mail.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('UTCID23: yêu cầu lại ngay sau lần trước (trong 60 giây) → 409, không gửi thêm mail', async () => {
      await service.forgotPassword('student01@lexgo.vn', IP);
      expect(
        await failure(service.forgotPassword('student01@lexgo.vn', IP)),
      ).toEqual([409, 'Vui lòng đợi một chút trước khi yêu cầu gửi lại email']);
      expect(mail.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
    });
  });

  // ─────────────── resetPassword() ───────────────

  /** Token đặt lại mật khẩu đang có trong DB cho user; trả token gốc (nằm trong link mail) */
  const addReset = (username: string, expiresInMin = 30) => {
    const raw = crypto.randomBytes(8).toString('hex');
    resetTokens.rows.push({
      id: `pr-${raw}`,
      userId: userOf(username).id,
      tokenHash: sha256(raw),
      expiresAt: new Date(Date.now() + expiresInMin * MINUTE),
    });
    return raw;
  };
  const resetDto = (token: string, over: Record<string, string> = {}) => ({
    token,
    password: NEW_PASSWORD,
    confirmPassword: NEW_PASSWORD,
    ...over,
  });

  describe('resetPassword(): đặt lại mật khẩu bằng link', () => {
    it('UTCID24: token hợp lệ → đổi mật khẩu, token dùng một lần, thu hồi mọi phiên, xóa đếm đăng nhập sai', async () => {
      const raw = addReset('student01');
      addRefresh('student01');
      addRefresh('student01');
      seed('login:fail:student01', 4);
      seed('login:fail:student01@lexgo.vn', 2);

      const r = await service.resetPassword(resetDto(raw), IP);

      expect(r.message).toBe('Đã đặt mật khẩu mới. Bạn có thể đăng nhập ngay.');
      await expect(
        verify(userOf('student01').passwordHash!, NEW_PASSWORD),
      ).resolves.toBe(true);
      expect(resetTokens.rows).toHaveLength(0);
      expect(sessionsOf('student01')).toHaveLength(0);
      expect(counter('login:fail:student01')).toBe(0);
      expect(counter('login:fail:student01@lexgo.vn')).toBe(0);
      expect(await failure(service.resetPassword(resetDto(raw), IP))).toEqual([
        401,
        'Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
      ]);
    });

    it('UTCID25: tài khoản đang chờ xác minh email → đặt mật khẩu xong được kích hoạt', async () => {
      const raw = addReset('pending01');
      await service.resetPassword(resetDto(raw), IP);
      expect(userOf('pending01').status).toBe('active');
    });

    it('UTCID26: link đã hết hạn → 401, mật khẩu giữ nguyên', async () => {
      const raw = addReset('student01', -1);
      expect(await failure(service.resetPassword(resetDto(raw), IP))).toEqual([
        401,
        'Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
      ]);
      expect(userOf('student01').passwordHash).toBe(passwordHash);
    });

    it('UTCID27: mật khẩu xác nhận không khớp → 409', async () => {
      const raw = addReset('student01');
      expect(
        await failure(
          service.resetPassword(
            resetDto(raw, { confirmPassword: 'Khac@123' }),
            IP,
          ),
        ),
      ).toEqual([409, 'Mật khẩu xác nhận không khớp']);
      expect(resetTokens.rows).toHaveLength(1);
    });
  });

  // ─────────────── changePassword() ───────────────

  const changeDto = (username: string, over: Record<string, unknown> = {}) => ({
    userId: userOf(username).id,
    currentPassword: PASSWORD,
    newPassword: NEW_PASSWORD,
    confirmPassword: NEW_PASSWORD,
    ...over,
  });

  describe('changePassword(): đổi mật khẩu khi đang đăng nhập', () => {
    it('UTCID28: đúng mật khẩu hiện tại → đổi mật khẩu, thu hồi phiên cũ, cấp phiên mới cho thiết bị đang dùng', async () => {
      const old = addRefresh('student01');
      const r = await service.changePassword(changeDto('student01'));

      await expect(
        verify(userOf('student01').passwordHash!, NEW_PASSWORD),
      ).resolves.toBe(true);
      expect(r.rawRefreshToken).toEqual(expect.any(String));
      const left = sessionsOf('student01');
      expect(left).toHaveLength(1);
      expect(left[0].tokenHash).toBe(sha256(r.rawRefreshToken));
      expect(left[0].tokenHash).not.toBe(sha256(old));
    });

    it('UTCID29: sai mật khẩu hiện tại → 400 (không phải 401), tăng đếm sai', async () => {
      expect(
        await failure(
          service.changePassword(
            changeDto('student01', { currentPassword: 'Sai@1234' }),
          ),
        ),
      ).toEqual([400, 'Mật khẩu hiện tại không đúng']);
      expect(counter('pwchange:fail:id-student01')).toBe(1);
      expect(userOf('student01').passwordHash).toBe(passwordHash);
    });

    it('UTCID30: đã sai 5 lần → lần sau bị chặn 429 kể cả khi nhập đúng', async () => {
      seed('pwchange:fail:id-student01', 5);
      const [status] = await failure(
        service.changePassword(changeDto('student01')),
      );
      expect(status).toBe(429);
      expect(userOf('student01').passwordHash).toBe(passwordHash);
    });

    it('UTCID31: mật khẩu mới trùng mật khẩu hiện tại → 400', async () => {
      expect(
        await failure(
          service.changePassword(
            changeDto('student01', {
              newPassword: PASSWORD,
              confirmPassword: PASSWORD,
            }),
          ),
        ),
      ).toEqual([400, 'Mật khẩu mới phải khác mật khẩu hiện tại']);
    });

    it('UTCID32: tài khoản chỉ đăng nhập Google (chưa có mật khẩu) → đặt mật khẩu, không cần mật khẩu hiện tại', async () => {
      const r = await service.changePassword(
        changeDto('google01', { currentPassword: undefined }),
      );
      await expect(
        verify(userOf('google01').passwordHash!, NEW_PASSWORD),
      ).resolves.toBe(true);
      expect(r.accessToken).toMatch(/^access\.jwt\./);
    });

    it('UTCID33: mật khẩu nhập lại không khớp → 400', async () => {
      expect(
        await failure(
          service.changePassword(
            changeDto('student01', { confirmPassword: 'Khac@123' }),
          ),
        ),
      ).toEqual([400, 'Mật khẩu nhập lại không khớp']);
    });
  });
});
