import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { assertInternal } from '../internal-call';

/**
 * Chỉ cho qua request nội bộ giữa các service (practice-svc, analytics-svc, ai-svc) có header
 * x-internal-secret đúng. Gateway gỡ header này khỏi request của client (api-gateway JwtAuthGuard).
 */
@Injectable()
export class InternalSecretGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    assertInternal(req.headers['x-internal-secret']);
    return true;
  }
}
