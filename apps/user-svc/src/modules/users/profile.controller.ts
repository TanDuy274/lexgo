import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ProfileService } from './profile.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

/**
 * Hồ sơ của chính mình — mọi tài khoản đã đăng nhập (UsersController bên cạnh chỉ dành cho admin).
 * Sửa xong, web-client gọi /api/auth/refresh để access token mang họ tên / ảnh mới.
 */
@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get()
  get(@Req() req: { user: { sub: string } }) {
    return this.profile.get(req.user.sub);
  }

  @Patch()
  update(@Req() req: { user: { sub: string } }, @Body() dto: UpdateProfileDto) {
    return this.profile.update(req.user.sub, dto);
  }
}
