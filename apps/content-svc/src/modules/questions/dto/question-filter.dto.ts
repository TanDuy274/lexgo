import {
  IsOptional,
  IsNumber,
  IsIn,
  IsBoolean,
  IsString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class QuestionFilterDto extends PaginationDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  partId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  questionTypeId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  grammarTopicId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  vocabTopicId?: number;

  @IsOptional()
  @IsIn(['easy', 'medium', 'hard'])
  difficulty?: string;

  @IsOptional()
  @IsIn(['draft', 'pending', 'approved', 'rejected'])
  reviewStatus?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isAiGenerated?: boolean;

  /** Lọc theo kỹ năng của Part (làm ở server, trước khi phân trang) */
  @IsOptional()
  @IsIn(['listening', 'reading'])
  skill?: string;

  /**
   * Lọc câu thiếu dữ liệu:
   * - labels: thiếu độ khó, hoặc Part 5/6 chưa có chủ đề ngữ pháp lẫn chủ đề từ vựng
   * - explanation: chưa có giải thích
   */
  @IsOptional()
  @IsIn(['labels', 'explanation'])
  missing?: string;

  /** Chỉ câu chưa nằm trong đề nào (không tính đề sinh riêng cho học viên) */
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  unused?: boolean;

  /** Bỏ các câu đã nằm trong đề này (chọn câu cho trình tạo đề) */
  @IsOptional()
  @IsString()
  excludeTestId?: string;

  /** Kho: exam (đề đo năng lực) | practice (luyện tập) */
  @IsOptional()
  @IsIn(['exam', 'practice'])
  pool?: 'exam' | 'practice';

  /** Lô sinh: id job AI (duyệt theo lô) */
  @IsOptional()
  @IsString()
  sourceRef?: string;

  /** Nguồn: mock (dữ liệu mẫu) | ai | manual | import */
  @IsOptional()
  @IsIn(['mock', 'ai', 'manual', 'import'])
  source?: string;

  /** Thứ tự: newest (mặc định cho danh sách câu) hoặc oldest (đúng thứ tự nhập, như trong đề gốc) */
  @IsOptional()
  @IsIn(['newest', 'oldest'])
  sort?: 'newest' | 'oldest';

  /** Tìm kiếm full-text trong content câu hỏi */
  @IsOptional()
  @IsString()
  search?: string;
}
