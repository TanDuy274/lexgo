import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
  ArrayMinSize,
  ArrayMaxSize,
  Length,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Payload passage kèm theo câu hỏi (P3/P4/P6/P7).
 * ai_svc gửi kèm khi câu hỏi thuộc 1 passage.
 */
export class BatchPassageDto {
  /** Nội dung đoạn văn (P6/P7) — null với P3/P4 */
  @IsOptional()
  @IsString()
  content?: string | null;

  /** ID của PassageType (khớp với DB: 1=conversation, 2=article, 4=email, 5=notice...) */
  @IsOptional()
  @IsNumber()
  typeId?: number;

  /** Định dạng đoạn văn (single, double, triple) - dùng cho Part 7 */
  @IsOptional()
  @IsString()
  format?: string | null;

  /** Script hội thoại/độc thoại đầy đủ — dùng TTS ở Phase 2 (P3/P4) */
  @IsOptional()
  @IsString()
  transcript?: string | null;

  /** URL audio nếu đã có sẵn (có thể null — TTS fill sau) */
  @IsOptional()
  @IsString()
  audioUrl?: string | null;

  /** Bản dịch tiếng Việt của passage/transcript */
  @IsOptional()
  @IsString()
  translation?: string | null;

  /** URL ảnh (P1) */
  @IsOptional()
  @IsString()
  imageUrl?: string | null;

  /** Số người nói trong hội thoại Part 3 (2 hoặc 3), ai-svc đếm từ transcript */
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(3)
  speakerCount?: number | null;
}

/** 1 lựa chọn đáp án */
export class BatchChoiceDto {
  @IsString()
  @Length(1, 1)
  label: string;   // A, B, C, D

  @IsString()
  content: string;

  @IsBoolean()
  isCorrect: boolean;
}

/** 1 câu hỏi trong batch từ AI */
export class BatchCreateQuestionItemDto {
  /** Nội dung câu hỏi tiếng Anh */
  @IsString()
  content: string;

  /** ID của Part (1=P1 ... 7=P7, khớp với DB) */
  @IsNumber()
  partId: number;

  /** ID của QuestionType (1=single, 2=group, 3=fill-blank, khớp với DB) */
  @IsNumber()
  questionTypeId: number;

  /** Mức độ khó */
  @IsOptional()
  @IsIn(['easy', 'medium', 'hard'])
  difficulty?: string;

  /** Giải thích đáp án bằng tiếng Việt */
  @IsOptional()
  @IsString()
  explanation?: string;

  /** Dịch nghĩa câu hỏi bằng tiếng Việt */
  @IsOptional()
  @IsString()
  translation?: string | null;

  /** Lựa chọn đáp án — tối thiểu 2 (P2: 3 choices), tối đa 4 */
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BatchChoiceDto)
  @ArrayMinSize(2)
  @ArrayMaxSize(4)
  choices: BatchChoiceDto[];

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

  /** IDs của QuestionFormat */
  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  questionFormatIds?: number[];

  /** ID của passage đã tồn tại (nếu ai-svc đã tạo passage rồi) */
  @IsOptional()
  @IsString()
  passageId?: string;

  /**
   * Dữ liệu passage cần tạo (khi passageId chưa có).
   * Kết hợp với passageGroupKey để share passage cho nhiều câu hỏi.
   */
  @IsOptional()
  @ValidateNested()
  @Type(() => BatchPassageDto)
  passage?: BatchPassageDto;

  /**
   * Key để nhận diện câu hỏi thuộc cùng 1 passage (P6/P7/P3/P4).
   * Những câu có cùng passageGroupKey → chỉ tạo 1 passage, share cho tất cả.
   * Ví dụ: "group-0", "group-1"... cho phép nhiều nhóm passage trong cùng 1 batch.
   */
  @IsOptional()
  @IsString()
  passageGroupKey?: string;

  /** URL audio của câu hỏi (P1, P2) */
  @IsOptional()
  @IsString()
  audioUrl?: string | null;

  /** URL hình ảnh của câu hỏi (P1) */
  @IsOptional()
  @IsString()
  imageUrl?: string | null;
}

/** Body của POST /questions/batch */
export class BatchCreateQuestionDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BatchCreateQuestionItemDto)
  @ArrayMinSize(1)
  questions: BatchCreateQuestionItemDto[];

  /** Id job AI đã sinh lô câu này, ghi vào source_ref */
  @IsOptional()
  @IsString()
  sourceRef?: string;
}
