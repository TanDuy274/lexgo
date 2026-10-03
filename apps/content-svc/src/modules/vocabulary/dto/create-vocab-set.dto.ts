import {
  IsString,
  IsOptional,
  IsArray,
  IsUUID,
  IsBoolean,
  IsNotEmpty,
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
  @IsArray()
  @IsUUID('4', { each: true })
  vocabularyIds?: string[];

  /** Chỉ admin / content manager: tạo bộ của hệ thống (hiện cho mọi học viên) */
  @IsOptional()
  @IsBoolean()
  isSystem?: boolean;
}
