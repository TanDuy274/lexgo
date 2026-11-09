import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuditService } from './audit.service';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/**
 * Không ghi: gợi ý / bản nháp AI và AI Coach (không đổi dữ liệu), lấy URL tải file tạm, các POST chỉ đọc
 * (kiểm tra bản nháp, lấy đáp án, xem lời giải, tìm trong kho tri thức), các route /auth (đăng nhập cổng quản trị
 * được ghi riêng trong AuthController).
 */
const SKIP = [
  /^\/ai-svc\/assist\//i,
  /^\/ai-svc\/coach\//i,
  /^\/ai-svc\/explain/i,
  /^\/content-svc\/upload\//i,
  /^\/content-svc\/questions\/(check|answer-key|revisions\/lookup)$/i,
  /^\/content-svc\/vocabulary\/from-questions$/i,
  /^\/content-svc\/questions\/[^/]+\/explain$/i,
  /^\/content-svc\/internal\/knowledge-base\/search/i,
  /^\/auth\//i,
];

/**
 * FR-25: ghi nhật ký mọi request thay đổi dữ liệu (POST / PUT / PATCH / DELETE) của tài khoản nhân sự
 * (admin / content_manager, hoặc vai trò được cấp admin.portal),
 * ở mọi service đi qua gateway. Ghi sau khi response đã gửi (biết được mã kết quả, kể cả bị từ chối).
 * Người làm lấy từ req.user do JwtAuthGuard gắn (kể cả route @Public như proxy content-svc).
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    // req.user do JwtAuthGuard gắn (payload JWT)
    const req = context.switchToHttp().getRequest<
      Request & {
        user?: {
          sub?: string;
          username?: string;
          roles?: string[];
          permissions?: string[];
        };
      }
    >();
    const user = req.user;
    const fullPath = req.originalUrl.split('?')[0];

    if (
      MUTATING.has(req.method) &&
      user &&
      AuditService.isStaff(user) &&
      !SKIP.some((re) => re.test(fullPath))
    ) {
      const [, service = '', ...rest] = fullPath.split('/');
      const { portal, ...ctx } = AuditService.context(req);
      const detail = {
        ...AuditService.pickDetail(req.body, req.query),
        portal,
      };
      const res = context.switchToHttp().getResponse<Response>();
      res.on('finish', () =>
        this.audit.send({
          actorId: user.sub,
          actorUsername: user.username,
          actorRoles: user.roles,
          service,
          method: req.method,
          path: `/${rest.join('/')}`,
          statusCode: res.statusCode,
          detail,
          ...ctx,
        }),
      );
    }
    return next.handle();
  }
}
