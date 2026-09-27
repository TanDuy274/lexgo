import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class GroupDocumentDto {
  /** Mã loại văn bản (email, article…) */
  @IsString()
  type: string;

  @IsString()
  content: string;

  /** Bản dịch tiếng Việt của riêng văn bản này */
  @IsOptional()
  @IsString()
  translation?: string;
}

class GroupChoiceDto {
  @IsString()
  @Length(1, 1)
  label: string;

  @IsString()
  content: string;

  @IsBoolean()
  isCorrect: boolean;
}

export class GroupQuestionDto {
  /** Có id = sửa câu đã có; không có = câu mới */
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsOptional()
  @IsString()
  content?: string;

  @IsOptional()
  @IsString()
  translation?: string;

  /** Audio đọc câu hỏi (Part 3/4, tùy chọn) */
  @IsOptional()
  @IsString()
  audioUrl?: string;

  @IsOptional()
  @IsString()
  explanation?: string;

  @IsOptional()
  @IsIn(['easy', 'medium', 'hard'])
  difficulty?: string;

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

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GroupChoiceDto)
  @ArrayMinSize(2)
  @ArrayMaxSize(4)
  choices: GroupChoiceDto[];
}

/**
 * Lưu một nhóm câu (Part 3/4/6/7) trong một lần: đoạn văn / bài nghe + các câu con theo thứ tự.
 * Quy ước nội dung: docs/chuan_de_toeic_lr.md; chỗ trống Part 6 {{1}}…{{4}}, vị trí chèn câu [1]–[4],
 * transcript mỗi lượt một dòng "W:" / "M:".
 */
export class SaveGroupDto {
  @IsNumber()
  partId: number;

  /** Loại văn bản / bài nghe (passage_types) */
  @IsOptional()
  @IsNumber()
  typeId?: number;

  /** Văn bản của nhóm theo thứ tự (Part 6/7; bộ đôi/ba có 2–3 văn bản) */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GroupDocumentDto)
  @ArrayMaxSize(3)
  documents?: GroupDocumentDto[];

  /** Transcript bài nghe (Part 3/4) */
  @IsOptional()
  @IsString()
  transcript?: string;

  @IsOptional()
  @IsString()
  translation?: string;

  /** Chuỗi rỗng = bỏ audio */
  @IsOptional()
  @IsString()
  audioUrl?: string;

  /** Ảnh graphic (Part 3/4) hoặc ảnh kèm văn bản (Part 7) */
  @IsOptional()
  @IsString()
  imageUrl?: string;

  /** Part 3: 2 hoặc 3 người nói */
  @IsOptional()
  @IsIn([2, 3])
  speakerCount?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GroupQuestionDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  questions: GroupQuestionDto[];

  /** true = "Gửi duyệt" (kiểm cấu trúc nhóm, mọi câu chuyển Chờ duyệt) */
  @IsOptional()
  @IsBoolean()
  submit?: boolean;
}
