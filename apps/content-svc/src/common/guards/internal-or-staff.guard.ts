import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { JwtAuthGuard } from './jwt-auth.guard';
import { isInternalCall } from '../internal-call';

/** Kho tri thức (RAG) theo ma trận vai trò–quyền */
const REQUIRED_PERMISSION = 'knowledge_base.manage';

/**
 * Cho qua nếu là gọi nội bộ (header x-internal-secret, từ ai-svc / script seed),
 * còn lại phải có JWT có quyền knowledge_base.manage.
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
      .getRequest<Request & { user?: { permissions?: string[] } }>();
    if (isInternalCall(req.headers['x-internal-secret'])) return true;

    this.jwtGuard.canActivate(context); // ném 401 nếu thiếu / sai token
    if (!(req.user?.permissions ?? []).includes(REQUIRED_PERMISSION)) {
      throw new ForbiddenException('Bạn không có quyền thao tác kho tri thức');
    }
    return true;
  }
}
