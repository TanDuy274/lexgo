import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, ILike } from 'typeorm';
import { User } from './entities/user.entity';
import { Role } from '../auth/entities/role.entity';

const ALLOWED_ROLES = ['admin', 'content_manager', 'student'];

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
      qb.andWhere('(user.email ILIKE :term OR user.fullName ILIKE :term OR user.username ILIKE :term)', { term });
    }

    if (query.role && query.role !== 'all') {
      qb.andWhere('role.name = :roleName', { roleName: query.role });
    }

    qb.orderBy('user.createdAt', 'DESC')
      .skip(skip)
      .take(limit);

    const [users, total] = await qb.getManyAndCount();

    // Stats counts
    const totalUsers = await this.userRepository.count();
    const bannedUsers = await this.userRepository.count({ where: { status: 'banned' } });
    const activeUsers = Math.max(0, totalUsers - bannedUsers);

    const formattedUsers = users.map((u) => {
      const primaryRole = u.roles && u.roles.length > 0 ? u.roles[0].name : 'learner';
      return {
        id: u.id,
        username: u.username,
        name: u.fullName || u.username || 'N/A',
        email: u.email,
        role: primaryRole,
        roles: u.roles ? u.roles.map(r => r.name) : [],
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

  async updateStatus(userId: string, status: string) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const validStatus = status === 'locked' || status === 'banned' ? 'banned' : 'active';
    user.status = validStatus;
    await this.userRepository.save(user);

    return {
      id: user.id,
      email: user.email,
      status: user.status === 'banned' ? 'locked' : user.status,
    };
  }

  async updateRole(userId: string, roleName: string) {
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

