import {
  IsString,
  IsOptional,
  IsNotEmpty,
  IsInt,
  IsUUID,
  IsIn,
  MaxLength,
} from 'class-validator';
import {
  SET_STATUSES,
  type VocabSetStatus,
} from '../entities/vocabulary-set.entity';

export class UpdateVocabSetDto {
  @IsOptional()
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  groupName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  level?: string | null;

  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsUUID('all')
  sourceTestId?: string | null;

  /** Chỉ bộ hệ thống; xuất bản được khi mọi từ đã duyệt và có audio */
  @IsOptional()
  @IsIn(SET_STATUSES)
  status?: VocabSetStatus;
}
