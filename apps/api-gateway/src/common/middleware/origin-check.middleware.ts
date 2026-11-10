import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

/**
 * Chống CSRF lớp 2 (lớp 1 là cookie SameSite, xem docs/auth/AUTH_DESIGN.md §3.2): request thay đổi dữ liệu
 * mà trình duyệt gắn `Origin` (hoặc `Referer`) khác nguồn của chính trang thì bị chặn 403. SameSite coi mọi
 * subdomain cùng site là "cùng site", còn kiểm tra này so đúng host.
 *
 * - Cho qua: cùng host với request (trang và gateway chung origin qua Traefik), host của `APP_PUBLIC_URL` /
 *   `PUBLIC_BASE_URL`, danh sách thêm `CSRF_ALLOWED_ORIGINS` (phẩy ngăn cách), và Next dev server
 *   (`DEV_ORIGINS`) khi không chạy production.
 * - Không có cả `Origin` lẫn `Referer` thì cho qua: trình duyệt luôn gửi `Origin` với POST/PUT/PATCH/DELETE,
 *   nên đó là client không phải trình duyệt (script seed, curl, Next server-side) — không mang cookie của nạn nhân.
 * - Tắt hẳn (gỡ lỗi): `CSRF_ORIGIN_CHECK=false`.
 */

/** Next dev server chạy ngoài Docker (`npm run dev`), cũng là danh sách CORS ở main.ts */
export const DEV_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:3002',
];

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const logger = new Logger('OriginCheck');

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

export function allowedHosts(env: NodeJS.ProcessEnv = process.env) {
  const urls = [
    env.APP_PUBLIC_URL,
    env.PUBLIC_BASE_URL,
    ...(env.CSRF_ALLOWED_ORIGINS ?? '').split(','),
    ...(env.NODE_ENV === 'production' ? [] : DEV_ORIGINS),
  ];
  const hosts = new Set<string>();
  for (const u of urls) {
    const h = hostOf(u?.trim());
    if (h) hosts.add(h);
  }
  return hosts;
}

/** Host trang đang gọi tới: Traefik giữ nguyên `Host` và ghi thêm `X-Forwarded-Host` */
function requestHost(req: Request): string | null {
  const fwd = req.headers['x-forwarded-host'];
  const raw = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return (raw || req.headers.host)?.toLowerCase() ?? null;
}

export function createOriginCheck(env: NodeJS.ProcessEnv = process.env) {
  const enabled = env.CSRF_ORIGIN_CHECK !== 'false';
  const allowed = allowedHosts(env);

  return (req: Request, res: Response, next: NextFunction) => {
    if (!enabled || SAFE_METHODS.has(req.method)) return next();

    const origin = req.headers.origin;
    const referer = req.headers.referer;
    if (!origin && !referer) return next();

    // `Origin: null` (iframe sandbox, chuyển hướng lạ) không xác định được nguồn → chặn
    const host = origin ? hostOf(origin) : hostOf(referer);
    if (host && (host === requestHost(req) || allowed.has(host))) return next();

    logger.warn(
      `Chặn ${req.method} ${req.originalUrl}: nguồn ${origin ?? referer} không hợp lệ`,
    );
    res.status(403).json({
      statusCode: 403,
      message: 'Yêu cầu bị chặn: nguồn gửi (Origin) không hợp lệ',
    });
  };
}
