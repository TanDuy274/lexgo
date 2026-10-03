import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';

/** Role nhân sự: không được tạo lượt làm bài thật (lẫn vào analytics, hiệu chỉnh câu hỏi) */
const STAFF_ROLES = ['admin', 'content_manager'];

/**
 * Chỉ học viên mới tạo được dữ liệu học tập. Admin xem đề dùng chế độ xem trước (chấm trên trang,
 * không gọi practice-svc); guard này chặn trường hợp gọi API trực tiếp. Đặt sau JwtAuthGuard.
 */
@Injectable()
export class LearnerOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context
      .switchToHttp()
      .getRequest<{ user?: { roles?: string[] } }>();
    const roles = user?.roles ?? [];
    if (roles.some((r) => STAFF_ROLES.includes(r)))
      throw new ForbiddenException(
        'Tài khoản quản trị không nộp bài được, hãy dùng chế độ xem trước',
      );
    return true;
  }
}
