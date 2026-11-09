import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';

/**
 * Kiểm claim `permissions` của JWT (user-svc chép từ ma trận vai trò–quyền lúc cấp token).
 * Token cấp trước khi có claim này → 401 để client tự gọi /auth/refresh lấy token mới,
 * thay vì 403 làm người dùng tưởng bị mất quyền.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required?.length) return true;

    const { user } = context
      .switchToHttp()
      .getRequest<{ user?: { permissions?: unknown } }>();
    if (!user) throw new UnauthorizedException('Chưa đăng nhập');
    if (!Array.isArray(user.permissions)) {
      throw new UnauthorizedException('Phiên đăng nhập cũ, cần làm mới token');
    }
    const granted = user.permissions as string[];
    if (!required.every((p) => granted.includes(p))) {
      throw new ForbiddenException('Bạn không có quyền thực hiện thao tác này');
    }
    return true;
  }
}
