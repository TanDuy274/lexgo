import { IsArray, IsIn, IsInt, IsOptional, IsString } from 'class-validator';

/**
 * Ghi nhãn cho câu hỏi (gọi nội bộ từ ai-svc khi người duyệt chấp nhận đề xuất AI).
 * Chỉ đổi nhãn, không đổi nội dung → không tạo phiên bản mới.
 * Trường nào không gửi thì giữ nguyên. Giải thích chỉ được điền vào câu đang trống.
 */
export class ApplyLabelsDto {
  @IsOptional()
  @IsIn(['easy', 'medium', 'hard'])
  difficulty?: string;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  grammarTopicIds?: number[];

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  vocabTopicIds?: number[];

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  questionFormatIds?: number[];

  /** Chỉ điền khi câu đang chưa có giải thích (không ghi đè) */
  @IsOptional()
  @IsString()
  explanation?: string;
}
