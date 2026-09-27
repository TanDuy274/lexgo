import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { KB_KINDS, KB_STATUSES } from '../entities/knowledge-base.entity';

/** Tạo mục tri thức. Vector do content-svc tự tạo (gọi ai-svc), client không gửi. */
export class CreateKnowledgeBaseDto {
  @IsOptional()
  @Matches(/^[a-z0-9-]+$/, {
    message: 'slug chỉ gồm chữ thường, số và dấu gạch ngang',
  })
  @MaxLength(120)
  slug?: string;

  @IsString()
  @MinLength(3, { message: 'Tiêu đề quá ngắn' })
  @MaxLength(255)
  title: string;

  @IsIn(KB_KINDS)
  kind: (typeof KB_KINDS)[number];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  parts?: number[];

  @IsOptional()
  @IsString()
  grammarTopicCode?: string | null;

  @IsOptional()
  @IsString()
  formatCode?: string | null;

  @IsString()
  @MinLength(30, {
    message: 'Nội dung quá ngắn (tối thiểu 30 ký tự) để AI dùng làm tham chiếu',
  })
  content: string;

  @IsOptional()
  @IsString()
  examples?: string | null;

  @IsOptional()
  @IsString()
  keywords?: string | null;

  @IsOptional()
  @IsIn(KB_STATUSES)
  status?: (typeof KB_STATUSES)[number];
}
