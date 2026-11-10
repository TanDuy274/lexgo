import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { AuditLogsService } from './audit-logs.service';
import { AuditLogQueryDto, CreateAuditLogDto } from './dto/audit-log.dto';

/** FR-25: nhật ký thao tác quản trị */
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly auditLogs: AuditLogsService) {}

  /** GET /audit-logs — trang "Nhật ký quản trị" (quyền audit.view) */
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('audit.view')
  findAll(@Query() q: AuditLogQueryDto) {
    return this.auditLogs.findAll(q);
  }

  /** POST /audit-logs/internal — api-gateway ghi một thao tác (x-internal-secret; gateway gỡ header này khỏi request của client) */
  @Post('internal')
  @HttpCode(204)
  async create(
    @Headers('x-internal-secret') secret: string,
    @Body() dto: CreateAuditLogDto,
  ) {
    if (
      !process.env.INTERNAL_SECRET ||
      secret !== process.env.INTERNAL_SECRET
    ) {
      throw new UnauthorizedException('Sai hoặc thiếu x-internal-secret');
    }
    await this.auditLogs.create(dto);
  }
}
