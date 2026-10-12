import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { NOTIFICATION_TYPES } from '../entities/notification.entity';
import type { NotificationType } from '../entities/notification.entity';

/** Thông báo do service khác gửi sang (POST /notifications/internal) */
export class CreateNotificationDto {
  @IsUUID()
  userId!: string;

  @IsIn(NOTIFICATION_TYPES)
  type!: NotificationType;

  @IsString()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  body?: string;

  /** Chỉ nhận đường dẫn trong ứng dụng (bắt đầu bằng "/"), không nhận URL ngoài */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @Matches(/^\/(?!\/)/, { message: 'link phải là đường dẫn trong ứng dụng' })
  link?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  dedupeKey?: string;
}

export class NotificationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
