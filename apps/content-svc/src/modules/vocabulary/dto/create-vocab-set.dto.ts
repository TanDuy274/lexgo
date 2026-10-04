import {
  IsString,
  IsOptional,
  IsArray,
  IsUUID,
  IsBoolean,
  IsNotEmpty,
  IsInt,
  MaxLength,
} from 'class-validator';

export class CreateVocabSetDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  name: string;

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

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  vocabularyIds?: string[];

  /** Chỉ admin / content manager: tạo bộ của hệ thống (hiện cho mọi học viên) */
  @IsOptional()
  @IsBoolean()
  isSystem?: boolean;
}
