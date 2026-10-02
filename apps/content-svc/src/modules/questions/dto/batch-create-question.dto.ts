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
  IsUUID,
  IsUrl,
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

  /** Mã PassageType (email, memo, conversation…), ưu tiên hơn typeId */
  @IsOptional()
  @IsString()
  typeCode?: string;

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

  /** Các văn bản của nhóm đọc (P6/P7; P7 đôi/ba có 2–3 văn bản) */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BatchDocumentDto)
  documents?: BatchDocumentDto[];
}

export class BatchImageCreditDto {
  @IsIn(['unsplash'])
  provider: 'unsplash';

  @IsString()
  name: string;

  @IsUrl({ protocols: ['https'], require_protocol: true })
  profileUrl: string;

  @IsUrl({ protocols: ['https'], require_protocol: true })
  sourceUrl: string;
}

export class BatchDocumentDto {
  /** Loại văn bản (email, memo, schedule…) theo danh mục chuẩn đề */
  @IsString()
  type: string;

  @IsString()
  content: string;

  @IsOptional()
  @IsString()
  translation?: string;
}

/** 1 lựa chọn đáp án */
export class BatchChoiceDto {
  @IsString()
  @Length(1, 1)
  label: string; // A, B, C, D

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

  /** ID của QuestionType. Nên gửi questionTypeCode: id khác nhau giữa các máy sau khi seed lại */
  @IsOptional()
  @IsNumber()
  questionTypeId?: number;

  /** Mã QuestionType: single | group | fill-blank (ưu tiên hơn questionTypeId) */
  @IsOptional()
  @IsIn(['single', 'group', 'fill-blank'])
  questionTypeCode?: string;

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

  /** Ghi công ảnh lấy từ kho ảnh (Part 1, Unsplash) */
  @IsOptional()
  @ValidateNested()
  @Type(() => BatchImageCreditDto)
  imageCredit?: BatchImageCreditDto;

  /** Embedding nội dung câu (1536 chiều), để kiểm trùng các lô sau */
  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  @ArrayMinSize(1536)
  @ArrayMaxSize(1536)
  embedding?: number[];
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

  /** Kho đích, do nơi bấm sinh quyết định (docs/api-contracts/ai-generation.md): bắt buộc, không mặc định */
  @IsIn(['exam', 'practice'])
  pool: 'exam' | 'practice';

  /** Người yêu cầu lô (sub trong JWT ở ai-svc) */
  @IsOptional()
  @IsUUID()
  createdBy?: string;
}
