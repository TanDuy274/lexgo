import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserVocabularyProgress } from './entities/user-vocabulary-progress.entity';
import { internalSecret } from '../../common/internal-call';

const CHECK_EVERY_MS = 30 * 60 * 1000;
const FIRST_CHECK_AFTER_MS = 60 * 1000;
/** Giờ Việt Nam (UTC+7): chỉ nhắc trong khung 7h–22h, không gửi lúc nửa đêm */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const FROM_HOUR = 7;
const TO_HOUR = 22;

/**
 * Nhắc ôn từ đến hạn: mỗi ngày một thông báo `vocab_due` cho học viên có từ đến hạn ôn, gửi sang user-svc
 * (chuông ở thanh trên). Chưa có bộ lập lịch riêng nên service tự kiểm tra định kỳ; user-svc chống trùng bằng
 * `dedupeKey` theo ngày nên nhiều bản content-svc cùng chạy cũng chỉ ra một thông báo. Tắt: VOCAB_REMINDER_ENABLED=false.
 */
@Injectable()
export class VocabularyReminderService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(VocabularyReminderService.name);
  private timers: NodeJS.Timeout[] = [];
  /** Ngày (giờ VN) đã gửi xong và danh sách học viên đã gửi, để các lượt kiểm tra sau trong ngày bỏ qua */
  private sentDate = '';
  private sentUsers = new Set<string>();

  constructor(
    @InjectRepository(UserVocabularyProgress)
    private readonly progressRepo: Repository<UserVocabularyProgress>,
  ) {}

  onApplicationBootstrap() {
    if (process.env.VOCAB_REMINDER_ENABLED === 'false') return;
    const first = setTimeout(() => void this.run(), FIRST_CHECK_AFTER_MS);
    const every = setInterval(() => void this.run(), CHECK_EVERY_MS);
    // Không giữ tiến trình sống chỉ vì bộ hẹn giờ
    first.unref();
    every.unref();
    this.timers = [first, every];
  }

  onModuleDestroy() {
    this.timers.forEach((t) => clearTimeout(t));
  }

  /** Một lượt kiểm tra; trả về số thông báo mới tạo (để test) */
  async run(now = new Date()): Promise<number> {
    const vn = new Date(now.getTime() + VN_OFFSET_MS);
    const hour = vn.getUTCHours();
    if (hour < FROM_HOUR || hour >= TO_HOUR) return 0;
    const day = vn.toISOString().slice(0, 10);
    if (day !== this.sentDate) {
      this.sentDate = day;
      this.sentUsers.clear();
    }

    try {
      const rows: { user_id: string; n: number }[] =
        await this.progressRepo.query(
          `SELECT p.user_id, count(*)::int AS n
           FROM content_svc.user_vocabulary_progress p
           JOIN content_svc.vocabulary v ON v.id = p.vocabulary_id AND v.deleted_at IS NULL
           WHERE p.next_review_at <= $1
           GROUP BY p.user_id`,
          [now],
        );
      let created = 0;
      for (const r of rows) {
        if (this.sentUsers.has(r.user_id)) continue;
        if (await this.notify(r.user_id, r.n, day)) created++;
        this.sentUsers.add(r.user_id);
      }
      if (created) this.logger.log(`Nhắc ôn từ: ${created} học viên (${day})`);
      return created;
    } catch (e) {
      // Chỉ là nhắc nhở: lỗi thì thử lại ở lượt sau
      this.logger.warn(`Nhắc ôn từ lỗi: ${(e as Error).message}`);
      return 0;
    }
  }

  private async notify(userId: string, due: number, day: string) {
    const url = `${process.env.USER_SVC_URL ?? 'http://user-svc:3001'}/notifications/internal`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-secret': internalSecret(),
      },
      body: JSON.stringify({
        userId,
        type: 'vocab_due',
        title: `Có ${due} từ cần ôn hôm nay`,
        body: 'Ôn ngay để nhớ lâu hơn, chỉ mất vài phút.',
        link: '/library/vocab?review=1',
        dedupeKey: `vocab_due:${day}`,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`user-svc trả ${res.status}`);
    return ((await res.json()) as { created: boolean }).created;
  }
}
