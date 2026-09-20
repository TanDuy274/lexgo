import {
  IsOptional,
  IsNumber,
  IsIn,
  IsBoolean,
  IsString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class QuestionFilterDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  partId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  questionTypeId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  grammarTopicId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  vocabTopicId?: number;

  @IsOptional()
  @IsIn(['easy', 'medium', 'hard'])
  difficulty?: string;

  @IsOptional()
  @IsIn(['pending', 'approved', 'rejected'])
  reviewStatus?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isAiGenerated?: boolean;

  /** Tìm kiếm full-text trong content câu hỏi */
  @IsOptional()
  @IsString()
  search?: string;
}
