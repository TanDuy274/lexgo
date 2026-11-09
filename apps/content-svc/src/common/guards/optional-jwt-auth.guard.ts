import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

@Injectable()
export class OptionalJwtAuthGuard implements CanActivate {
  constructor(private jwtService: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const authHeader = req.headers['authorization'];

    let token = '';
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7);
    } else if (req.headers.cookie) {
      const match = req.headers.cookie.match(/(?:^|;\s*)access_token=([^;]*)/);
      if (match) {
        token = match[1];
      }
    }

    if (!token && req.headers['x-admin-request'] === 'true') {
      throw new UnauthorizedException('Missing token for admin request');
    }

    if (token) {
      try {
        const payload = this.jwtService.verify(token, {
          publicKey: process.env.JWT_PUBLIC_KEY,
          algorithms: ['RS256'],
        });
        // Token cấp trước RBAC theo quyền (chưa có claim `permissions`): coi như hết hạn (401)
        // để client tự gọi /auth/refresh lấy token mới, thay vì bị 403 như mất quyền
        if (!Array.isArray(payload?.permissions))
          throw new Error('stale token');
        (req as any).user = payload; // { sub, username, roles, permissions }
      } catch {
        throw new UnauthorizedException('Token đã hết hạn hoặc không hợp lệ');
      }
    }
    return true; // Luôn cho phép đi tiếp
  }
}
