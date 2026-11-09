/**
 * Nhật ký quản trị (FR-25): kiểu dữ liệu của user-svc GET /audit-logs và cách đọc khóa thao tác thành chữ.
 * Khóa thao tác do user-svc chuẩn hóa: "<service> <METHOD> <path, id thay bằng :id>".
 */

export type AuditLog = {
  id: string;
  actorId: string | null;
  actorUsername: string | null;
  actorRoles: string[];
  action: string;
  service: string;
  method: string;
  path: string;
  resourceId: string | null;
  statusCode: number;
  detail: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
};

const REVIEW: Record<string, string> = { approved: "Duyệt", rejected: "Từ chối", pending: "Chuyển về chờ duyệt", draft: "Chuyển về nháp" };
const TEST_STATUS: Record<string, string> = { published: "Xuất bản đề", archived: "Lưu trữ đề", draft: "Chuyển đề về nháp" };
const ROLE: Record<string, string> = { admin: "Quản trị viên", content_manager: "Biên tập nội dung", student: "Học viên" };

type Rule = [RegExp, string | ((d: Record<string, unknown>) => string)];

const review = (what: string) => (d: Record<string, unknown>) =>
  `${REVIEW[String(d.status ?? d.reviewStatus)] ?? "Đổi trạng thái duyệt"} ${what}`;

/** Thứ tự quan trọng: luật cụ thể (…/review) đứng trước luật chung (…/:id) */
const RULES: Rule[] = [
  [/^auth POST \/login$/, "Đăng nhập trang quản trị"],
  [/^auth POST \/change-password$/, "Đổi mật khẩu của mình"],
  [/^user-svc PATCH \/users\/admin\/:id\/status$/, (d) => (d.status === "locked" || d.status === "banned" ? "Khóa tài khoản" : "Mở khóa tài khoản")],
  [/^user-svc PATCH \/users\/admin\/:id\/role$/, (d) => `Đổi vai trò thành ${ROLE[String(d.role)] ?? d.role}`],
  [/^user-svc PUT \/roles\/:id\/permissions$/, "Sửa quyền của vai trò"],

  [/^content-svc PATCH \/questions\/:id\/review$/, review("câu hỏi")],
  [/^content-svc PATCH \/questions\/pool$/, "Chuyển kho câu hỏi"],
  [/^content-svc POST \/questions\/batch$/, "Tạo câu hỏi hàng loạt"],
  [/^content-svc POST \/questions\/groups$/, "Tạo nhóm câu hỏi"],
  [/^content-svc PUT \/questions\/groups\/:id$/, "Sửa nhóm câu hỏi"],
  [/^content-svc POST \/questions\/?$/, "Tạo câu hỏi"],
  [/^content-svc PATCH \/questions\/:id$/, "Sửa câu hỏi"],
  [/^content-svc DELETE \/questions\/:id$/, "Xóa câu hỏi"],
  [/^content-svc PATCH \/passages\/:id\/review$/, review("đoạn văn")],
  [/^content-svc POST \/passages\/?$/, "Tạo đoạn văn"],
  [/^content-svc PATCH \/passages\/:id$/, "Sửa đoạn văn"],
  [/^content-svc DELETE \/passages\/:id$/, "Xóa đoạn văn"],

  [/^content-svc PATCH \/tests\/:id\/status$/, (d) => TEST_STATUS[String(d.status)] ?? "Đổi trạng thái đề"],
  [/^content-svc PATCH \/tests\/:id\/questions\/reorder$/, "Sắp xếp lại câu trong đề"],
  [/^content-svc POST \/tests\/:id\/questions\/remove$/, "Bỏ câu khỏi đề"],
  [/^content-svc DELETE \/tests\/:id\/questions\/:id$/, "Bỏ câu khỏi đề"],
  [/^content-svc POST \/tests\/:id\/questions$/, "Thêm câu vào đề"],
  [/^content-svc POST \/tests\/:id\/autofill$/, "Tự điền câu vào đề"],
  [/^content-svc POST \/tests\/:id\/duplicate$/, "Nhân bản đề"],
  [/^content-svc POST \/tests\/:id\/release$/, "Phát hành đề"],
  [/^content-svc POST \/tests\/generate-from-questions$/, "Tạo đề từ câu hỏi đã chọn"],
  [/^content-svc POST \/tests\/generate-targeted$/, "Tạo bài luyện theo chủ đề"],
  [/^content-svc POST \/tests\/?$/, "Tạo đề"],
  [/^content-svc PATCH \/tests\/:id$/, "Sửa đề"],
  [/^content-svc DELETE \/tests\/:id$/, "Xóa đề"],

  [/^content-svc PATCH \/vocabulary\/review\/bulk$/, "Duyệt từ vựng hàng loạt"],
  [/^content-svc PATCH \/vocabulary\/:id\/review$/, review("từ vựng")],
  [/^content-svc POST \/vocabulary\/batch$/, "Thêm từ vựng hàng loạt"],
  [/^content-svc POST \/vocabulary\/?$/, "Thêm từ vựng"],
  [/^content-svc PATCH \/vocabulary\/:id$/, "Sửa từ vựng"],
  [/^content-svc DELETE \/vocabulary\/:id$/, "Xóa từ vựng"],
  [/^content-svc POST \/vocabulary-sets\/:id\/approve-pending$/, "Duyệt các từ chờ trong bộ"],
  [/^content-svc POST \/vocabulary-sets\/:id\/words$/, "Thêm từ vào bộ"],
  [/^content-svc DELETE \/vocabulary-sets\/:id\/words\/:id$/, "Bỏ từ khỏi bộ"],
  [/^content-svc POST \/vocabulary-sets\/?$/, "Tạo bộ từ"],
  [/^content-svc PATCH \/vocabulary-sets\/:id$/, "Sửa bộ từ"],
  [/^content-svc DELETE \/vocabulary-sets\/:id$/, "Xóa bộ từ"],
  [/^content-svc POST \/taxonomy\/vocab-topics$/, "Thêm chủ đề từ vựng"],
  [/^content-svc PATCH \/taxonomy\/vocab-topics\/:id$/, "Sửa chủ đề từ vựng"],
  [/^content-svc DELETE \/taxonomy\/vocab-topics\/:id$/, "Xóa chủ đề từ vựng"],
  [/^content-svc POST \/internal\/knowledge-base\/reembed$/, "Tạo lại embedding kho tri thức"],
  [/^content-svc POST \/internal\/knowledge-base\/?$/, "Thêm tài liệu kho tri thức"],
  [/^content-svc (PATCH|PUT) \/internal\/knowledge-base\//, "Sửa tài liệu kho tri thức"],
  [/^content-svc DELETE \/internal\/knowledge-base\//, "Xóa tài liệu kho tri thức"],
  [/^content-svc PUT \/dictation\/tracks$/, "Cập nhật bài nghe chép"],

  [/^ai-svc POST \/generate\/batch$/, "Sinh lô câu hỏi bằng AI"],
  [/^ai-svc POST \/generate\/question$/, "Sinh câu hỏi bằng AI"],
  [/^ai-svc POST \/generate\/test-audio$/, "Tạo audio đề bằng AI"],
  [/^ai-svc POST \/generate\/vocabulary$/, "Sinh từ vựng bằng AI"],
  [/^ai-svc POST \/generate\/vocabulary-audio$/, "Tạo audio từ vựng"],
  [/^ai-svc POST \/generate\/job\/:id\/refill$/, "Sinh bù lô AI"],
  [/^ai-svc POST \/generate\/job\/:id\/cancel$/, "Hủy lô AI"],
  [/^ai-svc POST \/generate\/photos\/download$/, "Tải ảnh cho câu Part 1"],
  [/^ai-svc POST \/generate\/embeddings\/backfill$/, "Tạo embedding cho câu hỏi"],
  [/^analytics-svc POST \/admin\/recompute$/, "Tính lại số liệu học viên"],
];

const METHOD: Record<string, string> = { POST: "Tạo / gửi", PUT: "Ghi", PATCH: "Sửa", DELETE: "Xóa" };

export function actionLabel(log: Pick<AuditLog, "action" | "method" | "detail">) {
  for (const [re, label] of RULES) {
    if (re.test(log.action)) return typeof label === "string" ? label : label(log.detail ?? {});
  }
  return `${METHOD[log.method] ?? log.method} (${log.action.split(" ").slice(2).join(" ")})`;
}

/** Trang admin mở được đối tượng của thao tác (câu hỏi, đề) */
export function resourceHref(log: Pick<AuditLog, "service" | "path" | "resourceId">) {
  if (!log.resourceId || log.service !== "content-svc") return null;
  if (log.path.startsWith("/questions/")) return `/dashboard/content/questions/${log.resourceId}`;
  if (log.path.startsWith("/tests/")) return `/dashboard/content/tests/${log.resourceId}`;
  return null;
}

export const SERVICE_OPTIONS: [string, string][] = [
  ["content-svc", "Nội dung"],
  ["user-svc", "Người dùng"],
  ["ai-svc", "AI"],
  ["auth", "Đăng nhập"],
  ["analytics-svc", "Phân tích"],
  ["practice-svc", "Luyện tập"],
];
