import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Role } from './entities/role.entity';
import { Permission } from './entities/permission.entity';

/** Hàng `admin` của ma trận cố định: không ai tự khóa mình ra ngoài, không hạ quyền admin cuối cùng. */
export const LOCKED_ROLE = 'admin';
/** Quyền chỉ admin giữ: cấp cho vai trò khác thì vai trò đó tự cấp thêm mọi quyền cho mình được. */
export const ADMIN_ONLY_PERMISSIONS = ['role.manage'];

export type RoleMatrix = {
  permissions: { code: string; description: string | null }[];
  roles: {
    id: number;
    name: string;
    permissions: string[];
    editable: boolean;
  }[];
};

/**
 * Bảng permissions / role_permissions (ma trận vai trò–quyền). Danh mục quyền do migration nạp
 * (SeedPermissions), admin chỉ sửa được việc vai trò nào có quyền nào.
 * Quyền được chép vào JWT (claim `permissions`) lúc cấp token, nên ma trận vừa sửa có hiệu lực
 * từ lần cấp / refresh token kế tiếp (tối đa JWT_EXPIRES_IN = 15 phút).
 */
@Injectable()
export class PermissionsService {
  constructor(
    @InjectRepository(Role) private readonly roleRepo: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionRepo: Repository<Permission>,
  ) {}

  /** Hợp quyền của các vai trò (để ghi vào JWT), sắp xếp cho ổn định. */
  async forRoles(roleNames: string[]): Promise<string[]> {
    if (!roleNames.length) return [];
    const rows: { code: string }[] = await this.permissionRepo.query(
      `SELECT DISTINCT p.code
         FROM user_svc.permissions p
         JOIN user_svc.role_permissions rp ON rp.permission_id = p.id
         JOIN user_svc.roles r ON r.id = rp.role_id
        WHERE r.name = ANY($1)`,
      [roleNames],
    );
    return rows.map((r) => r.code).sort();
  }

  async matrix(): Promise<RoleMatrix> {
    const [permissions, roles] = await Promise.all([
      this.permissionRepo.find({ order: { id: 'ASC' } }),
      this.roleRepo.find({
        relations: { permissions: true },
        order: { id: 'ASC' },
      }),
    ]);
    return {
      permissions: permissions.map((p) => ({
        code: p.code,
        description: p.description ?? null,
      })),
      roles: roles.map((r) => ({
        id: r.id,
        name: r.name,
        permissions: (r.permissions ?? []).map((p) => p.code).sort(),
        editable: r.name !== LOCKED_ROLE,
      })),
    };
  }

  /** Thay toàn bộ quyền của một vai trò (PUT): gửi danh sách quyền mới, không phải phần thay đổi. */
  async setRolePermissions(roleId: number, codes: string[]) {
    const role = await this.roleRepo.findOne({
      where: { id: roleId },
      relations: { permissions: true },
    });
    if (!role) throw new NotFoundException('Không tìm thấy vai trò');
    if (role.name === LOCKED_ROLE) {
      throw new ForbiddenException(
        'Quyền của vai trò admin cố định, không sửa được',
      );
    }

    const wanted = [...new Set(codes)];
    const blocked = wanted.filter((c) => ADMIN_ONLY_PERMISSIONS.includes(c));
    if (blocked.length) {
      throw new BadRequestException(
        `Quyền chỉ dành cho admin, không cấp cho vai trò khác được: ${blocked.join(', ')}`,
      );
    }
    const found = wanted.length
      ? await this.permissionRepo.find({ where: { code: In(wanted) } })
      : [];
    const unknown = wanted.filter((c) => !found.some((p) => p.code === c));
    if (unknown.length) {
      throw new BadRequestException(
        `Quyền không tồn tại: ${unknown.join(', ')}`,
      );
    }

    role.permissions = found;
    await this.roleRepo.save(role);
    return {
      id: role.id,
      name: role.name,
      permissions: found.map((p) => p.code).sort(),
      editable: true,
    };
  }
}
