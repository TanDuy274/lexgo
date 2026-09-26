import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { JwtAuthGuard } from './jwt-auth.guard';

const STAFF_ROLES = ['admin', 'content_manager'];

/**
 * Cho qua nếu là gọi nội bộ (header x-internal-secret, từ ai-svc / script seed),
 * còn lại phải có JWT với vai trò admin hoặc content_manager.
 */
@Injectable()
export class InternalOrStaffGuard implements CanActivate {
  private readonly jwtGuard: JwtAuthGuard;

  constructor(jwtService: JwtService) {
    this.jwtGuard = new JwtAuthGuard(jwtService);
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context
      .switchToHttp()
      .getRequest<Request & { user?: { roles?: string[] } }>();
    const expected = process.env.INTERNAL_SECRET ?? 'change-me-in-env';
    if (req.headers['x-internal-secret'] === expected) return true;

    this.jwtGuard.canActivate(context); // ném 401 nếu thiếu / sai token
    const roles: string[] = req.user?.roles ?? [];
    if (!roles.some((r) => STAFF_ROLES.includes(r))) {
      throw new ForbiddenException(
        'Chỉ admin hoặc content manager được thao tác kho tri thức',
      );
    }
    return true;
  }
}
