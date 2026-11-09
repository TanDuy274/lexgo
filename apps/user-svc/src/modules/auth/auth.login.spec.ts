/**
 * F5 – Đăng nhập và phân quyền: AuthService.login() cùng RateLimitService thật (NFR-9) trên Redis giả trong bộ nhớ.
 * Mỗi `it` là một ca UTCID trong scripts/testing/specs/F5.json (sheet F5_DangNhap của docs/testing/Lexgo_TestCase.xlsx);
 * sửa ca ở một bên thì sửa cả hai.
 *
 * AuthService và RateLimitService đều tự `new Redis()` → mock cả module ioredis. Mật khẩu băm thật bằng
 * @node-rs/argon2, repo và JwtService là bản giả.
 */
import { HttpException, Logger } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import { hash } from '@node-rs/argon2';
import Redis from 'ioredis';
import type { Repository } from 'typeorm';
import type { MailService } from '../mail/mail.service';
import type { User } from '../users/entities/user.entity';
import { AuthService } from './auth.service';
import type { LoginDto } from './dto/login.dto';
import { RateLimitService } from './rate-limit.service';

jest.mock('ioredis', () => {
  /** Redis giả dùng chung một kho cho mọi instance (như một server Redis thật) */
  class MockRedis {
    static store = new Map<string, { value: number; expiresAt?: number }>();
    static failing = false;

    private live(key: string) {
      const e = MockRedis.store.get(key);
      if (e?.expiresAt && e.expiresAt <= Date.now()) {
        MockRedis.store.delete(key);
        return undefined;
      }
      return e;
    }
    private guard() {
      if (MockRedis.failing)
        throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
    }
    incr(key: string) {
      return Promise.resolve().then(() => {
        this.guard();
        const e = this.live(key) ?? { value: 0 };
        e.value += 1;
        MockRedis.store.set(key, e);
        return e.value;
      });
    }
    expire(key: string, seconds: number) {
      return Promise.resolve().then(() => {
        this.guard();
        const e = this.live(key);
        if (e) e.expiresAt = Date.now() + seconds * 1000;
        return e ? 1 : 0;
      });
    }
    get(key: string) {
      return Promise.resolve().then(() => {
        this.guard();
        const e = this.live(key);
        return e ? String(e.value) : null;
      });
    }
    ttl(key: string) {
      return Promise.resolve().then(() => {
        this.guard();
        const e = this.live(key);
        if (!e) return -2;
        return e.expiresAt ? Math.ceil((e.expiresAt - Date.now()) / 1000) : -1;
      });
    }
    del(key: string) {
      return Promise.resolve().then(() => {
        this.guard();
        return MockRedis.store.delete(key) ? 1 : 0;
      });
    }
    disconnect() {}
  }
  return { __esModule: true, default: MockRedis };
});

const FakeRedis = Redis as unknown as {
  store: Map<string, { value: number; expiresAt?: number }>;
  failing: boolean;
};

const PASSWORD = 'Lexgo@2026';
const IP = '203.0.113.7';
const DAY = 24 * 60 * 60 * 1000;

type Account = Partial<User> & { roleNames: string[] };

/** Ma trận vai trò–quyền mặc định (rút gọn, theo migration SeedPermissions) thay cho PermissionsService đọc DB */
const ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: ['admin.portal', 'question.review', 'role.manage', 'user.manage'],
  content_manager: ['admin.portal', 'question.manage'],
  student: ['practice.submit'],
};
const fakePermissions = {
  forRoles: (roles: string[]) =>
    Promise.resolve(
      [...new Set(roles.flatMap((r) => ROLE_PERMISSIONS[r] ?? []))].sort(),
    ),
};

describe('F5 – Đăng nhập và phân quyền', () => {
  let passwordHash: string;
  let users: User[];
  let service: AuthService;
  let rateLimit: RateLimitService;
  let jwtSign: jest.Mock;
  let warnSpy: jest.SpyInstance;
  let refreshSave: jest.Mock;
  /** Dựng AuthService (có thể là bản nạp lại module, xem UTCID18) với repo / Redis giả của ca hiện tại */
  let makeService: (Ctor: typeof AuthService) => AuthService;

  const makeUser = ({ roleNames, ...u }: Account): User =>
    ({
      id: `id-${u.username}`,
      fullName: u.username,
      status: 'active',
      passwordHash,
      roles: roleNames.map((name, i) => ({ id: i + 1, name })),
      ...u,
    }) as unknown as User;

  const login = (
    usernameOrEmail: string,
    password = PASSWORD,
    extra: Partial<LoginDto> = {},
  ) => service.login({ usernameOrEmail, password, ...extra }, IP);

  /** Lỗi HTTP mà login() ném ra: [mã, thông báo]. Nhận theo hình dạng HttpException (không dùng instanceof):
   *  bản module nạp lại ở UTCID18 ném lỗi của một bản @nestjs/common khác. */
  const failure = async (p: Promise<unknown>): Promise<[number, string]> => {
    try {
      await p;
    } catch (e) {
      const err = e as Partial<HttpException>;
      if (typeof err.getStatus !== 'function' || !err.getResponse) throw e;
      const body = err.getResponse() as string | { message: string };
      return [err.getStatus(), typeof body === 'string' ? body : body.message];
    }
    throw new Error('login() không ném lỗi');
  };

  const failCount = (identifier: string) =>
    FakeRedis.store.get(`rl:login:fail:${identifier}`)?.value ?? 0;
  const seed = (key: string, value: number) =>
    FakeRedis.store.set(`rl:${key}`, {
      value,
      expiresAt: Date.now() + 15 * 60 * 1000,
    });
  const refreshDays = (r: { expiresAt: Date }) =>
    Math.round((r.expiresAt.getTime() - Date.now()) / DAY);

  beforeAll(async () => {
    passwordHash = await hash(PASSWORD);
  });

  beforeEach(() => {
    delete process.env.REFRESH_TOKEN_EXPIRES_IN_DAYS;
    delete process.env.AUTH_RATE_LIMIT_ENABLED;
    FakeRedis.store.clear();
    FakeRedis.failing = false;
    warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    users = [
      makeUser({
        username: 'student01',
        email: 'student01@lexgo.vn',
        roleNames: ['student'],
      }),
      makeUser({
        username: 'admin01',
        email: 'admin01@lexgo.vn',
        roleNames: ['admin'],
      }),
      makeUser({
        username: 'cm01',
        email: 'cm01@lexgo.vn',
        roleNames: ['content_manager'],
      }),
      makeUser({
        username: 'banned01',
        email: 'banned01@lexgo.vn',
        status: 'banned',
        roleNames: ['student'],
      }),
      makeUser({
        username: 'google01',
        email: 'google01@gmail.com',
        passwordHash: null,
        roleNames: ['student'],
      }),
      makeUser({
        username: 'pending01',
        email: 'pending01@lexgo.vn',
        status: 'pending_verify',
        roleNames: ['student'],
      }),
    ];
    const userRepo = {
      findOne: jest.fn(
        ({ where }: { where: { email?: string; username?: string } }) =>
          Promise.resolve(
            users.find((u) =>
              where.email
                ? u.email === where.email
                : u.username === where.username,
            ) ?? null,
          ),
      ),
    };
    refreshSave = jest.fn((e: unknown) => Promise.resolve(e));
    jwtSign = jest.fn(() => 'signed.jwt.token');
    rateLimit = new RateLimitService();
    makeService = (Ctor) =>
      new Ctor(
        userRepo as unknown as Repository<User>,
        {} as never,
        { save: refreshSave } as never,
        {} as never,
        {} as never,
        {} as never,
        { sign: jwtSign } as unknown as JwtService,
        {} as MailService,
        rateLimit,
        fakePermissions as never,
      );
    service = makeService(AuthService);
  });

  afterEach(() => jest.restoreAllMocks());

  it('UTCID01: học viên đăng nhập đúng ở trang học viên → cấp token, refresh 7 ngày', async () => {
    const r = await login('student01', PASSWORD, { portal: 'client' });
    expect(r.accessToken).toBe('signed.jwt.token');
    expect(r.user).toEqual({
      id: 'id-student01',
      username: 'student01',
      fullName: 'student01',
      roles: ['student'],
      permissions: ['practice.submit'],
    });
    expect(jwtSign).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'id-student01', roles: ['student'] }),
    );
    expect(refreshSave).toHaveBeenCalledTimes(1);
    expect(refreshDays(r)).toBe(7);
  });

  it('UTCID02: chọn “Ghi nhớ đăng nhập” → refresh 30 ngày', async () => {
    const r = await login('student01', PASSWORD, {
      portal: 'client',
      rememberMe: true,
    });
    expect(refreshDays(r)).toBe(30);
  });

  it('UTCID03: admin vào trang quản trị → cấp token', async () => {
    const r = await login('admin01', PASSWORD, { portal: 'admin' });
    expect(r.user.roles).toEqual(['admin']);
    // JWT mang claim permissions để các service kiểm quyền (PermissionsGuard)
    expect(jwtSign).toHaveBeenCalledWith(
      expect.objectContaining({
        roles: ['admin'],
        permissions: ROLE_PERMISSIONS.admin.slice().sort(),
      }),
    );
  });

  it('UTCID04: content_manager vào trang quản trị → cấp token', async () => {
    const r = await login('cm01', PASSWORD, { portal: 'admin' });
    expect(r.user.roles).toEqual(['content_manager']);
  });

  it('UTCID05: học viên vào trang quản trị → 403', async () => {
    expect(
      await failure(login('student01', PASSWORD, { portal: 'admin' })),
    ).toEqual([
      403,
      'Tài khoản của bạn không có quyền truy cập trang quản trị',
    ]);
    expect(refreshSave).not.toHaveBeenCalled();
    expect(failCount('student01')).toBe(0); // mật khẩu đúng: không tính là lần sai
  });

  it('UTCID06: sai mật khẩu → 401, bộ đếm sai tăng 1', async () => {
    expect(await failure(login('student01', 'wrong-pass'))).toEqual([
      401,
      'Sai thông tin đăng nhập',
    ]);
    expect(failCount('student01')).toBe(1);
  });

  it('UTCID07: tài khoản không tồn tại → cùng thông báo 401 (chống dò tài khoản)', async () => {
    expect(await failure(login('ghost99'))).toEqual([
      401,
      'Sai thông tin đăng nhập',
    ]);
    expect(failCount('ghost99')).toBe(1);
  });

  it('UTCID08: tài khoản bị khóa (banned) → cùng thông báo 401', async () => {
    expect(await failure(login('banned01'))).toEqual([
      401,
      'Sai thông tin đăng nhập',
    ]);
    expect(failCount('banned01')).toBe(1);
  });

  it('UTCID09: tài khoản chỉ đăng nhập Google → 401 riêng, không tăng bộ đếm sai', async () => {
    expect(await failure(login('google01'))).toEqual([
      401,
      'Tài khoản này đăng nhập bằng Google, vui lòng dùng nút "Đăng nhập với Google"',
    ]);
    expect(failCount('google01')).toBe(0);
  });

  it('UTCID10: đã sai 4 lần, lần thứ 5 sai → vẫn 401, bộ đếm lên 5', async () => {
    seed('login:fail:student01', 4);
    expect(await failure(login('student01', 'wrong-pass'))).toEqual([
      401,
      'Sai thông tin đăng nhập',
    ]);
    expect(failCount('student01')).toBe(5);
  });

  it('UTCID11: đã sai 5 lần, nhập đúng mật khẩu → 429, khóa 15 phút', async () => {
    seed('login:fail:student01', 5);
    expect(await failure(login('student01'))).toEqual([
      429,
      'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút.',
    ]);
    expect(refreshSave).not.toHaveBeenCalled();
    expect(failCount('student01')).toBe(5); // chỉ kiểm tra, không tính thêm lượt
  });

  it('UTCID12: đã sai 4 lần, nhập đúng → đăng nhập được, xóa bộ đếm sai', async () => {
    seed('login:fail:student01', 4);
    await expect(login('student01')).resolves.toHaveProperty('accessToken');
    expect(FakeRedis.store.has('rl:login:fail:student01')).toBe(false);
  });

  it('UTCID13: cùng IP đăng nhập đúng 30 lần → lượt thứ 30 vẫn được', async () => {
    for (let i = 0; i < 29; i++) await login('student01');
    await expect(login('student01')).resolves.toHaveProperty('accessToken');
    expect(FakeRedis.store.get(`rl:login:ip:${IP}`)?.value).toBe(30);
  });

  it('UTCID14: cùng IP đăng nhập đúng lần thứ 31 → 429', async () => {
    for (let i = 0; i < 30; i++) await login('student01');
    const [status, message] = await failure(login('student01'));
    expect(status).toBe(429);
    expect(message).toBe(
      'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút.',
    );
    expect(failCount('student01')).toBe(0); // giới hạn theo IP, không phải lần sai
  });

  it('UTCID15: Redis lỗi → bỏ qua giới hạn, vẫn đăng nhập được', async () => {
    FakeRedis.failing = true;
    await expect(login('student01')).resolves.toHaveProperty('accessToken');
    expect(warnSpy).toHaveBeenCalled();
    expect(FakeRedis.store.size).toBe(0); // không đếm được lượt nào
  });

  it('UTCID16: đăng nhập bằng email → tìm theo email, cấp token', async () => {
    const r = await login('student01@lexgo.vn');
    expect(r.user.username).toBe('student01');
  });

  it('UTCID17: bộ đếm sai không phân biệt hoa thường: 5 lần sai “STUDENT01” khóa cả “student01”', async () => {
    for (let i = 0; i < 5; i++) await failure(login('STUDENT01', 'wrong-pass'));
    expect(failCount('student01')).toBe(5);
    const [status] = await failure(login('student01'));
    expect(status).toBe(429);
    expect(failCount('student01')).toBe(5);
  });

  /** EMAIL_VERIFICATION_REQUIRED đọc lúc nạp module → nạp lại auth.service với cờ cần thử */
  const serviceWithVerification = (required: boolean) => {
    const saved = process.env.EMAIL_VERIFICATION_REQUIRED;
    process.env.EMAIL_VERIFICATION_REQUIRED = String(required);
    try {
      jest.isolateModules(() => {
        const { AuthService: Fresh } =
          jest.requireActual<typeof import('./auth.service')>('./auth.service');
        service = makeService(Fresh);
      });
    } finally {
      if (saved === undefined) delete process.env.EMAIL_VERIFICATION_REQUIRED;
      else process.env.EMAIL_VERIFICATION_REQUIRED = saved;
    }
  };

  it('UTCID18: bật xác minh email, tài khoản chưa xác minh → 403', async () => {
    serviceWithVerification(true);
    expect(await failure(login('pending01'))).toEqual([
      403,
      'Vui lòng xác minh email trước khi đăng nhập',
    ]);
    expect(failCount('pending01')).toBe(0);
    expect(refreshSave).not.toHaveBeenCalled();
  });

  it('UTCID19: tắt xác minh email, tài khoản chưa xác minh → đăng nhập được', async () => {
    serviceWithVerification(false);
    await expect(login('pending01')).resolves.toHaveProperty('accessToken');
  });
});
