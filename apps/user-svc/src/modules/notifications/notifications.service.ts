import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThan, Repository } from 'typeorm';
import { Notification } from './entities/notification.entity';
import { CreateNotificationDto } from './dto/notification.dto';

const KEEP_READ_DAYS = 30;
/** Mỗi học viên giữ tối đa ngần này thông báo (cũ nhất bị xóa trước) */
const MAX_PER_USER = 100;

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly repo: Repository<Notification>,
  ) {}

  async list(userId: string, limit = 20) {
    const [data, unreadCount] = await Promise.all([
      this.repo.find({
        where: { userId },
        order: { createdAt: 'DESC' },
        take: limit,
      }),
      this.unreadCount(userId),
    ]);
    return { data, unreadCount };
  }

  unreadCount(userId: string) {
    return this.repo.count({ where: { userId, readAt: IsNull() } });
  }

  async markRead(userId: string, id: string) {
    const res = await this.repo.update(
      { id, userId, readAt: IsNull() },
      { readAt: new Date() },
    );
    if (!res.affected) {
      // Đã đọc từ trước thì không lỗi; chỉ báo khi không phải thông báo của mình
      const exists = await this.repo.exists({ where: { id, userId } });
      if (!exists) throw new NotFoundException('Không tìm thấy thông báo');
    }
    return { unreadCount: await this.unreadCount(userId) };
  }

  async markAllRead(userId: string) {
    await this.repo.update(
      { userId, readAt: IsNull() },
      { readAt: new Date() },
    );
    return { unreadCount: 0 };
  }

  async remove(userId: string, id: string) {
    const res = await this.repo.delete({ id, userId });
    if (!res.affected) throw new NotFoundException('Không tìm thấy thông báo');
    return { unreadCount: await this.unreadCount(userId) };
  }

  /** Tạo thông báo cho một học viên. Trùng `dedupeKey` thì bỏ qua (created = false). */
  async create(dto: CreateNotificationDto) {
    const result = await this.repo
      .createQueryBuilder()
      .insert()
      .into(Notification)
      .values({
        userId: dto.userId,
        type: dto.type,
        title: dto.title,
        body: dto.body ?? null,
        link: dto.link ?? null,
        dedupeKey: dto.dedupeKey ?? null,
      })
      .orIgnore() // ux_notifications_user_dedupe
      .returning('id')
      .execute();
    const created = (result.raw as { id: string }[]).length > 0;
    if (created) await this.prune(dto.userId);
    return { created };
  }

  /** Dọn thông báo đã đọc quá KEEP_READ_DAYS ngày và phần vượt MAX_PER_USER */
  private async prune(userId: string) {
    await this.repo.delete({
      userId,
      readAt: LessThan(new Date(Date.now() - KEEP_READ_DAYS * 86_400_000)),
    });
    await this.repo.query(
      `DELETE FROM user_svc.notifications
       WHERE user_id = $1 AND id NOT IN (
         SELECT id FROM user_svc.notifications WHERE user_id = $1
         ORDER BY created_at DESC LIMIT $2)`,
      [userId, MAX_PER_USER],
    );
  }
}
