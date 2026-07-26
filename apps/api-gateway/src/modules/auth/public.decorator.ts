import { SetMetadata } from '@nestjs/common';
import { IS_PUBLIC_KEY } from '../auth/jwt-auth.guard';

/**
 * Đánh dấu một route là public — JwtAuthGuard sẽ bỏ qua kiểm tra JWT cho route này.
 * Dùng cho các endpoint không cần đăng nhập: /auth/login, /auth/register, /auth/verify-email...
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
