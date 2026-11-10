import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * RBAC theo quyền: nạp danh mục quyền và ma trận vai trò–quyền mặc định (giữ đúng phân quyền
 * đang có khi chuyển từ kiểm vai trò sang kiểm quyền). Admin sửa ma trận ở web-admin
 * (Hệ thống → Phân quyền), trừ hàng `admin` (cố định) và quyền `role.manage` (chỉ admin).
 *
 * Danh mục chép cứng ở đây (không import từ code) để migration không đổi theo code về sau.
 * Thêm quyền mới về sau: viết migration mới, nhớ gán cho `admin`.
 */
const PERMISSIONS: [code: string, description: string, roles: string[]][] = [
  ['admin.portal', 'Đăng nhập cổng quản trị', ['admin', 'content_manager']],
  [
    'question.manage',
    'Soạn, sửa, xóa câu hỏi, đoạn văn, nhóm câu; tải file media lên',
    ['admin', 'content_manager'],
  ],
  ['question.review', 'Duyệt / từ chối câu hỏi và đoạn văn', ['admin']],
  [
    'test.manage',
    'Tạo, sửa, ráp và xóa đề thi; xem đề nháp',
    ['admin', 'content_manager'],
  ],
  [
    'test.publish',
    'Publish, phát hành và lưu trữ đề thi',
    ['admin', 'content_manager'],
  ],
  [
    'vocabulary.manage',
    'Soạn, sửa, xóa từ vựng và bộ từ hệ thống',
    ['admin', 'content_manager'],
  ],
  [
    'vocabulary.review',
    'Duyệt từ vựng (cả từ chờ duyệt trong bộ từ)',
    ['admin'],
  ],
  [
    'taxonomy.manage',
    'Quản lý phân loại (chủ đề từ vựng, mức sử dụng)',
    ['admin', 'content_manager'],
  ],
  [
    'knowledge_base.manage',
    'Quản lý kho tri thức cho AI (RAG)',
    ['admin', 'content_manager'],
  ],
  [
    'ai.generate',
    'Sinh câu hỏi, từ vựng, audio bằng AI và dùng AI hỗ trợ soạn câu',
    ['admin', 'content_manager'],
  ],
  ['ai.maintain', 'Bảo trì AI (tạo lại embedding)', ['admin']],
  [
    'learner.view',
    'Xem dữ liệu học tập của học viên khác (lộ trình, thống kê)',
    ['admin', 'content_manager'],
  ],
  [
    'analytics.view',
    'Xem số liệu toàn nền tảng (tổng quan, số học viên, hiệu quả gợi ý)',
    ['admin'],
  ],
  [
    'practice.submit',
    'Nộp bài làm thật (tạo dữ liệu học tập, tính vào thống kê)',
    ['student'],
  ],
  ['user.view', 'Xem danh sách người dùng', ['admin']],
  ['user.manage', 'Khóa / mở khóa tài khoản, đổi vai trò', ['admin']],
  ['audit.view', 'Xem nhật ký quản trị', ['admin']],
  ['role.manage', 'Sửa ma trận phân quyền (chỉ admin)', ['admin']],
];

export class SeedPermissions1794228112810 implements MigrationInterface {
  name = 'SeedPermissions1794228112810';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Vai trò trước đây chỉ do seed:users tạo; DB mới chưa seed thì vẫn phải có đủ 3 vai trò để gán quyền
    await queryRunner.query(
      `INSERT INTO "user_svc"."roles" ("name") VALUES ('admin'), ('content_manager'), ('student')
       ON CONFLICT ("name") DO NOTHING`,
    );
    for (const [code, description, roles] of PERMISSIONS) {
      await queryRunner.query(
        `INSERT INTO "user_svc"."permissions" ("code", "description") VALUES ($1, $2)
         ON CONFLICT ("code") DO UPDATE SET "description" = EXCLUDED."description"`,
        [code, description],
      );
      await queryRunner.query(
        `INSERT INTO "user_svc"."role_permissions" ("role_id", "permission_id")
         SELECT r."id", p."id" FROM "user_svc"."roles" r, "user_svc"."permissions" p
         WHERE r."name" = ANY($1) AND p."code" = $2
         ON CONFLICT DO NOTHING`,
        [roles, code],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // role_permissions xóa theo (ON DELETE CASCADE)
    await queryRunner.query(
      `DELETE FROM "user_svc"."permissions" WHERE "code" = ANY($1)`,
      [PERMISSIONS.map(([code]) => code)],
    );
  }
}
