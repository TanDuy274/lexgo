import type { NextFunction, Request, Response } from 'express';
import { allowedHosts, createOriginCheck } from './origin-check.middleware';

function run(
  env: NodeJS.ProcessEnv,
  method: string,
  headers: Record<string, string>,
) {
  const next = jest.fn();
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const req = {
    method,
    originalUrl: '/practice-svc/attempts/submit',
    headers: { host: 'localhost', ...headers },
  } as unknown as Request;
  createOriginCheck(env)(
    req,
    { status } as unknown as Response,
    next as NextFunction,
  );
  return { passed: next.mock.calls.length === 1, status };
}

const PROD = {
  NODE_ENV: 'production',
  APP_PUBLIC_URL: 'https://lexgo.phantanduy.io.vn',
};

describe('Kiểm tra Origin (CSRF)', () => {
  it('cho qua GET dù Origin lạ', () => {
    expect(run(PROD, 'GET', { origin: 'https://evil.com' }).passed).toBe(true);
  });

  it('cho qua POST cùng host với request', () => {
    expect(
      run(PROD, 'POST', {
        host: 'lexgo.phantanduy.io.vn',
        origin: 'https://lexgo.phantanduy.io.vn',
      }).passed,
    ).toBe(true);
  });

  it('cho qua POST từ host của APP_PUBLIC_URL dù Host nội bộ khác', () => {
    expect(
      run(PROD, 'POST', {
        host: 'api-gateway:3000',
        origin: 'https://lexgo.phantanduy.io.vn',
      }).passed,
    ).toBe(true);
  });

  it('dùng X-Forwarded-Host của Traefik', () => {
    expect(
      run({ NODE_ENV: 'production' }, 'DELETE', {
        host: 'api-gateway:3000',
        'x-forwarded-host': 'localhost',
        origin: 'http://localhost',
      }).passed,
    ).toBe(true);
  });

  it('chặn POST từ trang khác, kể cả subdomain cùng site', () => {
    for (const origin of [
      'https://evil.com',
      'https://x.phantanduy.io.vn',
      'null',
    ]) {
      const r = run(PROD, 'POST', {
        host: 'lexgo.phantanduy.io.vn',
        origin,
      });
      expect(r.passed).toBe(false);
      expect(r.status).toHaveBeenCalledWith(403);
    }
  });

  it('không có Origin thì xét Referer', () => {
    expect(
      run(PROD, 'PATCH', { referer: 'https://evil.com/page' }).passed,
    ).toBe(false);
    expect(
      run(PROD, 'PATCH', {
        referer: 'https://lexgo.phantanduy.io.vn/admin/questions',
      }).passed,
    ).toBe(true);
  });

  it('cho qua client không phải trình duyệt (không Origin, không Referer)', () => {
    expect(run(PROD, 'POST', {}).passed).toBe(true);
  });

  it('Next dev server chỉ được phép khi không chạy production', () => {
    const dev = { APP_PUBLIC_URL: 'http://localhost' };
    expect(run(dev, 'POST', { origin: 'http://localhost:3001' }).passed).toBe(
      true,
    );
    expect(run(PROD, 'POST', { origin: 'http://localhost:3001' }).passed).toBe(
      false,
    );
  });

  it('CSRF_ALLOWED_ORIGINS và CSRF_ORIGIN_CHECK=false', () => {
    expect(
      allowedHosts({
        NODE_ENV: 'production',
        CSRF_ALLOWED_ORIGINS: 'https://a.vn, https://b.vn:8443',
      }),
    ).toEqual(new Set(['a.vn', 'b.vn:8443']));
    expect(
      run({ ...PROD, CSRF_ORIGIN_CHECK: 'false' }, 'POST', {
        origin: 'https://evil.com',
      }).passed,
    ).toBe(true);
  });
});
