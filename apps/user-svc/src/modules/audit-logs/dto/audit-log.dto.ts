import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Bản ghi api-gateway gửi sang (POST /audit-logs/internal) */
export class CreateAuditLogDto {
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  actorUsername?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  actorRoles?: string[];

  @IsString()
  @MaxLength(30)
  service!: string;

  @IsString()
  @MaxLength(10)
  method!: string;

  @IsString()
  @MaxLength(500)
  path!: string;

  @Type(() => Number)
  @IsInt()
  statusCode!: number;

  @IsOptional()
  @IsObject()
  detail?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  ip?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  userAgent?: string;
}

export class AuditLogQueryDto {
  /** Tìm theo username người làm */
  @IsOptional()
  @IsString()
  actor?: string;

  @IsOptional()
  @IsString()
  service?: string;

  /** Lọc theo khóa thao tác (khớp một phần, vd. "/questions/:id/review") */
  @IsOptional()
  @IsString()
  action?: string;

  @IsOptional()
  @IsString()
  resourceId?: string;

  /** ok: 2xx–3xx · failed: 4xx–5xx */
  @IsOptional()
  @IsIn(['ok', 'failed'])
  result?: 'ok' | 'failed';

  /** Ngày ISO (YYYY-MM-DD hoặc đầy đủ) */
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
