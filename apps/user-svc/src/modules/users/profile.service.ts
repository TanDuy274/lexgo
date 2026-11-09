import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { UpdateProfileDto } from './dto/update-profile.dto';

/** Hồ sơ của chính người đang đăng nhập (họ tên, ảnh đại diện). Đổi mật khẩu thuộc module auth. */
@Injectable()
export class ProfileService {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  async get(userId: string) {
    const user = await this.userRepo.findOne({
      where: { id: userId },
      relations: { roles: true, oauthAccounts: true },
    });
    if (!user) throw new NotFoundException('Không tìm thấy tài khoản');
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      avatarUrl: user.avatarUrl ?? null,
      roles: (user.roles ?? []).map((r) => r.name),
      /** false: tài khoản chỉ đăng nhập Google → trang hồ sơ hiện "Đặt mật khẩu" thay vì "Đổi mật khẩu" */
      hasPassword: !!user.passwordHash,
      providers: (user.oauthAccounts ?? []).map((a) => a.provider),
      createdAt: user.createdAt,
    };
  }

  async update(userId: string, dto: UpdateProfileDto) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Không tìm thấy tài khoản');

    const patch: Partial<User> = {};
    if (dto.fullName !== undefined) patch.fullName = dto.fullName.trim();
    if (dto.avatarUrl !== undefined && dto.avatarUrl !== user.avatarUrl) {
      // Chỉ nhận ảnh do content-svc lưu vào thư mục của chính người này (POST /upload/avatar), hoặc null để bỏ ảnh.
      // Không kiểm tra host: gốc URL MinIO khác nhau giữa máy dev và máy demo (xem rewrite-media-urls.sql).
      const own = new RegExp(
        `^https?://[^\\s?#]+/avatars/${user.id}/[0-9a-f-]{36}\\.(png|jpg|webp)$`,
        'i',
      );
      if (dto.avatarUrl !== null && !own.test(dto.avatarUrl)) {
        throw new BadRequestException(
          'Ảnh đại diện không hợp lệ, vui lòng tải ảnh lên lại',
        );
      }
      patch.avatarUrl = dto.avatarUrl as string;
    }
    if (patch.fullName !== undefined && !patch.fullName) {
      throw new BadRequestException('Họ và tên không được để trống');
    }
    if (Object.keys(patch).length)
      await this.userRepo.update({ id: userId }, patch);
    return this.get(userId);
  }
}
