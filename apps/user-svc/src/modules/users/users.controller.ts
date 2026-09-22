import { Controller, Get, Patch, Param, Body, Query } from '@nestjs/common';
import { UusersService } from './users.service';

@Controller('users')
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
  updateStatus(
    @Param('id') id: string,
    @Body('status') status: string,
  ) {
    return this.uusersService.updateStatus(id, status);
  }

  @Patch('admin/:id/role')
  updateRole(
    @Param('id') id: string,
    @Body('role') role: string,
  ) {
    return this.uusersService.updateRole(id, role);
  }
}

