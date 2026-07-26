import { IsIn, IsOptional, IsString } from 'class-validator';

export class ReviewQuestionDto {
  @IsIn(['approved', 'rejected'])
  status: 'approved' | 'rejected';

  /** Lý do từ chối (nên có khi status = rejected) */
  @IsOptional()
  @IsString()
  reason?: string;
}
