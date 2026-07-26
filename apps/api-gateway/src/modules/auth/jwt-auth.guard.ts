import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

export const IS_PUBLIC_KEY = 'isPublic';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const req = context.switchToHttp().getRequest<Request>();
    const token = req.cookies?.access_token as string | undefined;

    // Nếu không có token
    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedException('Chưa đăng nhập');
    }

    try {
      const payload = this.jwtService.verify(token, {
        publicKey: process.env.JWT_PUBLIC_KEY,
        algorithms: ['RS256'],
      });
      (req as any).user = payload; // { sub, username, roles }
      
      // Dịch cookie → Bearer header để downstream services (content-svc, practice-svc...) verify
      req.headers['authorization'] = `Bearer ${token}`;
      return true;
    } catch (err) {
      // Nếu token lỗi nhưng route là public thì vẫn cho qua (downstream sẽ nhận request không có auth header)
      if (isPublic) return true;
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }
  }
}
