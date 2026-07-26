import { IsString, IsNumber, IsOptional, IsIn, IsArray, IsUUID } from 'class-validator';

export class CreateTestDto {
  @IsString()
  title: string;

  /** ID của Exam (kỳ thi) */
  @IsNumber()
  examId: number;

  /** Loại bài thi: full, mini, part */
  @IsIn(['full', 'mini', 'part'])
  type: string;

  /** Thời gian làm bài (phút) */
  @IsOptional()
  @IsNumber()
  durationMinutes?: number;

  /** Danh sách UUID của các câu hỏi thuộc bài thi này */
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  questionIds?: string[];
}
