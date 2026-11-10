import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';

/** Quyền tạo lượt làm bài thật (mặc định chỉ student) theo ma trận vai trò–quyền ở user-svc */
export const SUBMIT_PERMISSION = 'practice.submit';

/**
 * Chỉ người có quyền practice.submit mới tạo được dữ liệu học tập: tài khoản nhân sự không có quyền này
 * nên không lẫn bài làm vào analytics / hiệu chỉnh câu hỏi. Admin xem đề dùng chế độ xem trước (chấm trên
 * trang, không gọi practice-svc); guard này chặn trường hợp gọi API trực tiếp. Đặt sau JwtAuthGuard.
 */
@Injectable()
export class LearnerOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context
      .switchToHttp()
      .getRequest<{ user?: { permissions?: string[] } }>();
    if (!(user?.permissions ?? []).includes(SUBMIT_PERMISSION))
      throw new ForbiddenException(
        'Tài khoản quản trị không nộp bài được, hãy dùng chế độ xem trước',
      );
    return true;
  }
}
