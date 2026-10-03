import {
  IsString,
  IsNumber,
  IsOptional,
  IsUUID,
  IsUrl,
  IsIn,
  IsBoolean,
  IsArray,
  ValidateNested,
  ArrayMinSize,
  ArrayMaxSize,
  Length,
} from 'class-validator';
import { Type } from 'class-transformer';
import { BatchImageCreditDto } from './batch-create-question.dto';

export class CreateChoiceDto {
  /** Nhãn đáp án: A, B, C hoặc D */
  @IsString()
  @Length(1, 1)
  label: string;

  /** Nội dung đáp án */
  @IsString()
  content: string;

  /** Đáp án có đúng không — phải có ĐÚNG 1 choice isCorrect=true */
  @IsBoolean()
  isCorrect: boolean;
}

export class CreateQuestionDto {
  /** Nội dung câu hỏi */
  @IsString()
  content: string;

  /** ID của Part (1-7 với TOEIC) */
  @IsNumber()
  partId: number;

  /** ID của QuestionType; bỏ trống thì suy ra từ Part (câu lẻ / câu thuộc nhóm) */
  @IsOptional()
  @IsNumber()
  questionTypeId?: number;

  /** true = "Gửi duyệt" (kiểm tra cấu trúc rồi chuyển Chờ duyệt); false/bỏ trống = lưu nháp */
  @IsOptional()
  @IsBoolean()
  submit?: boolean;

  /** UUID của Passage nếu câu hỏi thuộc 1 passage */
  @IsOptional()
  @IsUUID()
  passageId?: string;

  /** URL audio — đã upload lên MinIO trước qua /upload/presigned-url */
  @IsOptional()
  @IsUrl({ require_tld: false })
  audioUrl?: string;

  /** URL image — đã upload lên MinIO, hoặc URL ảnh Unsplash (Part 1) */
  @IsOptional()
  @IsUrl({ require_tld: false })
  imageUrl?: string;

  /** Ghi công ảnh khi chọn từ kho ảnh Unsplash (bắt buộc hiện cùng ảnh) */
  @IsOptional()
  @ValidateNested()
  @Type(() => BatchImageCreditDto)
  imageCredit?: BatchImageCreditDto;

  /** Mức độ khó */
  @IsOptional()
  @IsIn(['easy', 'medium', 'hard'])
  difficulty?: string;

  /** Dịch nghĩa nội dung câu hỏi */
  @IsOptional()
  @IsString()
  translation?: string;

  /** Giải thích đáp án */
  @IsOptional()
  @IsString()
  explanation?: string;

  /** Danh sách đáp án — bắt buộc, tối thiểu 2, tối đa 4 */
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateChoiceDto)
  @ArrayMinSize(2)
  @ArrayMaxSize(4)
  choices: CreateChoiceDto[];

  /** IDs của GrammarTopic liên quan */
  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  grammarTopicIds?: number[];

  /** IDs của VocabTopic liên quan */
  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  vocabTopicIds?: number[];

  /** IDs của QuestionFormat (kỹ năng: main-idea, inference...) */
  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  questionFormatIds?: number[];
}
