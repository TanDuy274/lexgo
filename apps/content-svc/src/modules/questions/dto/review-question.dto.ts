import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

export class ReviewQuestionDto {
  @IsIn(['pending', 'approved', 'rejected'])
  status: 'pending' | 'approved' | 'rejected';

  /** Lý do từ chối (nên có khi status = rejected) */
  @IsOptional()
  @IsString()
  reason?: string;

  /** Độ khó người duyệt chốt (đổi so với AI gán thì ghi đè) */
  @IsOptional()
  @IsIn(['easy', 'medium', 'hard'])
  difficulty?: 'easy' | 'medium' | 'hard';

  /** Người duyệt đã kiểm tra độ khó: bắt buộc khi duyệt câu AI thuộc kho đề */
  @IsOptional()
  @IsBoolean()
  difficultyConfirmed?: boolean;
}
