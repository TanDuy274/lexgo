import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { internalSecret } from '../internal-call';

/**
 * Chỉ cho qua request nội bộ giữa các service (analytics-svc, ai-svc) có header
 * x-internal-secret đúng. Route `internal*` vẫn lọt qua gateway (proxy /practice-svc/*),
 * nên bắt buộc phải có guard này, không dựa vào việc "không ai biết URL".
 * Hợp đồng: docs/api-contracts/adaptive-path.md.
 */
@Injectable()
export class InternalSecretGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const expected = internalSecret();
    if (!expected || req.headers['x-internal-secret'] !== expected) {
      throw new UnauthorizedException({
        detail: 'Sai hoặc thiếu x-internal-secret',
      });
    }
    return true;
  }
}
