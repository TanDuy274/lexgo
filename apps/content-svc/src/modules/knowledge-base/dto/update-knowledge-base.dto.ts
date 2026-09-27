import { PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { CreateKnowledgeBaseDto } from './create-knowledge-base.dto';
import { KB_KINDS } from '../entities/knowledge-base.entity';

export class UpdateKnowledgeBaseDto extends PartialType(
  CreateKnowledgeBaseDto,
) {}

/** Bộ lọc tìm kiếm dùng chung cho search (vector) và search-text (câu hỏi) */
export class KbSearchFilters {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  limit?: number;

  @IsOptional()
  @IsArray()
  @IsIn(KB_KINDS, { each: true })
  kinds?: string[];

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  parts?: number[];

  /** Mã chủ đề ngữ pháp của câu hỏi: mục cùng chủ đề được ưu tiên */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  topicCodes?: string[];

  /** Khoảng cách cosine tối đa (0 = trùng, 2 = ngược); mặc định KB_MAX_DISTANCE */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  maxDistance?: number;
}

export class KbSearchDto extends KbSearchFilters {
  @IsArray()
  @IsNumber({}, { each: true })
  vector: number[];
}

export class KbSearchTextDto extends KbSearchFilters {
  @IsString()
  query: string;
}
