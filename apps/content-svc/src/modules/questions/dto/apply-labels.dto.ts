import { IsArray, IsIn, IsInt, IsOptional } from 'class-validator';

/**
 * Ghi nhãn cho câu hỏi (gọi nội bộ từ ai-svc khi người duyệt chấp nhận đề xuất AI).
 * Chỉ đổi nhãn, không đổi nội dung → không tạo phiên bản mới.
 * Trường nào không gửi thì giữ nguyên.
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
}
