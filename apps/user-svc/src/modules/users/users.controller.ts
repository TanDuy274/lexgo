import {
  Controller,
  Get,
  Patch,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
  BadRequestException,
} from '@nestjs/common';
import { UusersService } from './users.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';

/**
 * Quản lý người dùng (quyền user.view / user.manage, mặc định chỉ admin). Gateway proxy nguyên
 * /user-svc/* cho mọi user đã đăng nhập, nên quyền phải kiểm ở đây: trước đây học viên gọi được
 * PATCH admin/:id/role để tự nâng lên admin.
 */
@Controller('users')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Permissions('user.view')
export class UusersController {
  constructor(private readonly uusersService: UusersService) {}

  @Get()
  findAll(
    @Query('search') search?: string,
    @Query('role') role?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.uusersService.findAll({ search, role, page, limit });
  }

  /** Số người dùng cho trang Tổng quan admin: tổng, theo vai trò / trạng thái, đăng ký mới theo ngày. */
  @Get('admin/stats')
  @Permissions('analytics.view')
  stats(@Query('days') days?: string) {
    return this.uusersService.stats(Number(days) || 14);
  }

  @Get('admin/list')
  findAdminUsers(
    @Query('search') search?: string,
    @Query('role') role?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.uusersService.findAll({ search, role, page, limit });
  }

  @Patch('admin/:id/status')
  @Permissions('user.manage')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('status') status: string,
    @Req() req: any,
  ) {
    this.assertNotSelf(req, id);
    return this.uusersService.updateStatus(
      id,
      status,
      req.user?.roles ?? [],
    );
  }

  @Patch('admin/:id/role')
  @Permissions('user.manage')
  updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('role') role: string,
    @Req() req: any,
  ) {
    this.assertNotSelf(req, id);
    return this.uusersService.updateRole(id, role, req.user?.roles ?? []);
  }

  /** Admin không tự khóa / tự hạ quyền mình, tránh hệ thống mất admin cuối cùng */
  private assertNotSelf(req: any, id: string) {
    if (req.user?.sub === id) {
      throw new BadRequestException(
        'Không thể tự đổi trạng thái hoặc vai trò của chính mình',
      );
    }
  }
}
