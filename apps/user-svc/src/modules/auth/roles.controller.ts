import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PermissionsService } from './permissions.service';
import { SetRolePermissionsDto } from './dto/set-role-permissions.dto';

/**
 * Ma trận vai trò–quyền (web-admin: Hệ thống → Phân quyền). Gateway proxy nguyên /user-svc/*,
 * nên quyền kiểm ở đây. PUT đi qua AuditInterceptor của gateway (FR-25).
 */
@Controller('roles')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Permissions('role.manage')
export class RolesController {
  constructor(private readonly permissions: PermissionsService) {}

  /** GET /roles — danh mục quyền + quyền hiện có của từng vai trò */
  @Get()
  matrix() {
    return this.permissions.matrix();
  }

  /** PUT /roles/:id/permissions — thay toàn bộ quyền của vai trò (trừ admin) */
  @Put(':id/permissions')
  setPermissions(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetRolePermissionsDto,
  ) {
    return this.permissions.setRolePermissions(id, dto.permissions);
  }
}
