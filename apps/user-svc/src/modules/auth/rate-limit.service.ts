import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  OnModuleDestroy,
} from '@nestjs/common';
import Redis from 'ioredis';

/**
 * NFR-9: giới hạn tần suất các endpoint xác thực (đăng nhập, đăng ký, gửi mail, đặt lại mật khẩu).
 * Đếm trong Redis (cửa sổ cố định: INCR + EXPIRE) nên mọi bản sao gateway / user-svc dùng chung một bộ đếm.
 * Redis lỗi thì cho qua (chỉ log): giới hạn tần suất không được làm sập đăng nhập.
 * Tắt bằng AUTH_RATE_LIMIT_ENABLED=false (vd. khi chạy script seed đăng nhập nhiều lần).
 */
@Injectable()
export class RateLimitService implements OnModuleDestroy {
  private readonly logger = new Logger(RateLimitService.name);
  private readonly redis = new Redis(
    process.env.REDIS_URL ?? 'redis://localhost:6379',
  );
  private readonly enabled = process.env.AUTH_RATE_LIMIT_ENABLED !== 'false';

  onModuleDestroy() {
    this.redis.disconnect();
  }

  /** Tính một lượt vào `key`; quá `limit` lượt trong `windowSec` giây thì ném 429. */
  async consume(key: string, limit: number, windowSec: number) {
    if (!this.enabled) return;
    try {
      const count = await this.redis.incr(`rl:${key}`);
      if (count === 1) await this.redis.expire(`rl:${key}`, windowSec);
      if (count > limit) await this.reject(key);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      this.logger.warn(`Bỏ qua giới hạn tần suất (${key}): ${String(err)}`);
    }
  }

  /** Chỉ kiểm tra, không tính lượt: dùng cho bộ đếm lần thất bại (đăng nhập sai). */
  async check(key: string, limit: number) {
    if (!this.enabled) return;
    try {
      const count = Number(await this.redis.get(`rl:${key}`)) || 0;
      if (count >= limit) await this.reject(key);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      this.logger.warn(`Bỏ qua giới hạn tần suất (${key}): ${String(err)}`);
    }
  }

  async reset(key: string) {
    if (!this.enabled) return;
    await this.redis.del(`rl:${key}`).catch(() => undefined);
  }

  private async reject(key: string): Promise<never> {
    const ttl = Math.max(1, await this.redis.ttl(`rl:${key}`));
    const wait = ttl >= 60 ? `${Math.ceil(ttl / 60)} phút` : `${ttl} giây`;
    this.logger.warn(`Vượt giới hạn tần suất: ${key}`);
    throw new HttpException(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message: `Bạn đã thử quá nhiều lần. Vui lòng thử lại sau ${wait}.`,
        retryAfter: ttl,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/** Ngưỡng theo NFR-9 (số lượt, cửa sổ giây) */
export const LIMITS = {
  /** Mọi lần đăng nhập từ một IP (script seed persona đăng nhập ~14 lần mỗi lần chạy) */
  loginPerIp: [30, 15 * 60],
  /** Đăng nhập SAI liên tiếp vào một tài khoản (chống dò mật khẩu từ nhiều IP); đăng nhập đúng thì xóa */
  loginFailPerAccount: [5, 15 * 60],
  registerPerIp: [5, 60 * 60],
  /** Gửi lại mail xác minh / quên mật khẩu: chống spam hộp thư (email bombing) */
  mailPerIp: [5, 15 * 60],
  /** Xác minh email / đặt lại mật khẩu bằng token: chống đoán token */
  tokenPerIp: [10, 15 * 60],
} as const satisfies Record<string, readonly [number, number]>;
