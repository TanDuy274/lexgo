/**
 * RBAC theo quyền ở web-admin. Quyền của người đang đăng nhập nằm trong claim `permissions` của JWT
 * (gateway trả ở /auth/me). Ẩn menu / nút chỉ là trải nghiệm: backend luôn tự kiểm quyền
 * (docs/auth/AUTH_DESIGN.md §10). Danh mục quyền và ma trận mặc định: migration SeedPermissions của user-svc.
 */

export type WithPermissions = { roles?: string[]; permissions?: string[] } | null | undefined;

/** Có ít nhất một trong các quyền (khớp PermissionsGuard ở backend) */
export function can(user: WithPermissions, ...codes: string[]) {
  const granted = user?.permissions ?? [];
  return codes.some((c) => granted.includes(c));
}

/** Trang → quyền cần để mở (khớp tiền tố dài nhất). Trang không có trong danh sách: mọi người vào cổng quản trị được. */
const PAGE_PERMISSIONS: [prefix: string, permission: string][] = [
  ["/dashboard/content/questions", "question.manage"],
  ["/dashboard/content/exam-pool", "question.manage"],
  ["/dashboard/content/practice-pool", "question.manage"],
  ["/dashboard/content/tests", "test.manage"],
  ["/dashboard/content/vocabulary", "vocabulary.manage"],
  ["/dashboard/knowledge-base", "knowledge_base.manage"],
  ["/dashboard/taxonomy", "taxonomy.manage"],
  ["/dashboard/users", "user.view"],
  ["/dashboard/roles", "role.manage"],
  ["/dashboard/audit-logs", "audit.view"],
];

export function pagePermission(pathname: string): string | null {
  const hit = PAGE_PERMISSIONS.filter(([p]) => pathname === p || pathname.startsWith(p + "/")).sort(
    (a, b) => b[0].length - a[0].length,
  )[0];
  return hit?.[1] ?? null;
}

/** Nhóm quyền theo tiền tố mã (trang Phân quyền) */
export const PERMISSION_GROUPS: [prefix: string, label: string][] = [
  ["admin", "Cổng quản trị"],
  ["question", "Ngân hàng câu hỏi"],
  ["test", "Đề thi"],
  ["vocabulary", "Từ vựng"],
  ["taxonomy", "Phân loại"],
  ["knowledge_base", "Kho tri thức"],
  ["ai", "AI"],
  ["learner", "Dữ liệu học viên"],
  ["analytics", "Thống kê"],
  ["practice", "Luyện tập"],
  ["user", "Người dùng"],
  ["audit", "Nhật ký"],
  ["role", "Phân quyền"],
];

export const permissionGroup = (code: string) => code.split(".")[0];

/** Quyền chỉ admin giữ (backend từ chối cấp cho vai trò khác) */
export const ADMIN_ONLY_PERMISSIONS = ["role.manage"];
