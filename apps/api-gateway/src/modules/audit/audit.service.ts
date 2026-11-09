import { Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';

export type AuditEntry = {
  actorId?: string;
  actorUsername?: string;
  actorRoles?: string[];
  service: string;
  method: string;
  path: string;
  statusCode: number;
  detail?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
};

/** Trường body được chép vào nhật ký (giá trị ngắn); mọi trường khác bỏ qua, nên mật khẩu / token không bao giờ bị ghi */
const DETAIL_KEYS = [
  'status',
  'reviewStatus',
  'role',
  'reason',
  'note',
  'title',
  'name',
  'word',
  'type',
  'skill',
  'pool',
  'part',
  'partId',
  'partCode',
  'difficulty',
  'examId',
  'testId',
  'mode',
  'scope',
  'n',
  'count',
  'sourcePage',
];
/** Trường mảng: chỉ ghi số phần tử (vd. duyệt hàng loạt 30 câu → idsCount: 30) */
const COUNT_KEYS = [
  'ids',
  'questionIds',
  'items',
  'questions',
  'words',
  'vocabularyIds',
];
/** Trường mảng mã ngắn, ghi nguyên danh sách (vd. sửa ma trận phân quyền: quyền mới của vai trò) */
const LIST_KEYS = ['permissions'];
const STAFF_ROLES = ['admin', 'content_manager'];

/**
 * FR-25: gửi một dòng nhật ký sang user-svc (POST /audit-logs/internal, x-internal-secret).
 * Không chờ, không ném lỗi: nhật ký hỏng không được làm hỏng thao tác của người dùng.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  send(entry: AuditEntry) {
    const url = `${process.env.USER_SVC_URL}/audit-logs/internal`;
    fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-secret': process.env.INTERNAL_SECRET ?? '',
      },
      body: JSON.stringify(entry),
      signal: AbortSignal.timeout(3000),
    })
      .then((res) => {
        if (!res.ok)
          this.logger.warn(
            `Không ghi được nhật ký ${entry.method} ${entry.path}: HTTP ${res.status}`,
          );
      })
      .catch((err) =>
        this.logger.warn(
          `Không ghi được nhật ký ${entry.method} ${entry.path}: ${String(err)}`,
        ),
      );
  }

  /**
   * Tài khoản nhân sự (ghi nhật ký FR-25): vai trò admin / content_manager, hoặc vai trò khác được cấp
   * quyền vào cổng quản trị (admin.portal) qua ma trận phân quyền.
   */
  static isStaff(user?: { roles?: string[]; permissions?: string[] }) {
    return (
      !!user?.roles?.some((r) => STAFF_ROLES.includes(r)) ||
      !!user?.permissions?.includes('admin.portal')
    );
  }

  /** Phần chung lấy từ request: IP, trình duyệt, cổng (web-admin gửi x-admin-request) */
  static context(req: Request) {
    return {
      ip: req.ip,
      userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300),
      portal: req.headers['x-admin-request'] === 'true' ? 'admin' : 'client',
    };
  }

  static pickDetail(body: unknown, query: Record<string, unknown> = {}) {
    const detail: Record<string, unknown> = {};
    const src =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    for (const k of DETAIL_KEYS) {
      const v = src[k];
      if (typeof v === 'number' || typeof v === 'boolean') detail[k] = v;
      else if (typeof v === 'string' && v.trim()) detail[k] = v.slice(0, 200);
    }
    for (const k of COUNT_KEYS) {
      if (Array.isArray(src[k]))
        detail[`${k}Count`] = (src[k] as unknown[]).length;
    }
    for (const k of LIST_KEYS) {
      const v = src[k];
      if (Array.isArray(v))
        detail[k] = v
          .filter((x): x is string => typeof x === 'string')
          .slice(0, 50)
          .map((x) => x.slice(0, 60));
    }
    if (Array.isArray(body)) detail.itemsCount = body.length;
    const q = Object.entries(query).filter(
      ([, v]) => typeof v === 'string' && v.length <= 100,
    );
    if (q.length) detail.query = Object.fromEntries(q);
    return detail;
  }
}
