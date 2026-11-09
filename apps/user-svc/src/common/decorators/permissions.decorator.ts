import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';
/** Route cần đủ mọi quyền liệt kê (claim `permissions` trong JWT). Đặt cùng PermissionsGuard, sau JwtAuthGuard. */
export const Permissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
