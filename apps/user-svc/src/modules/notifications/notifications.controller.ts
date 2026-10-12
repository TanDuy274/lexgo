import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { NotificationsService } from './notifications.service';
import {
  CreateNotificationDto,
  NotificationQueryDto,
} from './dto/notification.dto';

type AuthedReq = { user: { sub: string } };

/** Thông báo trong ứng dụng (chuông). Học viên chỉ thao tác trên thông báo của chính mình. */
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** GET /notifications — danh sách mới nhất + số chưa đọc */
  @Get()
  @UseGuards(JwtAuthGuard)
  list(@Req() req: AuthedReq, @Query() q: NotificationQueryDto) {
    return this.notifications.list(req.user.sub, q.limit);
  }

  /** GET /notifications/unread-count — số chưa đọc (chuông gọi định kỳ) */
  @Get('unread-count')
  @UseGuards(JwtAuthGuard)
  async unreadCount(@Req() req: AuthedReq) {
    return { unreadCount: await this.notifications.unreadCount(req.user.sub) };
  }

  /** POST /notifications/read-all */
  @Post('read-all')
  @UseGuards(JwtAuthGuard)
  readAll(@Req() req: AuthedReq) {
    return this.notifications.markAllRead(req.user.sub);
  }

  /** POST /notifications/internal — service khác tạo thông báo (x-internal-secret; gateway gỡ header này khỏi request của client) */
  @Post('internal')
  create(
    @Headers('x-internal-secret') secret: string,
    @Body() dto: CreateNotificationDto,
  ) {
    if (
      !process.env.INTERNAL_SECRET ||
      secret !== process.env.INTERNAL_SECRET
    ) {
      throw new UnauthorizedException('Sai hoặc thiếu x-internal-secret');
    }
    return this.notifications.create(dto);
  }

  /** PATCH /notifications/:id/read */
  @Patch(':id/read')
  @UseGuards(JwtAuthGuard)
  markRead(@Req() req: AuthedReq, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.markRead(req.user.sub, id);
  }

  /** DELETE /notifications/:id */
  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  remove(@Req() req: AuthedReq, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.remove(req.user.sub, id);
  }
}
