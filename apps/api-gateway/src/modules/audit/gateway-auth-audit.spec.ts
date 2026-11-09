/**
 * F11 – Xác thực và nhật ký quản trị ở gateway: JwtAuthGuard, AuditInterceptor, AuditService (FR-25).
 * Mỗi `it` là một ca UTCID trong scripts/testing/specs/F11.json (sheet F11_GatewayNhatKy của
 * docs/testing/Lexgo_TestCase.xlsx); sửa ca ở một bên thì sửa cả hai.
 *
 * JWT thật: cặp khóa RSA sinh trong test, ký RS256 bằng JwtService như user-svc, gateway kiểm bằng
 * JWT_PUBLIC_KEY. @Public() và Reflector thật. Request / response express và fetch (user-svc) là bản giả.
 */
import { UnauthorizedException, Logger } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { EventEmitter } from 'events';
import * as crypto from 'crypto';
import { lastValueFrom, of } from 'rxjs';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Public } from '../auth/public.decorator';
import { AuditInterceptor } from './audit.interceptor';
import { AuditService, type AuditEntry } from './audit.service';

const keyPair = () =>
  crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
const KEYS = keyPair();
const OTHER_KEYS = keyPair();

const ADMIN = { sub: 'u-admin', username: 'admin01', roles: ['admin'] };
const CM = { sub: 'u-cm', username: 'cm01', roles: ['content_manager'] };
const STUDENT = { sub: 'u-st', username: 'student01', roles: ['student'] };

const jwt = new JwtService({});
const sign = (payload: object, privateKey = KEYS.privateKey, expiresIn = 900) =>
  jwt.sign(payload, { privateKey, algorithm: 'RS256', expiresIn });

/** Token HS256 ký bằng chính public key (tấn công nhầm thuật toán: ai cũng có public key) */
const hs256WithPublicKey = (payload: object) => {
  const b64 = (o: object) =>
    Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    ...payload,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 900,
  })}`;
  const sig = crypto
    .createHmac('sha256', KEYS.publicKey)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
};

// Controller mẫu để Reflector đọc metadata @Public() như route thật
class ProtectedController {
  handle(this: void) {}
}
class MixedController {
  @Public()
  open(this: void) {}
}
@Public()
class PublicController {
  handle(this: void) {}
}
const ROUTES = {
  'Cần đăng nhập': [ProtectedController, ProtectedController.prototype.handle],
  '@Public() ở route': [MixedController, MixedController.prototype.open],
  '@Public() ở controller': [
    PublicController,
    PublicController.prototype.handle,
  ],
} as const;

type FakeReq = {
  method: string;
  originalUrl: string;
  headers: Record<string, string>;
  cookies?: Record<string, string>;
  user?: Record<string, unknown>;
  body?: unknown;
  query?: Record<string, unknown>;
  ip?: string;
};

const context = (
  req: FakeReq,
  route: keyof typeof ROUTES = 'Cần đăng nhập',
  res: object = {},
) => {
  const [cls, handler] = ROUTES[route];
  return {
    getHandler: () => handler,
    getClass: () => cls,
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ExecutionContext;
};

describe('F11 – Xác thực và nhật ký quản trị ở gateway', () => {
  const realFetch = global.fetch;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    process.env.JWT_PUBLIC_KEY = KEYS.publicKey;
    process.env.USER_SVC_URL = 'http://user-svc:3001';
    process.env.INTERNAL_SECRET = 'secret-noi-bo';
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    global.fetch = realFetch;
  });

  // ─────────────── JwtAuthGuard ───────────────

  describe('JwtAuthGuard: cookie access_token → req.user + Bearer', () => {
    const guard = new JwtAuthGuard(jwt, new Reflector());
    const request = (
      cookie?: string,
      headers: Record<string, string> = {},
    ): FakeReq => ({
      method: 'GET',
      originalUrl: '/practice-svc/attempts',
      headers: { ...headers },
      cookies: cookie ? { access_token: cookie } : {},
    });
    const reject = (req: FakeReq, route?: keyof typeof ROUTES) => {
      try {
        guard.canActivate(context(req, route));
      } catch (e) {
        expect(e).toBeInstanceOf(UnauthorizedException);
        return (e as UnauthorizedException).message;
      }
      throw new Error('Guard không chặn');
    };

    it('UTCID01: route cần đăng nhập, cookie hợp lệ → cho qua, gắn req.user, thêm Authorization: Bearer', () => {
      const token = sign(ADMIN);
      const req = request(token);
      expect(guard.canActivate(context(req))).toBe(true);
      expect(req.user).toMatchObject(ADMIN);
      expect(req.headers.authorization).toBe(`Bearer ${token}`);
    });

    it('UTCID02: route cần đăng nhập, không có cookie → 401 "Chưa đăng nhập"', () => {
      expect(reject(request())).toBe('Chưa đăng nhập');
    });

    it('UTCID03: token đã hết hạn → 401', () => {
      const req = request(sign(STUDENT, KEYS.privateKey, -10));
      expect(reject(req)).toBe('Token không hợp lệ hoặc đã hết hạn');
      expect(req.user).toBeUndefined();
    });

    it('UTCID04: token ký bằng khóa khác (giả mạo) → 401', () => {
      const req = request(sign(ADMIN, OTHER_KEYS.privateKey));
      expect(reject(req)).toBe('Token không hợp lệ hoặc đã hết hạn');
      expect(req.headers.authorization).toBeUndefined();
    });

    it('UTCID05: token HS256 ký bằng public key (nhầm thuật toán) → 401', () => {
      expect(reject(request(hs256WithPublicKey(ADMIN)))).toBe(
        'Token không hợp lệ hoặc đã hết hạn',
      );
    });

    it('UTCID06: route @Public(), không có cookie → cho qua, không có user', () => {
      const req = request();
      expect(guard.canActivate(context(req, '@Public() ở route'))).toBe(true);
      expect(req.user).toBeUndefined();
      expect(req.headers.authorization).toBeUndefined();
    });

    it('UTCID07: route @Public(), token hết hạn → vẫn cho qua nhưng không gắn user, không chuyển token xuống service', () => {
      const req = request(sign(ADMIN, KEYS.privateKey, -10));
      expect(guard.canActivate(context(req, '@Public() ở route'))).toBe(true);
      expect(req.user).toBeUndefined();
      expect(req.headers.authorization).toBeUndefined();
    });

    it('UTCID08: route @Public() (proxy content-svc), cookie hợp lệ → vẫn gắn user + Bearer cho service phía sau', () => {
      const token = sign(CM);
      const req = request(token);
      expect(guard.canActivate(context(req, '@Public() ở controller'))).toBe(
        true,
      );
      expect(req.user).toMatchObject(CM);
      expect(req.headers.authorization).toBe(`Bearer ${token}`);
    });

    it('UTCID09: client tự gửi x-internal-secret → bị gỡ trước khi chuyển tiếp', () => {
      const pub = request(undefined, { 'x-internal-secret': 'secret-noi-bo' });
      guard.canActivate(context(pub, '@Public() ở controller'));
      expect(pub.headers['x-internal-secret']).toBeUndefined();

      const prot = request(undefined, { 'x-internal-secret': 'secret-noi-bo' });
      reject(prot);
      expect(prot.headers['x-internal-secret']).toBeUndefined();
    });
  });

  // ─────────────── AuditInterceptor ───────────────

  describe('AuditInterceptor: ghi nhật ký thao tác của admin / content_manager', () => {
    let audit: { send: jest.Mock<void, [AuditEntry]> };
    let interceptor: AuditInterceptor;

    beforeEach(() => {
      audit = { send: jest.fn<void, [AuditEntry]>() };
      interceptor = new AuditInterceptor(audit as unknown as AuditService);
    });

    /** Chạy một request qua interceptor; trả response giả để phát 'finish' */
    const run = async (
      method: string,
      originalUrl: string,
      user: Record<string, unknown> | undefined,
      extra: Partial<FakeReq> = {},
      statusCode = 201,
    ) => {
      const res = Object.assign(new EventEmitter(), { statusCode });
      const req: FakeReq = {
        method,
        originalUrl,
        headers: { 'user-agent': 'Mozilla/5.0' },
        user,
        body: {},
        query: {},
        ip: '203.0.113.7',
        ...extra,
      };
      const out: unknown = await lastValueFrom(
        interceptor.intercept(context(req, 'Cần đăng nhập', res), {
          handle: () => of('ok'),
        }),
      );
      expect(out).toBe('ok'); // không đổi kết quả của route
      return res;
    };
    const finish = (res: EventEmitter) => res.emit('finish');

    it('UTCID10: admin POST tạo câu hỏi → ghi 1 dòng sau khi trả response: service, đường dẫn, mã kết quả, người làm', async () => {
      const res = await run('POST', '/content-svc/questions', ADMIN, {
        body: { title: 'Câu P5', difficulty: 'medium' },
        headers: { 'user-agent': 'Mozilla/5.0', 'x-admin-request': 'true' },
      });
      expect(audit.send).not.toHaveBeenCalled(); // chưa gửi response
      finish(res);
      expect(audit.send).toHaveBeenCalledTimes(1);
      expect(audit.send.mock.calls[0][0]).toEqual({
        actorId: 'u-admin',
        actorUsername: 'admin01',
        actorRoles: ['admin'],
        service: 'content-svc',
        method: 'POST',
        path: '/questions',
        statusCode: 201,
        detail: { title: 'Câu P5', difficulty: 'medium', portal: 'admin' },
        ip: '203.0.113.7',
        userAgent: 'Mozilla/5.0',
      });
    });

    it('UTCID11: content_manager PATCH bị từ chối (403) → vẫn ghi, kèm mã 403', async () => {
      const res = await run(
        'PATCH',
        '/content-svc/tests/t1/publish',
        CM,
        {},
        403,
      );
      finish(res);
      expect(audit.send.mock.calls[0][0]).toMatchObject({
        actorUsername: 'cm01',
        method: 'PATCH',
        path: '/tests/t1/publish',
        statusCode: 403,
      });
    });

    it('UTCID12: admin DELETE → ghi', async () => {
      finish(await run('DELETE', '/user-svc/users/u9', ADMIN, {}, 200));
      expect(audit.send.mock.calls[0][0]).toMatchObject({
        service: 'user-svc',
        method: 'DELETE',
        path: '/users/u9',
      });
    });

    it('UTCID13: học viên POST (nộp bài) → không ghi', async () => {
      finish(await run('POST', '/practice-svc/attempts/submit', STUDENT));
      expect(audit.send).not.toHaveBeenCalled();
    });

    it('UTCID28: vai trò khác được cấp quyền admin.portal (ma trận phân quyền) PUT → vẫn ghi', async () => {
      const granted = { ...STUDENT, permissions: ['admin.portal'] };
      finish(
        await run('PUT', '/user-svc/roles/3/permissions', granted, {}, 200),
      );
      expect(audit.send.mock.calls[0][0]).toMatchObject({
        actorUsername: 'student01',
        service: 'user-svc',
        method: 'PUT',
        path: '/roles/3/permissions',
      });
    });

    it('UTCID14: admin GET (chỉ xem) → không ghi', async () => {
      finish(await run('GET', '/content-svc/questions', ADMIN, {}, 200));
      expect(audit.send).not.toHaveBeenCalled();
    });

    it('UTCID15: chưa đăng nhập POST → không ghi', async () => {
      finish(await run('POST', '/content-svc/questions', undefined, {}, 401));
      expect(audit.send).not.toHaveBeenCalled();
    });

    it('UTCID16: POST chỉ đọc (kiểm tra bản nháp câu hỏi, có query string) → không ghi', async () => {
      finish(await run('POST', '/content-svc/questions/check?draft=1', ADMIN));
      expect(audit.send).not.toHaveBeenCalled();
    });

    it('UTCID17: admin xem lời giải AI của câu (/questions/:id/explain) → không ghi', async () => {
      finish(await run('POST', '/content-svc/questions/q1/explain', ADMIN));
      expect(audit.send).not.toHaveBeenCalled();
    });

    it('UTCID18: admin hỏi AI Coach / gợi ý soạn câu → không ghi', async () => {
      finish(await run('POST', '/ai-svc/coach/runs', ADMIN));
      finish(await run('POST', '/ai-svc/assist/question', ADMIN));
      expect(audit.send).not.toHaveBeenCalled();
    });

    it('UTCID19: đường dẫn giống danh sách bỏ qua nhưng là thao tác ghi (/questions/q1/approve) → vẫn ghi', async () => {
      finish(await run('POST', '/content-svc/questions/q1/approve', ADMIN));
      expect(audit.send).toHaveBeenCalledTimes(1);
    });

    it('UTCID20: có query string → đường dẫn bỏ query, giá trị query ngắn vào chi tiết', async () => {
      finish(
        await run('POST', '/content-svc/tests/import?mode=draft', ADMIN, {
          query: { mode: 'draft' },
        }),
      );
      expect(audit.send.mock.calls[0][0]).toMatchObject({
        path: '/tests/import',
        detail: { query: { mode: 'draft' }, portal: 'client' },
      });
    });

    it('UTCID21: user-agent dài hơn 300 ký tự → cắt còn 300', async () => {
      finish(
        await run('PUT', '/content-svc/tests/t1', ADMIN, {
          headers: { 'user-agent': 'x'.repeat(500) },
        }),
      );
      expect(audit.send.mock.calls[0][0].userAgent).toHaveLength(300);
    });
  });

  // ─────────────── AuditService ───────────────

  describe('AuditService: chọn chi tiết và gửi sang user-svc', () => {
    it('UTCID22: body có mật khẩu / token → chỉ ghi các trường cho phép, không bao giờ ghi mật khẩu', () => {
      const detail = AuditService.pickDetail({
        password: 'Lexgo@2026',
        newPassword: 'Lexgo@2027',
        accessToken: 'jwt',
        status: 'approved',
        reason: 'Đáp án B cũng đúng',
        part: 5,
      });
      expect(detail).toEqual({
        status: 'approved',
        reason: 'Đáp án B cũng đúng',
        part: 5,
      });
    });

    it('UTCID23: chuỗi dài 250 ký tự → cắt còn 200; chuỗi rỗng / toàn khoảng trắng → bỏ', () => {
      const detail = AuditService.pickDetail({
        note: 'a'.repeat(250),
        title: '   ',
        name: '',
      });
      expect(detail).toEqual({ note: 'a'.repeat(200) });
    });

    it('UTCID24: trường mảng (duyệt hàng loạt) → chỉ ghi số phần tử; body là mảng → itemsCount', () => {
      expect(
        AuditService.pickDetail({
          ids: Array.from({ length: 30 }, (_, i) => i),
        }),
      ).toEqual({ idsCount: 30 });
      expect(AuditService.pickDetail([{ a: 1 }, { a: 2 }])).toEqual({
        itemsCount: 2,
      });
    });

    it('UTCID29: sửa ma trận phân quyền → ghi nguyên danh sách mã quyền (tối đa 50, mỗi mã 60 ký tự)', () => {
      expect(
        AuditService.pickDetail({
          permissions: ['question.manage', 7, 'test.publish'],
        }),
      ).toEqual({ permissions: ['question.manage', 'test.publish'] });
      const many = AuditService.pickDetail({
        permissions: Array.from({ length: 60 }, () => 'x'.repeat(80)),
      }) as { permissions: string[] };
      expect(many.permissions).toHaveLength(50);
      expect(many.permissions[0]).toHaveLength(60);
    });

    it('UTCID25: giá trị query dài hơn 100 ký tự → bỏ, đúng 100 ký tự → giữ', () => {
      const detail = AuditService.pickDetail(
        {},
        { a: 'x'.repeat(101), b: 'y'.repeat(100) },
      );
      expect(detail).toEqual({ query: { b: 'y'.repeat(100) } });
    });

    it('UTCID26: gửi nhật ký sang user-svc kèm x-internal-secret', async () => {
      const fetchMock = jest.fn(() =>
        Promise.resolve({ ok: true, status: 201 }),
      );
      global.fetch = fetchMock as unknown as typeof fetch;
      new AuditService().send({
        service: 'content-svc',
        method: 'POST',
        path: '/questions',
        statusCode: 201,
      });
      await new Promise((r) => setImmediate(r));

      const [url, init] = fetchMock.mock.calls[0] as unknown as [
        string,
        RequestInit,
      ];
      expect(url).toBe('http://user-svc:3001/audit-logs/internal');
      expect(init.headers).toMatchObject({
        'x-internal-secret': 'secret-noi-bo',
      });
      expect(warn).not.toHaveBeenCalled();
    });

    it('UTCID27: user-svc không phản hồi → không ném lỗi, chỉ ghi cảnh báo', async () => {
      global.fetch = jest.fn(() =>
        Promise.reject(new TypeError('fetch failed')),
      );
      expect(() =>
        new AuditService().send({
          service: 'content-svc',
          method: 'POST',
          path: '/questions',
          statusCode: 201,
        }),
      ).not.toThrow();
      await new Promise((r) => setImmediate(r));
      expect(warn).toHaveBeenCalledWith(
        expect.stringMatching(/^Không ghi được nhật ký POST \/questions/),
      );
    });
  });
});
