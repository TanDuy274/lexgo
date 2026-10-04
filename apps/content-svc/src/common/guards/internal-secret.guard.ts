import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';

/**
 * Chỉ cho qua request nội bộ giữa các service (practice-svc, analytics-svc, ai-svc) có header
 * x-internal-secret đúng. Gateway gỡ header này khỏi request của client (api-gateway JwtAuthGuard).
 */
@Injectable()
export class InternalSecretGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const expected = process.env.INTERNAL_SECRET ?? 'change-me-in-env';
    if (req.headers['x-internal-secret'] !== expected) {
      throw new UnauthorizedException('Invalid internal secret');
    }
    return true;
  }
}
