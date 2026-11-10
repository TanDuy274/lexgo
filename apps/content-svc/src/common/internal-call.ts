import { UnauthorizedException } from '@nestjs/common';

/**
 * Gọi nội bộ giữa các service (header x-internal-secret, gateway gỡ header này khỏi request của client).
 * Không có giá trị mặc định: thiếu INTERNAL_SECRET thì mọi request nội bộ đều bị từ chối,
 * thay vì âm thầm dùng một secret ai cũng biết. Giống practice-svc `common/internal-call.ts`.
 */
export function internalSecret(): string {
  return process.env.INTERNAL_SECRET ?? '';
}

export function isInternalCall(secret: unknown): boolean {
  const expected = internalSecret();
  return !!expected && secret === expected;
}

/** Sai / thiếu secret → 401 (thống nhất mọi service, kể cả ai-svc / analytics-svc) */
export function assertInternal(secret: unknown): void {
  if (!isInternalCall(secret)) {
    throw new UnauthorizedException('Sai hoặc thiếu x-internal-secret');
  }
}
