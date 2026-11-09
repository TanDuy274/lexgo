import {
  IsOptional,
  IsString,
  IsUrl,
  IsIn,
  IsArray,
  IsNumber,
  ValidateNested,
  ArrayMinSize,
  ArrayMaxSize,
  Length,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';
import { BatchImageCreditDto } from './batch-create-question.dto';

class UpdateChoiceDto {
  @IsString() @Length(1, 1) label: string;
  @IsString() content: string;
  @IsBoolean() isCorrect: boolean;
}

export class UpdateQuestionDto {
  /** true = "Gửi duyệt": kiểm tra cấu trúc rồi chuyển Chờ duyệt */
  @IsOptional() @IsBoolean() submit?: boolean;

  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsUrl({ require_tld: false }) audioUrl?: string;
  @IsOptional() @IsUrl({ require_tld: false }) imageUrl?: string;
  /** Ghi công ảnh Unsplash; null = ảnh tự tải lên (xóa ghi công) */
  @IsOptional()
  @ValidateNested()
  @Type(() => BatchImageCreditDto)
  imageCredit?: BatchImageCreditDto | null;
  @IsOptional() @IsIn(['easy', 'medium', 'hard']) difficulty?: string;
  @IsOptional() @IsString() translation?: string;
  @IsOptional() @IsString() explanation?: string;

  @IsOptional()
  @IsString() // actually UUID, but string is fine since we also have IsUUID in create
  passageId?: string | null;

  @IsOptional()
  @IsNumber()
  partId?: number;

  @IsOptional()
  @IsNumber()
  questionTypeId?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateChoiceDto)
  @ArrayMinSize(2)
  @ArrayMaxSize(4)
  choices?: UpdateChoiceDto[];

  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  grammarTopicIds?: number[];
  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  vocabTopicIds?: number[];
  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  questionFormatIds?: number[];
}
