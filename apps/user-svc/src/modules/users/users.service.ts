import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, ILike } from 'typeorm';
import { User } from './entities/user.entity';
import { Role } from '../auth/entities/role.entity';

const ALLOWED_ROLES = ['admin', 'content_manager', 'student'];

/**
 * Quyền user.manage cấp được cho vai trò khác ngoài admin (ma trận phân quyền), nhưng chỉ admin
 * mới đụng được tới tài khoản admin hoặc gán vai trò admin — nếu không, người được cấp user.manage
 * tự nâng mình thành admin được.
 */
function assertCanTouchAdmin(callerRoles: string[], reason: string) {
  if (!callerRoles.includes('admin')) {
    throw new ForbiddenException(reason);
  }
}

/** Ngày theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè): created_at lưu giờ UTC, DB chạy UTC */
const LOCAL_DAY = `(created_at + interval '7 hours')::date`;
const LOCAL_TODAY = `(now() AT TIME ZONE 'UTC' + interval '7 hours')::date`;

@Injectable()
export class UusersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
  ) {}

  async findAll(query: {
    search?: string;
    role?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const qb = this.userRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.roles', 'role')
      .where('user.deletedAt IS NULL');

    if (query.search && query.search.trim()) {
      const term = `%${query.search.trim()}%`;
      qb.andWhere(
        '(user.email ILIKE :term OR user.fullName ILIKE :term OR user.username ILIKE :term)',
        { term },
      );
    }

    if (query.role && query.role !== 'all') {
      qb.andWhere('role.name = :roleName', { roleName: query.role });
    }

    qb.orderBy('user.createdAt', 'DESC').skip(skip).take(limit);

    const [users, total] = await qb.getManyAndCount();

    // Stats counts
    const totalUsers = await this.userRepository.count();
    const bannedUsers = await this.userRepository.count({
      where: { status: 'banned' },
    });
    const activeUsers = Math.max(0, totalUsers - bannedUsers);

    const formattedUsers = users.map((u) => {
      const primaryRole =
        u.roles && u.roles.length > 0 ? u.roles[0].name : 'learner';
      return {
        id: u.id,
        username: u.username,
        name: u.fullName || u.username || 'N/A',
        email: u.email,
        role: primaryRole,
        roles: u.roles ? u.roles.map((r) => r.name) : [],
        status: u.status === 'banned' ? 'locked' : u.status,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
      };
    });

    return {
      data: formattedUsers,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
        stats: {
          totalUsers,
          activeUsers,
          bannedUsers,
        },
      },
    };
  }

  /**
   * Kỳ `days` ngày lịch giờ Việt Nam tới hôm nay (7–90) so với kỳ trước cùng độ dài; `newUsers` đếm đúng các ngày
   * trong `daily` (đủ mọi ngày, kể cả ngày không có ai đăng ký). `created_at` lưu giờ UTC. Không tính tài khoản đã xóa.
   */
  async stats(days: number) {
    days = Math.min(90, Math.max(7, Math.trunc(days)));
    const q = <T>(sql: string, params: unknown[] = []): Promise<T[]> =>
      this.userRepository.manager.query(sql, params);
    const [[totals], byRole, daily] = await Promise.all([
      q<{
        total: number;
        active: number;
        locked: number;
        new_users: number;
        new_users_prev: number;
      }>(
        `SELECT count(*)::int AS total,
           count(*) FILTER (WHERE status = 'active')::int AS active,
           count(*) FILTER (WHERE status = 'banned')::int AS locked,
           count(*) FILTER (WHERE ${LOCAL_DAY} > ${LOCAL_TODAY} - $1::int)::int AS new_users,
           count(*) FILTER (WHERE ${LOCAL_DAY} > ${LOCAL_TODAY} - $1::int * 2
                              AND ${LOCAL_DAY} <= ${LOCAL_TODAY} - $1::int)::int AS new_users_prev
         FROM user_svc.users WHERE deleted_at IS NULL`,
        [days],
      ),
      q<{ role: string; users: number }>(
        `SELECT r.name AS role, count(DISTINCT u.id)::int AS users
         FROM user_svc.users u
         JOIN user_svc.user_roles ur ON ur.user_id = u.id
         JOIN user_svc.roles r ON r.id = ur.role_id
         WHERE u.deleted_at IS NULL
         GROUP BY r.name ORDER BY users DESC`,
      ),
      q<{ date: string; users: number }>(
        `SELECT to_char(d, 'YYYY-MM-DD') AS date, count(u.id)::int AS users
         FROM generate_series(${LOCAL_TODAY} - ($1::int - 1), ${LOCAL_TODAY}, interval '1 day') d
         LEFT JOIN user_svc.users u ON ${LOCAL_DAY.replace('created_at', 'u.created_at')} = d::date
                                    AND u.deleted_at IS NULL
         GROUP BY d ORDER BY d`,
        [days],
      ),
    ]);
    return {
      days,
      total: totals.total,
      active: totals.active,
      locked: totals.locked,
      newUsers: totals.new_users,
      newUsersPrev: totals.new_users_prev,
      byRole,
      daily,
    };
  }

  async updateStatus(
    userId: string,
    status: string,
    callerRoles: string[] = [],
  ) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: { roles: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if ((user.roles ?? []).some((r) => r.name === 'admin')) {
      assertCanTouchAdmin(
        callerRoles,
        'Chỉ admin được khóa / mở khóa tài khoản admin',
      );
    }

    const validStatus =
      status === 'locked' || status === 'banned' ? 'banned' : 'active';
    user.status = validStatus;
    await this.userRepository.save(user);

    return {
      id: user.id,
      email: user.email,
      status: user.status === 'banned' ? 'locked' : user.status,
    };
  }

  async updateRole(
    userId: string,
    roleName: string,
    callerRoles: string[] = [],
  ) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: { roles: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Chỉ nhận vai trò đã định nghĩa — trước đây chuỗi bất kỳ đều được tạo thành role mới
    if (!ALLOWED_ROLES.includes(roleName)) {
      throw new BadRequestException(
        `Vai trò không hợp lệ (chỉ nhận: ${ALLOWED_ROLES.join(', ')})`,
      );
    }
    if (
      roleName === 'admin' ||
      (user.roles ?? []).some((r) => r.name === 'admin')
    ) {
      assertCanTouchAdmin(
        callerRoles,
        'Chỉ admin được gán hoặc gỡ vai trò admin',
      );
    }
    let role = await this.roleRepository.findOne({ where: { name: roleName } });
    if (!role) {
      role = this.roleRepository.create({ name: roleName });
      role = await this.roleRepository.save(role);
    }

    user.roles = [role];
    await this.userRepository.save(user);

    return {
      id: user.id,
      email: user.email,
      role: role.name,
    };
  }
}
